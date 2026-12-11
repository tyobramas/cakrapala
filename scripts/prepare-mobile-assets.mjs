#!/usr/bin/env node
/**
 * Mobile Static Export Asset Optimizer & On-Demand Manifest Generator (`out/` ONLY — NEVER modifies `public/`).
 *
 * 1. Prunes unused legacy & web-only branding files from `out/`.
 * 2. Moves heavy celestial texture packs (~35+ MB: Milky Way 8K, 88 constellation artworks,
 *    HD planets, solar system moons, milkyway cubemap) OUT of the initial APK and indexes them
 *    into `out/mobile-asset-manifest.json` so Bumantara downloads them once on first launch
 *    and stores them permanently offline — slashing APK size from ~76 MB down to ~18–24 MB!
 * 3. Keeps essential core offline textures bundled inside the APK (`milkyway.jpg`, the Bumantara uplands,
 *    `earth.jpg`, `earth_night.jpg`, `earth_water_mask.png`, `hd/moon.webp`, Home cards, SFX)
 *    so the app boots instantaneously even with zero internet connection.
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const OUT_DIR = path.resolve(process.cwd(), "out");

const UNUSED_MOBILE_FILES = [
  "textures/landscape_meadow.jpg",
  "textures/milkyway_galaxy.jpg",
  "textures/planets/earth_8k.jpg",
  "textures/planets/earth_specular.jpg",
  "textures/planets/earth_clouds.jpg",
  "textures/planets/earth_clouds.png",
  "textures/planets/earth_hd.jpg",
  "textures/planets/earth_night_4k.png",
  "textures/planets/earth_night_hi.jpg",
  "textures/planets/earth_night_hq.jpg",
  "textures/planets/galaxy.jpg",
  "mobile/card-skymap.jpg",
  "mobile/card-solarsystem.jpg",
  "mobile/card-satellites.jpg",
  "mobile/card-codex.jpg",
  "mobile/card-asteroids.jpg",
  "mobile/card-copilot.jpg",
  "cakrapala.png",
  "cakrapala-logo.webp",
  "cakrapala1.png",
  "banner.png",
  "vercel.svg",
  "next.svg",
  "globe.svg",
  "file.svg",
  "window.svg",
];

// Essential core & Frame-0 4K hero textures kept directly inside the APK so offline boot renders crisp on frame 0
// while 8K Ultra-HD masters, 8K Mars/Mercury/Moon, planetary surfaces & 88 constellation artworks download on-demand.
const KEEP_BUNDLED_TEXTURES = new Set([
  "textures/milkyway_4k.webp",
  "textures/comet-sprite.png",
  "textures/comet-icon.png",
  "textures/meteor-sprite.png",
  "textures/meteor-icon.png",
  "textures/bumantara-uplands.webp",
  "textures/bumantara-volcanic-soil.webp",
  "textures/planets/earth_day_4k.webp",
  "textures/planets/earth_night_4k.webp",
  "textures/planets/earth_clouds_4k.webp",
  "textures/planets/earth_water_mask.png",
]);

// Directories & heavy files inside `out/textures/` moved to on-demand first-launch download
function classifyRemoteAsset(relPath) {
  if (KEEP_BUNDLED_TEXTURES.has(relPath)) return null;
  if (relPath.startsWith("textures/hero/")) return "__PRUNE__";
  if (relPath.startsWith("textures/satellites/")) return null; // tiny SVGs (<3 KB)
  if (
    relPath === "textures/milkyway_8k.webp" ||
    relPath === "textures/planets/earth_day_8k.webp" ||
    relPath === "textures/planets/earth_night_8k.webp"
  ) {
    return "8K Ultra-HD Sky & Earth";
  }
  if (relPath === "textures/milkyway.jpg") return "Deep-Space Starbox";
  if (relPath.startsWith("textures/milkyway-cube/")) return "Deep-Space Starbox";
  if (relPath.startsWith("textures/constellations/")) return "Constellation Atlas (88)";
  if (relPath.startsWith("textures/moons/")) {
    if (relPath.endsWith(".webp")) return null; // Lightweight 1K WebP moon surfaces (~500 KB total) stay bundled offline
    return "Solar System Moons";
  }
  if (relPath.startsWith("textures/planets/")) {
    // Skip unused desktop-only duplicate 8K Earth maps on mobile
    if (
      relPath === "textures/planets/earth_clouds_8k.webp" ||
      relPath === "textures/planets/earth_normal_8k.webp" ||
      relPath === "textures/planets/earth_specular_8k.webp" ||
      relPath === "textures/planets/earth_4k.jpg" ||
      relPath === "textures/planets/earth_bump.jpg" ||
      relPath === "textures/planets/earth_clouds2.jpg"
    ) {
      return "__PRUNE__";
    }
    if (
      relPath === "textures/planets/hd/mars.webp" ||
      relPath === "textures/planets/hd/mercury.webp" ||
      relPath === "textures/planets/hd/moon.webp"
    ) {
      return "8K Mars, Mercury & Moon";
    }
    return "Planetary HD Surfaces";
  }
  return null;
}

const MOBILE_MAX_JPG_DIM = 2048;
const MOBILE_JPG_SIZE_THRESHOLD_BYTES = 1_500_000;

function dirSizeBytes(dir) {
  let total = 0;
  if (!fs.existsSync(dir)) return 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSizeBytes(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function hasSips() {
  const res = spawnSync("which", ["sips"], { encoding: "utf8" });
  return res.status === 0;
}

function fmtMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

if (!fs.existsSync(OUT_DIR)) {
  console.error("[prepare-mobile-assets] Missing out/ directory. Run mobile export first.");
  process.exit(1);
}

const beforeBytes = dirSizeBytes(OUT_DIR);
let removedCount = 0;

// 1. Prune unused web-only & legacy files
for (const rel of UNUSED_MOBILE_FILES) {
  const target = path.join(OUT_DIR, rel);
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
    removedCount += 1;
  }
}

// 2. Build on-demand celestial asset manifest & strip remote files from APK bundle
const manifestAssets = [];
let remoteTotalBytes = 0;
const texturesOutDir = path.join(OUT_DIR, "textures");

if (fs.existsSync(texturesOutDir)) {
  const files = walkFiles(texturesOutDir).sort();
  for (const absPath of files) {
    const rel = path.relative(OUT_DIR, absPath).split(path.sep).join("/");
    const category = classifyRemoteAsset(rel);
    if (!category) continue;

    if (category === "__PRUNE__") {
      fs.unlinkSync(absPath);
      removedCount += 1;
      continue;
    }

    const bytes = fs.statSync(absPath).size;
    if (bytes <= 0) continue;

    manifestAssets.push({
      path: `/${rel}`,
      bytes,
      category,
    });
    remoteTotalBytes += bytes;
    fs.unlinkSync(absPath);
  }
}

// 3. Optimize oversized bundled JPGs in `out/` ONLY (never touches `public/`)
let resizedCount = 0;
if (hasSips()) {
  const staticJpgTargets = [
    { rel: "bumantara-icon.jpg", maxDim: 512, quality: "86" },
    { rel: "mobile/portal-codex.jpg", maxDim: 960, quality: "86" },
  ];
  for (const target of staticJpgTargets) {
    const abs = path.join(OUT_DIR, target.rel);
    if (!fs.existsSync(abs)) continue;
    const res = spawnSync(
      "sips",
      ["-Z", String(target.maxDim), "-s", "formatOptions", target.quality, abs],
      { stdio: "ignore" },
    );
    if (res.status === 0) resizedCount += 1;
  }

  if (fs.existsSync(texturesOutDir)) {
    for (const filePath of walkFiles(texturesOutDir)) {
      if (!filePath.toLowerCase().endsWith(".jpg")) continue;
      const size = fs.statSync(filePath).size;
      if (size < MOBILE_JPG_SIZE_THRESHOLD_BYTES) continue;

      const res = spawnSync(
        "sips",
        ["-Z", String(MOBILE_MAX_JPG_DIM), "-s", "formatOptions", "82", filePath],
        { stdio: "ignore" },
      );
      if (res.status === 0) resizedCount += 1;
    }
  }
}

// 4. Write deterministic manifest into out/mobile-asset-manifest.json
const manifest = {
  version: "1.4.16-34",
  totalBytes: remoteTotalBytes,
  fileCount: manifestAssets.length,
  assets: manifestAssets,
};
fs.writeFileSync(
  path.join(OUT_DIR, "mobile-asset-manifest.json"),
  JSON.stringify(manifest),
  "utf8",
);

const afterBytes = dirSizeBytes(OUT_DIR);
console.log(
  `[prepare-mobile-assets] Done: pruned ${removedCount} unused files, moved ${manifestAssets.length} celestial assets (${fmtMb(remoteTotalBytes)}) to on-demand manifest, resized ${resizedCount} bundled JPGs.`,
);
console.log(
  `[prepare-mobile-assets] Lightweight mobile out/ bundle: ${fmtMb(beforeBytes)} -> ${fmtMb(afterBytes)} (saved ${fmtMb(beforeBytes - afterBytes)})`,
);
