#!/usr/bin/env node
/**
 * Crash-Safe Mobile Static Export Orchestrator for Capacitor (iOS & Android).
 *
 * Guarantees ZERO breakage to the Next.js Web app:
 *  - Temporarily moves server-only `app/api/` aside during `BUILD_TARGET=mobile`
 *    static export and atomically restores it in `finally` + signal handlers.
 *  - Uses isolated `.next-mobile/` build cache (web `.next/` is never touched).
 *  - Optimizes static assets inside `out/` only (`public/` is never modified).
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();
const API_DIR = path.join(ROOT, "app", "api");
const STAGED_API_DIR = path.join(ROOT, ".mobile-staging-api");

let movedApi = false;

function restoreApiDir() {
  if (!movedApi) return;
  if (fs.existsSync(STAGED_API_DIR) && !fs.existsSync(API_DIR)) {
    fs.renameSync(STAGED_API_DIR, API_DIR);
  }
  movedApi = false;
}

for (const sig of ["SIGINT", "SIGTERM", "uncaughtException"]) {
  process.on(sig, (err) => {
    restoreApiDir();
    if (sig === "uncaughtException") {
      console.error(err);
    }
    process.exit(1);
  });
}

function runOrThrow(cmd, args, extraEnv = {}) {
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(" ")}`);
  }
}

try {
  // Recover cleanly if a previous interrupted run left staged API directory behind
  if (fs.existsSync(STAGED_API_DIR) && !fs.existsSync(API_DIR)) {
    fs.renameSync(STAGED_API_DIR, API_DIR);
  }

  console.log("📱 [build:mobile] Copying Cesium static assets...");
  runOrThrow("node", ["scripts/copy-cesium-assets.mjs"]);

  if (fs.existsSync(API_DIR)) {
    fs.renameSync(API_DIR, STAGED_API_DIR);
    movedApi = true;
  }

  console.log("📱 [build:mobile] Exporting static Next.js bundle (BUILD_TARGET=mobile)...");
  runOrThrow("npx", ["next", "build", "--webpack"], {
    BUILD_TARGET: "mobile",
  });
} finally {
  restoreApiDir();
}

console.log("📱 [build:mobile] Optimizing mobile out/ asset bundle...");
runOrThrow("node", ["scripts/prepare-mobile-assets.mjs"]);

console.log("✅ [build:mobile] Capacitor webDir (out/) is ready.");
