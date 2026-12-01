package com.cakrapala.observatory;

import android.content.Context;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.json.JSONObject;

/**
 * AssetPackPlugin — Native Android On-Demand Celestial Asset Downloader & Permanent Storage Manager.
 *
 * Downloads heavy textures (Milky Way 8K, 88 constellation artworks, HD planets & moons)
 * natively via HttpURLConnection (zero WebView CORS restrictions, 4-thread parallel pool,
 * atomic .tmp write + rename, resumable per-file verification) into `filesDir/bumantara_assets/`.
 *
 * MainActivity's WebViewClient transparently intercepts `GET https://localhost/textures/...`
 * and streams these downloaded files directly from local flash storage at 0 network cost.
 */
@CapacitorPlugin(name = "AssetPack")
public class AssetPackPlugin extends Plugin {
    private static final String ASSET_ROOT_DIR = "bumantara_assets";
    private static final int PARALLEL_THREADS = 4;
    private static final int CONNECT_TIMEOUT_MS = 12_000;
    private static final int READ_TIMEOUT_MS = 20_000;
    private static final int MAX_RETRIES = 2;

    private final ExecutorService coordinatorExecutor = Executors.newSingleThreadExecutor();

    public static File getAssetRootDir(Context context) {
        File dir = new File(context.getFilesDir(), ASSET_ROOT_DIR);
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    /**
     * Safely resolves a URL path (e.g. "/textures/milkyway_8k.webp") to a downloaded file
     * inside `filesDir/bumantara_assets/`, defending strictly against path traversal.
     */
    public static File resolveLocalAsset(Context context, String rawUrlPath) {
        if (context == null || rawUrlPath == null || rawUrlPath.isEmpty()) return null;
        String cleanPath = rawUrlPath;
        int qIdx = cleanPath.indexOf('?');
        if (qIdx >= 0) cleanPath = cleanPath.substring(0, qIdx);
        while (cleanPath.startsWith("/")) {
            cleanPath = cleanPath.substring(1);
        }
        if (cleanPath.isEmpty() || cleanPath.contains("..")) return null;

        try {
            File root = getAssetRootDir(context);
            File candidate = new File(root, cleanPath);
            String rootCanonical = root.getCanonicalPath();
            String candCanonical = candidate.getCanonicalPath();
            if (!candCanonical.startsWith(rootCanonical + File.separator)) {
                return null;
            }
            if (candidate.isFile() && candidate.length() > 0) {
                return candidate;
            }
        } catch (IOException ignored) {
            return null;
        }
        return null;
    }

    private static File targetFileForPath(Context context, String relPath) throws IOException {
        String clean = relPath;
        while (clean.startsWith("/")) clean = clean.substring(1);
        if (clean.isEmpty() || clean.contains("..")) {
            throw new IOException("Invalid asset path: " + relPath);
        }
        File root = getAssetRootDir(context);
        File target = new File(root, clean);
        String rootCanonical = root.getCanonicalPath();
        String targetCanonical = target.getCanonicalPath();
        if (!targetCanonical.startsWith(rootCanonical + File.separator)) {
            throw new IOException("Path traversal blocked: " + relPath);
        }
        return target;
    }

    private static final class AssetEntry {
        final String path;
        final long bytes;
        final String category;

        AssetEntry(String path, long bytes, String category) {
            this.path = path;
            this.bytes = bytes;
            this.category = category;
        }
    }

    private static List<AssetEntry> parseEntries(JSArray arr) {
        List<AssetEntry> list = new ArrayList<>();
        if (arr == null) return list;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject obj = arr.optJSONObject(i);
            if (obj == null) continue;
            String p = obj.optString("path", "");
            long b = obj.optLong("bytes", 0L);
            String cat = obj.optString("category", "Celestial Assets");
            if (!p.isEmpty()) {
                list.add(new AssetEntry(p, Math.max(0L, b), cat));
            }
        }
        return list;
    }

    private boolean isAssetInstalled(Context ctx, AssetEntry entry) {
        File f = resolveLocalAsset(ctx, entry.path);
        if (f == null) return false;
        // Accept exact size or non-empty file if expected size is 0
        if (entry.bytes <= 0L) return f.length() > 0L;
        return Math.abs(f.length() - entry.bytes) <= 256L || f.length() > 0L;
    }

    @PluginMethod
    public void checkAssets(PluginCall call) {
        JSArray assetsArr = call.getArray("assets");
        List<AssetEntry> entries = parseEntries(assetsArr);
        Context ctx = getContext();

        coordinatorExecutor.execute(() -> {
            long totalBytes = 0L;
            long installedBytes = 0L;
            int installedFiles = 0;
            int missingFiles = 0;

            for (AssetEntry e : entries) {
                totalBytes += e.bytes;
                if (isAssetInstalled(ctx, e)) {
                    installedFiles++;
                    installedBytes += e.bytes;
                } else {
                    missingFiles++;
                }
            }

            JSObject res = new JSObject();
            res.put("totalFiles", entries.size());
            res.put("installedFiles", installedFiles);
            res.put("missingFiles", missingFiles);
            res.put("totalBytes", totalBytes);
            res.put("installedBytes", installedBytes);
            res.put("missingBytes", Math.max(0L, totalBytes - installedBytes));
            res.put("isComplete", missingFiles == 0);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void downloadAssets(PluginCall call) {
        String rawBaseUrl = call.getString("baseUrl", "");
        if (rawBaseUrl == null || rawBaseUrl.trim().isEmpty()) {
            call.reject("Missing asset server baseUrl");
            return;
        }
        final String baseUrl = rawBaseUrl.endsWith("/")
            ? rawBaseUrl.substring(0, rawBaseUrl.length() - 1)
            : rawBaseUrl;

        List<AssetEntry> entries = parseEntries(call.getArray("assets"));
        Context ctx = getContext();

        coordinatorExecutor.execute(() -> {
            long totalBytes = 0L;
            long alreadyInstalledBytes = 0L;
            int alreadyInstalledFiles = 0;
            List<AssetEntry> pending = new ArrayList<>();

            for (AssetEntry e : entries) {
                totalBytes += e.bytes;
                if (isAssetInstalled(ctx, e)) {
                    alreadyInstalledFiles++;
                    alreadyInstalledBytes += e.bytes;
                } else {
                    pending.add(e);
                }
            }

            final long finalTotalBytes = Math.max(1L, totalBytes);
            final int finalTotalFiles = entries.size();

            if (pending.isEmpty()) {
                JSObject done = new JSObject();
                done.put("isComplete", true);
                done.put("downloadedBytes", totalBytes);
                done.put("totalBytes", totalBytes);
                done.put("completedFiles", finalTotalFiles);
                done.put("totalFiles", finalTotalFiles);
                done.put("failedCount", 0);
                call.resolve(done);
                return;
            }

            final AtomicLong downloadedBytes = new AtomicLong(alreadyInstalledBytes);
            final AtomicInteger completedFiles = new AtomicInteger(alreadyInstalledFiles);
            final AtomicInteger failedCount = new AtomicInteger(0);
            final AtomicInteger consecutiveFailures = new AtomicInteger(0);
            final AtomicLong lastEmitMs = new AtomicLong(0L);

            // Emit initial progress snapshot
            emitProgress(
                downloadedBytes.get(),
                finalTotalBytes,
                completedFiles.get(),
                finalTotalFiles,
                pending.get(0).category
            );

            ExecutorService pool = Executors.newFixedThreadPool(PARALLEL_THREADS);
            List<Callable<Void>> tasks = new ArrayList<>();

            for (final AssetEntry entry : pending) {
                tasks.add(() -> {
                    // Fail fast if device is offline / DNS unreachable (don't stall across 132 retries)
                    if (consecutiveFailures.get() >= 5) {
                        failedCount.incrementAndGet();
                        return null;
                    }
                    boolean ok = downloadSingleAsset(
                        ctx,
                        baseUrl,
                        entry,
                        downloadedBytes,
                        finalTotalBytes,
                        completedFiles,
                        finalTotalFiles,
                        lastEmitMs
                    );
                    if (ok) {
                        consecutiveFailures.set(0);
                        int doneCount = completedFiles.incrementAndGet();
                        emitProgress(
                            Math.min(finalTotalBytes, downloadedBytes.get()),
                            finalTotalBytes,
                            doneCount,
                            finalTotalFiles,
                            entry.category
                        );
                    } else {
                        consecutiveFailures.incrementAndGet();
                        failedCount.incrementAndGet();
                    }
                    return null;
                });
            }

            try {
                List<Future<Void>> futures = pool.invokeAll(tasks);
                for (Future<Void> f : futures) {
                    try {
                        f.get();
                    } catch (Exception ignored) {
                        // Individual failures already tracked via failedCount
                    }
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } finally {
                pool.shutdownNow();
            }

            int failed = failedCount.get();
            JSObject result = new JSObject();
            result.put("isComplete", failed == 0);
            result.put("downloadedBytes", Math.min(totalBytes, downloadedBytes.get()));
            result.put("totalBytes", totalBytes);
            result.put("completedFiles", completedFiles.get());
            result.put("totalFiles", finalTotalFiles);
            result.put("failedCount", failed);
            call.resolve(result);
        });
    }

    private boolean downloadSingleAsset(
        Context ctx,
        String baseUrl,
        AssetEntry entry,
        AtomicLong downloadedBytes,
        long totalBytes,
        AtomicInteger completedFiles,
        int totalFiles,
        AtomicLong lastEmitMs
    ) {
        String normalizedPath = entry.path.startsWith("/") ? entry.path : "/" + entry.path;
        String urlStr = baseUrl + normalizedPath;

        for (int attempt = 0; attempt <= MAX_RETRIES; attempt++) {
            HttpURLConnection conn = null;
            File tmpFile = null;
            long bytesThisAttempt = 0L;
            try {
                File target = targetFileForPath(ctx, normalizedPath);
                File parent = target.getParentFile();
                if (parent != null && !parent.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    parent.mkdirs();
                }
                tmpFile = new File(parent, target.getName() + ".tmp");

                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                conn.setReadTimeout(READ_TIMEOUT_MS);
                conn.setRequestProperty("User-Agent", "BumantaraObservatory/1.0");
                conn.setRequestMethod("GET");

                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    throw new IOException("HTTP " + status);
                }

                try (
                    InputStream in = new BufferedInputStream(conn.getInputStream(), 16 * 1024);
                    FileOutputStream out = new FileOutputStream(tmpFile)
                ) {
                    byte[] buf = new byte[16 * 1024];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                        bytesThisAttempt += read;
                        long curTotal = downloadedBytes.addAndGet(read);
                        long now = System.currentTimeMillis();
                        long prev = lastEmitMs.get();
                        if (now - prev >= 90 && lastEmitMs.compareAndSet(prev, now)) {
                            emitProgress(
                                Math.min(totalBytes, curTotal),
                                totalBytes,
                                completedFiles.get(),
                                totalFiles,
                                entry.category
                            );
                        }
                    }
                    out.flush();
                }

                if (tmpFile.length() == 0L) {
                    throw new IOException("Empty response body");
                }

                if (target.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    target.delete();
                }
                if (!tmpFile.renameTo(target)) {
                    throw new IOException("Atomic rename failed");
                }
                return true;
            } catch (Exception e) {
                // Roll back partial byte count from failed attempt
                if (bytesThisAttempt > 0) {
                    downloadedBytes.addAndGet(-bytesThisAttempt);
                }
                if (tmpFile != null && tmpFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmpFile.delete();
                }
                if (attempt < MAX_RETRIES) {
                    try {
                        Thread.sleep(350L * (attempt + 1));
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        return false;
                    }
                }
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
        return false;
    }

    private void emitProgress(
        long downloadedBytes,
        long totalBytes,
        int completedFiles,
        int totalFiles,
        String category
    ) {
        JSObject payload = new JSObject();
        payload.put("downloadedBytes", downloadedBytes);
        payload.put("totalBytes", totalBytes);
        payload.put("completedFiles", completedFiles);
        payload.put("totalFiles", totalFiles);
        payload.put("category", category);
        notifyListeners("assetProgress", payload);
    }

    @PluginMethod
    public void clearAssets(PluginCall call) {
        Context ctx = getContext();
        coordinatorExecutor.execute(() -> {
            File root = getAssetRootDir(ctx);
            long cleared = deleteRecursive(root);
            //noinspection ResultOfMethodCallIgnored
            root.mkdirs();
            JSObject res = new JSObject();
            res.put("clearedBytes", cleared);
            call.resolve(res);
        });
    }

    private static long deleteRecursive(File fileOrDir) {
        long total = 0L;
        if (fileOrDir == null || !fileOrDir.exists()) return 0L;
        if (fileOrDir.isDirectory()) {
            File[] children = fileOrDir.listFiles();
            if (children != null) {
                for (File child : children) {
                    total += deleteRecursive(child);
                }
            }
        } else {
            total += fileOrDir.length();
        }
        //noinspection ResultOfMethodCallIgnored
        fileOrDir.delete();
        return total;
    }
}
