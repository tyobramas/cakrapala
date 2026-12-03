package com.cakrapala.observatory;

import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.view.animation.PathInterpolator;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.splashscreen.SplashScreenViewProvider;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends BridgeActivity {
    private SplashScreenViewProvider launchCover;
    private boolean firstFrameReady;
    private boolean sceneReady;
    private boolean fallbackScheduled;
    private float lastSafeTop = 0f;
    private float lastSafeRight = 0f;
    private float lastSafeBottom = 0f;
    private float lastSafeLeft = 0f;

    private final class BumantaraBootInterface {
        @JavascriptInterface
        public void onSceneReady() {
            runOnUiThread(() -> {
                sceneReady = true;
                firstFrameReady = true;
                releaseLaunchCoverIfReady();
            });
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        registerPlugin(SkyOrientationPlugin.class);
        registerPlugin(AssetPackPlugin.class);
        super.onCreate(savedInstanceState);

        // Keep the system-provided artwork over the drawing WebView until its
        // compositor acknowledges the local page. Neither callback has a fixed order.
        splash.setOnExitAnimationListener(cover -> {
            launchCover = cover;
            releaseLaunchCoverIfReady();
        });

        // Edge-to-edge obsidian canvas extending cleanly into display cutout areas
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.setBackgroundColor(Color.parseColor("#000104"));
            webView.addJavascriptInterface(new BumantaraBootInterface(), "BumantaraBoot");

            // Transparent local file interceptor: serves on-demand downloaded celestial textures
            // directly from `filesDir/bumantara_assets/` with zero changes to Three.js / Image loaders
            webView.setWebViewClient(
                new BridgeWebViewClient(this.bridge) {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        super.onPageFinished(view, url);
                        if ("about:blank".equals(url)) return;
                        injectSafeAreaIntoWebView();
                        if (!firstFrameReady) {
                            view.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                                @Override
                                public void onComplete(long requestId) {
                                    firstFrameReady = true;
                                    if (sceneReady) {
                                        releaseLaunchCoverIfReady();
                                    } else if (!fallbackScheduled) {
                                        fallbackScheduled = true;
                                        // Safety cap so splash never hangs even if WebGL or sub-route skips MenuEarth
                                        view.postDelayed(() -> {
                                            sceneReady = true;
                                            releaseLaunchCoverIfReady();
                                        }, 900);
                                    }
                                }
                            });
                        }
                    }

                    @Override
                    public WebResourceResponse shouldInterceptRequest(
                        WebView view,
                        WebResourceRequest request
                    ) {
                        if (request != null && "GET".equalsIgnoreCase(request.getMethod())) {
                            Uri uri = request.getUrl();
                            String path = uri != null ? uri.getPath() : null;
                            if (
                                path != null &&
                                (path.startsWith("/textures/") ||
                                    path.startsWith("/audio/") ||
                                    path.startsWith("/data/"))
                            ) {
                                File local = AssetPackPlugin.resolveLocalAsset(
                                    MainActivity.this,
                                    path
                                );
                                if (local != null) {
                                    try {
                                        Map<String, String> headers = new HashMap<>();
                                        headers.put("Access-Control-Allow-Origin", "*");
                                        headers.put("Cache-Control", "public, max-age=31536000");
                                        return new WebResourceResponse(
                                            guessMimeType(path),
                                            null,
                                            200,
                                            "OK",
                                            headers,
                                            new FileInputStream(local)
                                        );
                                    } catch (IOException ignored) {
                                        // Fall through to bundled asset server
                                    }
                                }
                            }
                        }
                        return super.shouldInterceptRequest(view, request);
                    }
                }
            );
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        applyImmersiveFullscreen();

        // Capture real Android displayCutout & gesture insets and push them to CSS variables
        // so punch-hole / notch clearance is exact on every Android phone in landscape
        View decor = getWindow().getDecorView();
        ViewCompat.setOnApplyWindowInsetsListener(decor, (v, insets) -> {
            Insets cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout());
            Insets sysGestures = insets.getInsets(WindowInsetsCompat.Type.mandatorySystemGestures());
            float density = Math.max(1f, getResources().getDisplayMetrics().density);

            lastSafeTop = cutout.top / density;
            lastSafeRight = Math.max(cutout.right, sysGestures.right) / density;
            lastSafeBottom = Math.max(cutout.bottom, sysGestures.bottom) / density;
            lastSafeLeft = Math.max(cutout.left, sysGestures.left) / density;

            injectSafeAreaIntoWebView();
            return insets;
        });
        ViewCompat.requestApplyInsets(decor);
    }

    private void releaseLaunchCoverIfReady() {
        if (firstFrameReady && sceneReady && launchCover != null) {
            SplashScreenViewProvider cover = launchCover;
            launchCover = null;
            float scale = android.provider.Settings.Global.getFloat(getContentResolver(),
                android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f);
            if (scale == 0f) {
                cover.remove();
                return;
            }
            View coverView = cover.getView();
            coverView.animate()
                .alpha(0f)
                .scaleX(1.035f)
                .scaleY(1.035f)
                .setDuration(360)
                .setInterpolator(new PathInterpolator(0.22f, 1f, 0.36f, 1f))
                .withEndAction(cover::remove)
                .start();
        }
    }

    private static String guessMimeType(String path) {
        String lower = path.toLowerCase(Locale.US);
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveFullscreen();
            injectSafeAreaIntoWebView();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        applyImmersiveFullscreen();
        getWindow().getDecorView().postDelayed(this::injectSafeAreaIntoWebView, 350);
    }

    private void applyImmersiveFullscreen() {
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    private void injectSafeAreaIntoWebView() {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;

        final String js = String.format(
            Locale.US,
            "(function(){var r=document.documentElement;if(!r)return;" +
                "r.style.setProperty('--native-safe-top','%.1fpx');" +
                "r.style.setProperty('--native-safe-right','%.1fpx');" +
                "r.style.setProperty('--native-safe-bottom','%.1fpx');" +
                "r.style.setProperty('--native-safe-left','%.1fpx');" +
                "window.__CAKRAPALA_INSETS__={top:%.1f,right:%.1f,bottom:%.1f,left:%.1f};})();",
            lastSafeTop, lastSafeRight, lastSafeBottom, lastSafeLeft,
            lastSafeTop, lastSafeRight, lastSafeBottom, lastSafeLeft
        );

        webView.post(() -> webView.evaluateJavascript(js, null));
    }
}
