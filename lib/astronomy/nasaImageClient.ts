/**
 * Cross-Platform Celestial Imagery Client (Web API + Direct Verified NASA Image Library + Offline Planet Maps).
 *
 * - On Web browsers: calls `/api/nasa/image?q=...` (powered by the exact same `nasaMediaResolver`).
 * - On packaged Capacitor mobile apps: calls NASA's official public CORS-enabled
 *   `images-api.nasa.gov/search` via `queryOfficialNasaImage` (exact verified NASA PIA IDs
 *   for Solar System planets/Sun, strict whole-word `title=` matching for deep-sky/stars).
 * - If completely offline, Sun & the 7 planets fall back cleanly to genuine bundled NASA textures;
 *   other objects return `null` honestly rather than displaying an inaccurate image.
 */

import { apiFetch } from "@/lib/mobile/apiClient";
import { isCapacitorNative } from "@/lib/mobile/runtime";
import { queryOfficialNasaImage } from "./nasaMediaResolver";

export interface CelestialImageResult {
  imageUrl: string;
  title: string;
  photographer: string;
}

const MEMORY_CACHE = new Map<string, CelestialImageResult | null>();

const OFFLINE_BUNDLED_PLANET_MAPS: Record<string, { path: string; title: string; credit: string }> = {
  sun: { path: "/textures/planets/sun.jpg", title: "The Sun — Solar Photosphere", credit: "NASA / SDO" },
  mercury: { path: "/textures/planets/mercury.jpg", title: "Mercury — MESSENGER Global Map", credit: "NASA / JHUAPL" },
  venus: { path: "/textures/planets/venus.jpg", title: "Venus — Magellan Global Map", credit: "NASA / JPL" },
  mars: { path: "/textures/planets/mars.jpg", title: "Mars — Global Viking Mosaic", credit: "NASA / JPL-Caltech" },
  jupiter: { path: "/textures/planets/jupiter.jpg", title: "Jupiter — Cassini Global Map", credit: "NASA / JPL / SSI" },
  saturn: { path: "/textures/planets/saturn.jpg", title: "Saturn — Cassini Global Map", credit: "NASA / JPL-Caltech" },
  uranus: { path: "/textures/planets/uranus.jpg", title: "Uranus — Voyager 2 Map", credit: "NASA / JPL" },
  neptune: { path: "/textures/planets/neptune.jpg", title: "Neptune — Voyager 2 Map", credit: "NASA / JPL" },
};

/**
 * Fetches verified, scientifically accurate NASA imagery for any selected sky object.
 */
export async function fetchCelestialObjectImage(params: {
  id: string;
  name: string;
  query: string;
  type: "star" | "planet" | "sun" | "nebula";
  signal?: AbortSignal;
}): Promise<CelestialImageResult | null> {
  const cacheKey = `${params.type}:${params.id.toLowerCase()}:${params.query.toLowerCase()}`;
  if (MEMORY_CACHE.has(cacheKey)) {
    return MEMORY_CACHE.get(cacheKey) ?? null;
  }

  const isMobile =
    process.env.NEXT_PUBLIC_BUILD_TARGET === "mobile" || isCapacitorNative();

  // 1. Web runtime: use `/api/nasa/image` (backed by identical `queryOfficialNasaImage`)
  if (!isMobile) {
    try {
      const res = await apiFetch(`/api/nasa/image?q=${encodeURIComponent(params.query)}`, {
        signal: params.signal,
      });
      if (res.ok) {
        const d = (await res.json()) as {
          imageUrl?: string | null;
          title?: string;
          photographer?: string;
        };
        const result = d?.imageUrl
          ? {
              imageUrl: d.imageUrl,
              title: d.title || params.name,
              photographer: d.photographer || "NASA / JPL / STScI",
            }
          : null;
        MEMORY_CACHE.set(cacheKey, result);
        return result;
      }
    } catch {
      // Fall through to direct official NASA query
    }
  }

  // 2. Direct official NASA Image Library query (verified PIA ID for planets/Sun; strict title match for stars/DSO)
  try {
    const canonicalHint =
      params.type === "planet" || params.type === "sun" ? params.id : undefined;
    const verified = await queryOfficialNasaImage(params.query, {
      signal: params.signal,
      canonicalIdHint: canonicalHint,
    });
    if (verified) {
      const result: CelestialImageResult = {
        imageUrl: verified.imageUrl,
        title: verified.title,
        photographer: verified.photographer,
      };
      MEMORY_CACHE.set(cacheKey, result);
      return result;
    }
    // Online query succeeded with no verified match -> cache null so we never fabricate an unrelated image
    MEMORY_CACHE.set(cacheKey, null);
    return null;
  } catch {
    // Offline / network error -> allow genuine bundled NASA planet maps as offline fallback
    const local = OFFLINE_BUNDLED_PLANET_MAPS[params.id.toLowerCase()];
    if (local) {
      return {
        imageUrl: local.path,
        title: local.title,
        photographer: `${local.credit} (Offline Map)`,
      };
    }
    return null;
  }
}
