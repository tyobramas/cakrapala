#!/usr/bin/env node
/**
 * Android APK / Signed Release APK / Play Store AAB Build Helper for Bumantara.
 *
 * Automatically resolves JDK 21 (respecting JAVA_HOME first, then Android Studio's
 * bundled JBR or macOS java_home) and invokes Gradle (`assembleDebug`, `assembleRelease`, or `bundleRelease`).
 *
 * Usage:
 *   node scripts/build-android.mjs apk [--skip-sync]
 *   node scripts/build-android.mjs apk-release [--skip-sync]
 *   node scripts/build-android.mjs aab [--skip-sync]
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();
const ANDROID_DIR = path.join(ROOT, "android");
const APP_VERSION_FILE = path.join(ROOT, "lib", "mobile", "appVersion.ts");

function readAppVersionMeta() {
  const src = fs.readFileSync(APP_VERSION_FILE, "utf8");
  const verMatch = src.match(/BUMANTARA_VERSION\s*=\s*"([^"]+)"/);
  const buildMatch = src.match(/BUMANTARA_BUILD_NUMBER\s*=\s*(\d+)/);
  if (!verMatch || !buildMatch) {
    throw new Error(`Could not parse version constants from ${APP_VERSION_FILE}`);
  }
  return {
    versionName: verMatch[1],
    versionCode: Number(buildMatch[1]),
  };
}

const appMeta = readAppVersionMeta();

const rawMode = process.argv[2] || "apk";
const mode =
  rawMode === "aab" || rawMode === "apk-release" ? rawMode : "apk";
const skipSync = process.argv.includes("--skip-sync");

function javaMajorVersion(javaHome) {
  const bin = path.join(javaHome, "bin", "java");
  if (!fs.existsSync(bin)) return null;
  const res = spawnSync(bin, ["-version"], { encoding: "utf8" });
  const text = `${res.stdout || ""}\n${res.stderr || ""}`;
  const m = text.match(/version "(\d+)/);
  return m ? Number(m[1]) : null;
}

function resolveJdk21Home() {
  const candidates = [];
  if (process.env.JAVA_HOME) candidates.push(process.env.JAVA_HOME);

  // macOS standard java_home lookup for JDK 21
  const jh = spawnSync("/usr/libexec/java_home", ["-v", "21"], { encoding: "utf8" });
  if (jh.status === 0 && jh.stdout.trim()) candidates.push(jh.stdout.trim());

  // Standard Android Studio bundled JBR locations (macOS & Linux)
  candidates.push(
    "/Applications/Android Studio.app/Contents/jbr/Contents/Home",
    "/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home",
    "/usr/local/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home",
  );

  for (const dir of candidates) {
    if (fs.existsSync(dir) && javaMajorVersion(dir) === 21) {
      return dir;
    }
  }
  return null;
}

function runOrThrow(cmd, args, cwd, env = process.env) {
  const res = spawnSync(cmd, args, { cwd, stdio: "inherit", env });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(" ")}`);
  }
}

if (!skipSync) {
  runOrThrow("npm", ["run", "cap:sync"], ROOT);
}

const jdk21 = resolveJdk21Home();
if (!jdk21) {
  console.error(
    "❌ JDK 21 is required to compile Android Capacitor 8 projects. Set JAVA_HOME to JDK 21 or install Android Studio.",
  );
  process.exit(1);
}

const isReleaseMode = mode === "aab" || mode === "apk-release";
const keystorePropsPath = path.join(ANDROID_DIR, "keystore.properties");
const hasEnvSigning = Boolean(
  process.env.BUMANTARA_KEYSTORE_PATH &&
    process.env.BUMANTARA_KEYSTORE_PASSWORD &&
    process.env.BUMANTARA_KEY_ALIAS &&
    process.env.BUMANTARA_KEY_PASSWORD,
);

if (isReleaseMode && !fs.existsSync(keystorePropsPath) && !hasEnvSigning) {
  console.warn(
    "⚠️  [build:" +
      mode +
      "] No release keystore configured (android/keystore.properties or BUMANTARA_KEYSTORE_* env vars).",
  );
  console.warn(
    "   Gradle will produce an UNSIGNED release artifact. See MOBILE_RELEASE.md to configure Play Store signing.",
  );
}

const gradleTask =
  mode === "aab"
    ? "bundleRelease"
    : mode === "apk-release"
      ? "assembleRelease"
      : "assembleDebug";
console.log(`🤖 [build:${mode}] Bumantara v${appMeta.versionName} (Build ${appMeta.versionCode})`);
console.log(`🤖 [build:${mode}] Using JDK 21 at: ${jdk21}`);
console.log(`🤖 [build:${mode}] Running ./gradlew ${gradleTask}...`);

runOrThrow(
  "./gradlew",
  [
    gradleTask,
    `-PversionName=${appMeta.versionName}`,
    `-PversionCode=${appMeta.versionCode}`,
  ],
  ANDROID_DIR,
  {
    ...process.env,
    JAVA_HOME: jdk21,
    PATH: `${path.join(jdk21, "bin")}:${process.env.PATH || ""}`,
  },
);

const artifactCandidates =
  mode === "aab"
    ? [path.join(ANDROID_DIR, "app/build/outputs/bundle/release/app-release.aab")]
    : mode === "apk-release"
      ? [
          path.join(ANDROID_DIR, "app/build/outputs/apk/release/app-release.apk"),
          path.join(ANDROID_DIR, "app/build/outputs/apk/release/app-release-unsigned.apk"),
        ]
      : [path.join(ANDROID_DIR, "app/build/outputs/apk/debug/app-debug.apk")];

const artifact = artifactCandidates.find((p) => fs.existsSync(p));
if (artifact) {
  const ext = mode === "aab" ? "aab" : "apk";
  const suffix = mode === "apk-release" ? "-release" : "";
  const versionedName = `bumantara-v${appMeta.versionName}-b${appMeta.versionCode}${suffix}.${ext}`;
  const versionedPath = path.join(path.dirname(artifact), versionedName);
  fs.copyFileSync(artifact, versionedPath);
  const sizeMb = (fs.statSync(versionedPath).size / (1024 * 1024)).toFixed(2);
  console.log(`✅ [build:${mode}] Artifact ready: ${versionedPath} (${sizeMb} MB)`);
}
