"use client";

/**
 * cneosFireballClient — Live Official NASA/JPL CNEOS Fireball & Bolide Fetcher.
 *
 * - Web: fetches via `/api/meteors/fireballs` (server-cached 1 hour).
 * - Native Capacitor (Android/iOS): uses `CapacitorHttp.get()` directly against
 *   `https://ssd-api.jpl.nasa.gov/fireball.api` (zero CORS).
 * - Persists the latest official snapshot in `localStorage` for offline inspection.
 */

import { CapacitorHttp } from "@capacitor/core";
import { isCapacitorNative } from "@/lib/mobile/runtime";
import {
  parseCneosFireballPayload,
  type CneosFireballApiResponse,
  type CneosFireballEvent,
} from "./cneosFireballs";

const CACHE_KEY = "bumantara:cneos:fireballs:v1";
const CACHE_TTL_MS = 6 * 3600_000; // 6 hours
const CNEOS_DIRECT_URL =
  "https://ssd-api.jpl.nasa.gov/fireball.api?limit=50&req-loc=true&sort=-date";

export interface CneosFireballSnapshot {
  fireballs: CneosFireballEvent[];
  fetchedAtIso: string;
  source: "NASA/JPL CNEOS Fireball Data API";
}

export function readCachedCneosFireballs(): CneosFireballSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CneosFireballSnapshot>;
    if (!Array.isArray(parsed.fireballs) || parsed.fireballs.length === 0) return null;
    return {
      fireballs: parsed.fireballs,
      fetchedAtIso: parsed.fetchedAtIso || new Date().toISOString(),
      source: "NASA/JPL CNEOS Fireball Data API",
    };
  } catch {
    return null;
  }
}

function writeCachedCneosFireballs(snapshot: CneosFireballSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Non-fatal storage quota error
  }
}

export function isCneosCacheFresh(snapshot: CneosFireballSnapshot | null): boolean {
  if (!snapshot) return false;
  const ageMs = Date.now() - new Date(snapshot.fetchedAtIso).getTime();
  return Number.isFinite(ageMs) && ageMs >= 0 && ageMs < CACHE_TTL_MS;
}

export async function fetchOfficialCneosFireballs(
  forceRefresh = false,
): Promise<CneosFireballSnapshot | null> {
  const cached = readCachedCneosFireballs();
  if (!forceRefresh && isCneosCacheFresh(cached)) {
    return cached;
  }

  try {
    if (isCapacitorNative()) {
      const res = await CapacitorHttp.get({
        url: CNEOS_DIRECT_URL,
        connectTimeout: 12000,
        readTimeout: 12000,
        headers: { Accept: "application/json" },
      });
      if (res.status >= 200 && res.status < 300 && res.data) {
        const payload = (
          typeof res.data === "string" ? JSON.parse(res.data) : res.data
        ) as CneosFireballApiResponse;
        const fireballs = parseCneosFireballPayload(payload);
        if (fireballs.length > 0) {
          const snapshot: CneosFireballSnapshot = {
            fireballs,
            fetchedAtIso: new Date().toISOString(),
            source: "NASA/JPL CNEOS Fireball Data API",
          };
          writeCachedCneosFireballs(snapshot);
          return snapshot;
        }
      }
    } else {
      const res = await fetch("/api/meteors/fireballs", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as {
          fireballs?: CneosFireballEvent[];
          fetchedAtIso?: string;
        };
        if (Array.isArray(json.fireballs) && json.fireballs.length > 0) {
          const snapshot: CneosFireballSnapshot = {
            fireballs: json.fireballs,
            fetchedAtIso: json.fetchedAtIso || new Date().toISOString(),
            source: "NASA/JPL CNEOS Fireball Data API",
          };
          writeCachedCneosFireballs(snapshot);
          return snapshot;
        }
      }
    }
  } catch {
    // Offline fallback to last verified snapshot
  }

  return cached;
}
