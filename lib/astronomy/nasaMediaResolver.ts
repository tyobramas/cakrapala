/**
 * Shared Zero-Hallucination NASA Image & Video Library Resolver (Web & Mobile).
 *
 * Principles:
 *  - ZERO hardcoded fake fallback images and ZERO unverified IDs.
 *  - For the 8 canonical Solar System bodies (Sun + 7 planets), resolves directly
 *    against NASA's official `images-api.nasa.gov/search?nasa_id=<VERIFIED_ID>`
 *    so title, photographer credit, and image URL come live from NASA's registry.
 *  - For deep-sky objects (nebulae, galaxies, star clusters) and named stars,
 *    queries NASA's strict `title=` endpoint and enforces exact whole-word title
 *    matching while rejecting artist concepts, briefings, diagrams, and wrong-body
 *    flyby shots. Returns `null` honestly when no authentic match exists.
 */

export interface VerifiedNasaImage {
  imageUrl: string;
  thumbnailUrl: string;
  title: string;
  description: string;
  photographer: string;
  nasaId: string;
  dateCreated: string;
  source: "nasa-api";
}

export interface NasaApiSearchItem {
  data?: Array<{
    nasa_id?: string;
    title?: string;
    description?: string;
    photographer?: string;
    secondary_creator?: string;
    center?: string;
    date_created?: string;
  }>;
  links?: Array<{
    href?: string;
    rel?: string;
    render?: string;
  }>;
}

/**
 * Official NASA JPL / SDO / Cassini / Voyager / MESSENGER / Mariner 10 catalog IDs
 * verified directly against `images-api.nasa.gov/search?nasa_id=...`.
 */
export const VERIFIED_SOLAR_SYSTEM_NASA_IDS: Record<string, string> = {
  sun: "PIA26681",      // Image of Sun From NASA's Solar Dynamics Observatory
  mercury: "PIA15162",  // Mercury Globe: 0°N, 180°E (MESSENGER)
  venus: "PIA23791",    // Venus from Mariner 10 (natural full-disc cloud portrait)
  mars: "PIA00407",     // Global Color Views of Mars (Viking Orbiter)
  jupiter: "PIA04866",  // Cassini Jupiter Portrait (full globe + Great Red Spot)
  saturn: "PIA06193",   // The Greatest Saturn Portrait... Yet (Cassini)
  uranus: "PIA18182",   // Uranus as seen by NASA Voyager 2
  neptune: "PIA01492",  // Neptune Full Globe (Voyager 2)
};

const REJECT_TITLE_PATTERN =
  /\b(artist'?s?\s+concept|illustration|diagram|chart|graph|briefing|conference|press|mission\s+tech|project\s+mercury|rover|astronaut|crew|portrait\s+of|logo|badge|patch|selfie|team|engineer|launch\s+pad|building|animation|transit|conjunction|from\s+saturn|from\s+mars|from\s+earth|from\s+jupiter|moons?\s+of)\b/i;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeHttps(url: string): string {
  return url.replace(/^http:\/\//i, "https://");
}

/**
 * Resolves a canonical Solar System body key if the query refers strictly to one of the 8 bodies.
 */
export function resolveCanonicalSolarBodyKey(rawQuery: string): string | null {
  const cleaned = rawQuery.replace(/\(.*?\)/g, "").trim().toLowerCase();
  if (cleaned in VERIFIED_SOLAR_SYSTEM_NASA_IDS) {
    return cleaned;
  }
  if (cleaned === "the sun" || cleaned === "sol") {
    return "sun";
  }
  return null;
}

/**
 * Strictly selects the best authentic NASA astronomical image from `images-api.nasa.gov` items.
 * Returns `null` if no item honestly matches `expectedName` in its title without violating exclusions.
 */
export function selectVerifiedNasaItem(
  items: NasaApiSearchItem[] | undefined,
  expectedName: string,
  options?: { bypassTitleCheck?: boolean },
): VerifiedNasaImage | null {
  if (!Array.isArray(items) || items.length === 0) return null;

  const cleanTarget = expectedName.replace(/\(.*?\)/g, "").trim();
  const exactWordRegex = cleanTarget
    ? new RegExp(`\\b${escapeRegex(cleanTarget)}\\b`, "i")
    : null;

  for (const item of items) {
    const meta = item.data?.[0];
    const previewHref =
      item.links?.find((l) => l.render === "image" || l.rel === "preview")?.href ??
      item.links?.[0]?.href;

    if (!meta || !previewHref) continue;

    const title = (meta.title || "").trim();
    if (!options?.bypassTitleCheck) {
      if (!title) continue;
      if (exactWordRegex && !exactWordRegex.test(title)) continue;
      if (REJECT_TITLE_PATTERN.test(title)) continue;
      if (meta.description && /\bartist'?s?\s+concept\b/i.test(meta.description)) continue;
    }

    const thumbHttps = normalizeHttps(previewHref);
    // Prefer `~medium.jpg` for crisp fast loading (fallback cleanly to whatever NASA served)
    const imageUrl = thumbHttps.includes("~thumb.jpg")
      ? thumbHttps.replace("~thumb.jpg", "~medium.jpg")
      : thumbHttps;

    return {
      imageUrl,
      thumbnailUrl: thumbHttps,
      title: title || cleanTarget,
      description: meta.description || `Official NASA astronomical imagery for ${cleanTarget}.`,
      photographer:
        meta.photographer || meta.secondary_creator || meta.center || "NASA / JPL / STScI",
      nasaId: meta.nasa_id || "",
      dateCreated: meta.date_created || "",
      source: "nasa-api",
    };
  }

  return null;
}

/**
 * Queries NASA's official public CORS-enabled Image & Video Library REST API.
 * - Canonical Solar System bodies are fetched by exact verified `nasa_id`.
 * - Stars, nebulae, and galaxies are fetched via strict `title=` matching with validation.
 */
export async function queryOfficialNasaImage(
  rawQuery: string,
  options?: {
    signal?: AbortSignal;
    canonicalIdHint?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<VerifiedNasaImage | null> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const canonicalKey =
    resolveCanonicalSolarBodyKey(options?.canonicalIdHint || "") ??
    resolveCanonicalSolarBodyKey(rawQuery);

  // 1. Canonical Solar System bodies -> query exact official NASA catalog ID live
  if (canonicalKey) {
    const nasaId = VERIFIED_SOLAR_SYSTEM_NASA_IDS[canonicalKey];
    const url = `https://images-api.nasa.gov/search?nasa_id=${encodeURIComponent(nasaId)}`;
    const res = await fetchFn(url, {
      signal: options?.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { collection?: { items?: NasaApiSearchItem[] } };
    return selectVerifiedNasaItem(json?.collection?.items, canonicalKey, {
      bypassTitleCheck: true,
    });
  }

  // 2. Deep-Sky Objects & Named Stars -> strict title-based search against NASA Image Library
  const cleanTitle = rawQuery.replace(/\(.*?\)/g, "").trim();
  if (!cleanTitle) return null;

  const url = `https://images-api.nasa.gov/search?title=${encodeURIComponent(cleanTitle)}&media_type=image&page_size=12`;
  const res = await fetchFn(url, {
    signal: options?.signal,
    headers: { Accept: "application/json" },
  });
  if (!res.ok) return null;

  const json = (await res.json()) as { collection?: { items?: NasaApiSearchItem[] } };
  return selectVerifiedNasaItem(json?.collection?.items, cleanTitle);
}
