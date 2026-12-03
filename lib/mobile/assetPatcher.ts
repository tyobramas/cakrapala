"use client";

/**
 * Bumantara On-Demand Celestial Asset Patcher Client.
 *
 * Bridges to native Android `AssetPackPlugin` (`filesDir/bumantara_assets/`),
 * which downloads heavy celestial textures (Milky Way 8K, 88 constellation artworks,
 * HD planets & moons) once on first launch and serves them transparently to Three.js
 * & Image loaders 100% offline thereafter.
 */

import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { isCapacitorNative } from "./runtime";

export interface RemoteAssetEntry {
  path: string;
  bytes: number;
  category: string;
}

export interface MobileAssetManifest {
  version: string;
  totalBytes: number;
  fileCount: number;
  assets: RemoteAssetEntry[];
}

export interface AssetCheckResult {
  totalFiles: number;
  installedFiles: number;
  missingFiles: number;
  totalBytes: number;
  installedBytes: number;
  missingBytes: number;
  isComplete: boolean;
}

export interface AssetDownloadProgress {
  downloadedBytes: number;
  totalBytes: number;
  completedFiles: number;
  totalFiles: number;
  category: string;
  percent: number;
}

export interface AssetDownloadResult {
  isComplete: boolean;
  downloadedBytes: number;
  totalBytes: number;
  completedFiles: number;
  totalFiles: number;
  failedCount: number;
}

interface AssetPackPluginInterface {
  checkAssets(options: { assets: RemoteAssetEntry[] }): Promise<AssetCheckResult>;
  downloadAssets(options: {
    baseUrl: string;
    assets: RemoteAssetEntry[];
  }): Promise<AssetDownloadResult>;
  clearAssets(): Promise<{ clearedBytes: number }>;
  addListener(
    eventName: "assetProgress",
    listenerFunc: (data: Omit<AssetDownloadProgress, "percent">) => void,
  ): Promise<PluginListenerHandle>;
}

const AssetPack = registerPlugin<AssetPackPluginInterface>("AssetPack");

const DEFAULT_ASSET_ORIGIN = "https://cakrapala.vercel.app";

export function getAssetCdnBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_ASSET_CDN_URL?.trim() ||
    process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
    DEFAULT_ASSET_ORIGIN;
  return raw.replace(/\/+$/, "");
}

let cachedManifest: MobileAssetManifest | null = null;

export async function loadAssetManifest(): Promise<MobileAssetManifest | null> {
  if (cachedManifest) return cachedManifest;
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch("/mobile-asset-manifest.json", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as MobileAssetManifest;
    if (!data || !Array.isArray(data.assets)) return null;
    cachedManifest = data;
    return data;
  } catch {
    return null;
  }
}

export function formatMegabytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0.0 MB";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function checkCelestialAssets(): Promise<AssetCheckResult> {
  const manifest = await loadAssetManifest();
  if (!manifest || manifest.assets.length === 0 || !isCapacitorNative()) {
    return {
      totalFiles: 0,
      installedFiles: 0,
      missingFiles: 0,
      totalBytes: 0,
      installedBytes: 0,
      missingBytes: 0,
      isComplete: true,
    };
  }

  try {
    return await AssetPack.checkAssets({ assets: manifest.assets });
  } catch {
    return {
      totalFiles: manifest.fileCount,
      installedFiles: manifest.fileCount,
      missingFiles: 0,
      totalBytes: manifest.totalBytes,
      installedBytes: manifest.totalBytes,
      missingBytes: 0,
      isComplete: true,
    };
  }
}

export async function downloadCelestialAssets(
  onProgress?: (progress: AssetDownloadProgress) => void,
): Promise<AssetDownloadResult> {
  const manifest = await loadAssetManifest();
  if (!manifest || manifest.assets.length === 0 || !isCapacitorNative()) {
    return {
      isComplete: true,
      downloadedBytes: 0,
      totalBytes: 0,
      completedFiles: 0,
      totalFiles: 0,
      failedCount: 0,
    };
  }

  let handle: PluginListenerHandle | null = null;
  if (onProgress) {
    try {
      handle = await AssetPack.addListener("assetProgress", (raw) => {
        const total = Math.max(1, raw.totalBytes);
        const rawPct = Math.round((raw.downloadedBytes / total) * 100);
        const allFilesDone = raw.totalFiles > 0 && raw.completedFiles >= raw.totalFiles;
        const pct = allFilesDone
          ? 100
          : Math.max(0, Math.min(99, rawPct));
        onProgress({
          ...raw,
          percent: pct,
        });
      });
    } catch {
      handle = null;
    }
  }

  try {
    return await AssetPack.downloadAssets({
      baseUrl: getAssetCdnBaseUrl(),
      assets: manifest.assets,
    });
  } finally {
    if (handle) {
      void handle.remove().catch(() => {});
    }
  }
}

export async function clearCelestialAssets(): Promise<number> {
  if (!isCapacitorNative()) return 0;
  try {
    const res = await AssetPack.clearAssets();
    return res.clearedBytes ?? 0;
  } catch {
    return 0;
  }
}
