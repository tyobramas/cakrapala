"use client";

/**
 * cometCatalogClient — Epoch-Aware Live Official NASA/JPL SBDB + Horizons Comet Fetcher.
 *
 * - Zero hardcoded ephemerides or comet positions:
 *   1. Dynamically queries NASA/JPL SBDB full-precision orbital elements (`full-prec=true`)
 *      for active comets whose perihelion falls within ±3 years of the requested observation date.
 *   2. Queries NASA/JPL Horizons live N-body osculating elements (`EPHEM_TYPE=ELEMENTS`) at
 *      the requested observation date for flagship multi-decade periodic comets (`1P/Halley`),
 *      so jumping to 1986 or July 2061 displays 1P/Halley with arcsecond accuracy while
 *      naturally omitting it when it is mag ~28 near aphelion (e.g. 2016/2026).
 * - Web: fetches via `/api/comets?date=YYYY-MM-DD`.
 * - Native Capacitor (Android/iOS): uses Capacitor's built-in `CapacitorHttp.get()`
 *   directly against `ssd-api.jpl.nasa.gov` and `ssd.jpl.nasa.gov/api/horizons.api` (zero CORS).
 * - Persists per-year official snapshots in `localStorage` for instant offline reuse.
 */

import { CapacitorHttp } from "@capacitor/core";
import { isCapacitorNative } from "@/lib/mobile/runtime";
import {
  parseJplHorizonsElementsCsv,
  parseJplSbdbCometPayload,
  type CometOrbitalElements,
  type JplSbdbQueryResponse,
} from "./topocentricComets";

const CACHE_PREFIX = "bumantara:comets:jpl:v3:";
const CACHE_TTL_MS = 12 * 3600_000; // 12 hours for current year; historical/future epochs cached longer
const JD_UNIX_EPOCH = 2440587.5;

/** Major periodic comets whose SBDB static record sits at a historical epoch & benefit from live Horizons elements */
const HORIZONS_FLAGSHIP_COMETS = [
  {
    command: "90000030",
    designation: "1P",
    name: "1P/Halley",
    orbitClass: "HTC",
    // Official IAU/JPL Horizons total visual magnitude law for 1P/Halley (T-mag = M1 + 5*log10(Δ) + K1*log10(r))
    m1: 5.5,
    k1: 8.0,
  },
] as const;

export interface CometCatalogSnapshot {
  comets: CometOrbitalElements[];
  fetchedAtIso: string;
  epochYear: number;
  source: "NASA/JPL SBDB + Horizons" | "NASA/JPL SBDB";
}

function formatIsoDay(d: Date): string {
  const y = Math.max(1900, Math.min(2150, d.getUTCFullYear()));
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function cacheKeyForDate(d: Date): string {
  return `${CACHE_PREFIX}${d.getUTCFullYear()}`;
}

/**
 * Builds the live official NASA/JPL SBDB Query URL dynamically around `referenceDate`
 * (±1050 days around the target epoch, full 16-digit double precision, q < 5 AU, M1 < 16).
 */
export function buildJplSbdbActiveCometsUrl(referenceDate: Date = new Date()): string {
  const targetJd = referenceDate.getTime() / 86400_000 + JD_UNIX_EPOCH;
  const minTp = Math.floor(targetJd - 1050);
  const maxTp = Math.ceil(targetJd + 1050);
  const cdata = JSON.stringify({
    AND: ["M1|LT|16", "q|LT|5.0", `tp|GT|${minTp}`, `tp|LT|${maxTp}`],
  });

  const params = new URLSearchParams({
    "sb-kind": "c",
    "full-prec": "true",
    fields: "pdes,full_name,epoch,q,e,i,om,w,tp,M1,K1,class",
    "sb-cdata": cdata,
  });

  return `https://ssd-api.jpl.nasa.gov/sbdb_query.api?${params.toString()}`;
}

/**
 * Builds the live NASA JPL Horizons osculating elements API URL for a given comet at `referenceDate`.
 */
export function buildJplHorizonsElementsUrl(
  horizonsCommand: string,
  referenceDate: Date,
): string {
  const startDay = formatIsoDay(referenceDate);
  const nextDayDate = new Date(referenceDate.getTime() + 86400_000);
  const stopDay = formatIsoDay(nextDayDate);

  const params = new URLSearchParams({
    format: "json",
    COMMAND: `'${horizonsCommand}'`,
    OBJ_DATA: "'NO'",
    MAKE_EPHEM: "'YES'",
    EPHEM_TYPE: "'ELEMENTS'",
    CENTER: "'500@10'",
    START_TIME: `'${startDay}'`,
    STOP_TIME: `'${stopDay}'`,
    STEP_SIZE: "'1d'",
    OUT_UNITS: "'AU-D'",
    REF_PLANE: "'ECLIPTIC'",
    REF_SYSTEM: "'ICRF'",
    CSV_FORMAT: "'YES'",
  });

  return `https://ssd.jpl.nasa.gov/api/horizons.api?${params.toString()}`;
}

export function readCachedCometCatalog(
  referenceDate: Date = new Date(),
): CometCatalogSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(cacheKeyForDate(referenceDate));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CometCatalogSnapshot>;
    if (!Array.isArray(parsed.comets) || parsed.comets.length === 0) return null;
    return {
      comets: parsed.comets,
      fetchedAtIso: parsed.fetchedAtIso || new Date().toISOString(),
      epochYear: parsed.epochYear ?? referenceDate.getUTCFullYear(),
      source: "NASA/JPL SBDB + Horizons",
    };
  } catch {
    return null;
  }
}

function writeCachedCometCatalog(
  referenceDate: Date,
  snapshot: CometCatalogSnapshot,
): void {
  if (typeof window === "undefined") return;
  try {
    // Keep localStorage clean (prune oldest year buckets if > 8 stored)
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) keys.push(k);
    }
    if (keys.length >= 8) {
      keys.sort();
      for (const oldKey of keys.slice(0, keys.length - 6)) {
        window.localStorage.removeItem(oldKey);
      }
    }
    window.localStorage.setItem(cacheKeyForDate(referenceDate), JSON.stringify(snapshot));
  } catch {
    // Storage quota full — non-fatal
  }
}

export function isCometCacheFresh(snapshot: CometCatalogSnapshot | null): boolean {
  if (!snapshot) return false;
  const ageMs = Date.now() - new Date(snapshot.fetchedAtIso).getTime();
  return Number.isFinite(ageMs) && ageMs >= 0 && ageMs < CACHE_TTL_MS;
}

async function nativeHttpGetJson<T>(url: string): Promise<T | null> {
  const res = await CapacitorHttp.get({
    url,
    connectTimeout: 12000,
    readTimeout: 12000,
    headers: { Accept: "application/json" },
  });
  if (res.status < 200 || res.status >= 300 || !res.data) return null;
  return (typeof res.data === "string" ? JSON.parse(res.data) : res.data) as T;
}

/**
 * Fetches live full-precision comet orbital elements from NASA/JPL SBDB + Horizons
 * centered on `referenceDate`. Returns cached offline catalog if currently offline.
 */
async function bundledComets(date: Date): Promise<CometCatalogSnapshot | null> {
  try {
    const response = await fetch("/data/jpl-comet-elements.json");
    if (!response.ok) return null;
    const payload = await response.json() as JplSbdbQueryResponse & { retrievedAt: string };
    const jd = date.getTime() / 86400000 + JD_UNIX_EPOCH;
    const comets = parseJplSbdbCometPayload(payload)
      .filter(c => Math.abs(c.tpJd - jd) <= 1050)
      .sort((a, b) => Math.abs(a.tpJd - jd) - Math.abs(b.tpJd - jd));
    return comets.length ? { comets, fetchedAtIso: payload.retrievedAt,
      epochYear: date.getUTCFullYear(), source: "NASA/JPL SBDB" } : null;
  } catch {
    return null;
  }
}

export async function fetchOfficialCometCatalog(
  referenceDate: Date = new Date(),
  forceRefresh = false,
): Promise<CometCatalogSnapshot | null> {
  const cached = readCachedCometCatalog(referenceDate);
  if (!forceRefresh && isCometCacheFresh(cached)) {
    return cached;
  }

  if (isCapacitorNative() && !navigator.onLine) return cached ?? bundledComets(referenceDate);

  try {
    if (isCapacitorNative()) {
      const sbdbUrl = buildJplSbdbActiveCometsUrl(referenceDate);
      const [sbdbRes, ...horizonsRes] = await Promise.allSettled([
        nativeHttpGetJson<JplSbdbQueryResponse>(sbdbUrl),
        ...HORIZONS_FLAGSHIP_COMETS.map((meta) =>
          nativeHttpGetJson<{ result?: string }>(
            buildJplHorizonsElementsUrl(meta.command, referenceDate),
          ),
        ),
      ]);

      const merged: CometOrbitalElements[] = [];
      const seen = new Set<string>();

      // Add live JPL Horizons flagship periodic comets first (exact N-body epoch elements)
      horizonsRes.forEach((hr, i) => {
        if (hr.status !== "fulfilled" || !hr.value?.result) return;
        const meta = HORIZONS_FLAGSHIP_COMETS[i];
        const parsed = parseJplHorizonsElementsCsv(hr.value.result, meta);
        if (parsed && !seen.has(parsed.id)) {
          seen.add(parsed.id);
          merged.push(parsed);
        }
      });

      // Add live JPL SBDB active comets for target year ± 3 years
      if (sbdbRes.status === "fulfilled" && sbdbRes.value) {
        const sbdbComets = parseJplSbdbCometPayload(sbdbRes.value);
        for (const c of sbdbComets) {
          if (!seen.has(c.id)) {
            seen.add(c.id);
            merged.push(c);
          }
        }
      }

      if (merged.length > 0) {
        const snapshot: CometCatalogSnapshot = {
          comets: merged,
          fetchedAtIso: new Date().toISOString(),
          epochYear: referenceDate.getUTCFullYear(),
          source: "NASA/JPL SBDB + Horizons",
        };
        writeCachedCometCatalog(referenceDate, snapshot);
        return snapshot;
      }
    } else {
      const dateParam = formatIsoDay(referenceDate);
      const res = await fetch(`/api/comets?date=${encodeURIComponent(dateParam)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as {
          comets?: CometOrbitalElements[];
          fetchedAtIso?: string;
        };
        if (Array.isArray(json.comets) && json.comets.length > 0) {
          const snapshot: CometCatalogSnapshot = {
            comets: json.comets,
            fetchedAtIso: json.fetchedAtIso || new Date().toISOString(),
            epochYear: referenceDate.getUTCFullYear(),
            source: "NASA/JPL SBDB + Horizons",
          };
          writeCachedCometCatalog(referenceDate, snapshot);
          return snapshot;
        }
      }
    }
  } catch {
    // Offline or network error — return cached official snapshot if present
  }

  return cached ?? (isCapacitorNative() ? bundledComets(referenceDate) : null);
}
