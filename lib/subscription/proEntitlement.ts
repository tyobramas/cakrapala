/**
 * Bumantara Mobile Subscription & Pro Entitlement Engine.
 *
 * Strictly enforces Gratis vs Pro tiers inside Capacitor Mobile builds (`isCapacitorNative()`)
 * or explicit preview mode (`?proPreview=free`), keeping Desktop Web (`cakrapala.com`) unobstructed.
 *
 * RELEASE CHECKLIST:
 * Set `NEXT_PUBLIC_ENABLE_TESTER_REDEEM=false` (or flip `TESTER_REDEEM_ENABLED` to `false`)
 * before building your production Google Play `.aab` / App Store release!
 */

import { isCapacitorNative } from "@/lib/mobile/runtime";
import type { ObserverLocation } from "@/lib/astronomy/topocentricSky";

/**
 * 1-flag kill switch for the hidden 7-tap Tester Redeem Code dialog in Settings -> About.
 * Keep enabled for internal APK/tester distribution; set NEXT_PUBLIC_ENABLE_TESTER_REDEEM="false"
 * when compiling the production Play Store / App Store release bundle.
 */
export const TESTER_REDEEM_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_TESTER_REDEEM !== "false";

/** Gratis users can scrub Sky Map & Solar System ±4 hours around live time. */
export const FREE_TIME_WINDOW_HOURS = 4;
export const FREE_TIME_WINDOW_MS = FREE_TIME_WINDOW_HOURS * 60 * 60 * 1000;
export const FREE_TIME_WINDOW_MINUTES = FREE_TIME_WINDOW_HOURS * 60;

export type ProFeatureKey =
  | "time_machine"
  | "upcoming_events"
  | "global_teleport"
  | "satellites_1000"
  | "planetary_moons"
  | "comets_fireballs"
  | "asteroid_detail"
  | "night_vision_red"
  | "eyepiece_fov"
  | "hd_offline_pack";

export type ProPlanId = "monthly" | "quarterly";

export interface ProPlanConfig {
  id: ProPlanId;
  productId: string;
  basePlanId: string;
  titleId: string;
  titleGlobal: string;
  idPriceFallback: string;
  globalPriceFallback: string;
  periodLabelId: string;
  periodLabelGlobal: string;
  badge?: string;
}

export const PRO_PLANS: Record<ProPlanId, ProPlanConfig> = {
  monthly: {
    id: "monthly",
    productId: "bumantara_pro_monthly",
    basePlanId: "monthly-base",
    titleId: "Bumantara Pro · 1 Bulan",
    titleGlobal: "Bumantara Pro · 1 Month",
    idPriceFallback: "Rp 24.900",
    globalPriceFallback: "$2.99",
    periodLabelId: "/ bulan",
    periodLabelGlobal: "/ month",
  },
  quarterly: {
    id: "quarterly",
    productId: "bumantara_pro_quarterly",
    basePlanId: "quarterly-base",
    titleId: "Bumantara Pro · 3 Bulan",
    titleGlobal: "Bumantara Pro · 3 Months",
    idPriceFallback: "Rp 59.000",
    globalPriceFallback: "$7.49",
    periodLabelId: "/ 3 bulan",
    periodLabelGlobal: "/ 3 months",
    badge: "Hemat 21%",
  },
};

export const PRO_FEATURE_META: Record<
  ProFeatureKey,
  { title: string; subtitle: string; category: string }
> = {
  time_machine: {
    title: "Unlimited Time Machine",
    subtitle:
      "Gratis dibatasi ±4 jam dari waktu sekarang. Upgrade ke Pro untuk jelajah langit lintas tahun & abad (1900–2150).",
    category: "Sky Map & Time",
  },
  upcoming_events: {
    title: "Upcoming Events Jangka Panjang",
    subtitle:
      "Buka lompatan langsung ke gerhana, oposisi planet, dan konjungsi langit masa depan maupun historis.",
    category: "Sky Map & Time",
  },
  global_teleport: {
    title: "Global Teleport & Lokasi Favorit",
    subtitle:
      "Gratis menggunakan GPS lokal Anda. Upgrade ke Pro untuk memilih negara/observatorium mana saja & simpan lokasi favorit.",
    category: "Lokasi",
  },
  satellites_1000: {
    title: "Full 1.000+ Satelit Aktif SGP4",
    subtitle:
      "Gratis menampilkan 6 satelit utama (ISS, Hubble, Tiangong, NOAA-20, Terra, Starlink). Upgrade ke Pro untuk seluruh katalog aktif.",
    category: "Satelit & Benda Langit",
  },
  planetary_moons: {
    title: "20 Bulan Planet Tata Surya",
    subtitle:
      "Gratis menampilkan Bulan Bumi & 8 planet. Upgrade ke Pro untuk menelusuri 20 satelit alami Mars, Jupiter, Saturnus, Uranus & Neptunus.",
    category: "Satelit & Benda Langit",
  },
  comets_fireballs: {
    title: "Komet JPL SBDB & CNEOS Fireballs",
    subtitle:
      "Buka layer pelacakan komet aktif NASA/JPL SBDB serta kejadian bolide/fireball atmosfer NASA CNEOS.",
    category: "Satelit & Benda Langit",
  },
  asteroid_detail: {
    title: "Inspektor Detail Asteroid NEO",
    subtitle:
      "Buka inspektor 3D, kalkulator jarak dekat & simulasi fisika dampak asteroid Near-Earth Object NASA NeoWs.",
    category: "Satelit & Benda Langit",
  },
  night_vision_red: {
    title: "Night Vision Red Mode",
    subtitle:
      "Aktifkan filter merah khusus pengamatan teleskop agar adaptasi mata di tempat gelap tidak terganggu silau layar.",
    category: "Pengamat Serius",
  },
  eyepiece_fov: {
    title: "Telescope / Camera FOV Reticle",
    subtitle:
      "Simulasikan bidang pandang lensa okuler teleskop, binokular, dan sensor kamera astrofotografi langsung di Sky Map.",
    category: "Pengamat Serius",
  },
  hd_offline_pack: {
    title: "HD Offline Pack",
    subtitle:
      "Unduh paket peta langit Bima Sakti HD, tekstur permukaan planet & bulan HD, serta 88 ilustrasi rasi bintang untuk penggunaan offline.",
    category: "Pengamat Serius",
  },
};

export const VALID_TESTER_REDEEM_CODES = [
  "BUMANTARA-PRO-TEST",
  "BUMANTARA-PRO",
  "CAKRAPALA-VIP",
  "ASTRO-TESTER",
] as const;

const TESTER_PRO_STORAGE_KEY = "bumantara_tester_pro_v1";
const FAVORITE_LOCATIONS_STORAGE_KEY = "bumantara_favorite_locations_v1";
const PRO_PREVIEW_SESSION_KEY = "bumantara_pro_preview";

/** Returns true when `targetDate` falls within ±4 hours of `referenceDate` (defaults to now). */
export function isDateWithinFreeWindow(
  targetDate: Date,
  referenceDate: Date = new Date(),
): boolean {
  const t = targetDate.getTime();
  const r = referenceDate.getTime();
  if (!Number.isFinite(t) || !Number.isFinite(r)) return true;
  // Add a 60-second grace tolerance so minor clock ticks never reject a boundary check
  return Math.abs(t - r) <= FREE_TIME_WINDOW_MS + 60_000;
}

/** Clamps any Date into [referenceDate - 4h, referenceDate + 4h]. */
export function clampDateToFreeWindow(
  targetDate: Date,
  referenceDate: Date = new Date(),
): Date {
  const minMs = referenceDate.getTime() - FREE_TIME_WINDOW_MS;
  const maxMs = referenceDate.getTime() + FREE_TIME_WINDOW_MS;
  const clamped = Math.max(minMs, Math.min(maxMs, targetDate.getTime()));
  return new Date(clamped);
}

/** Checks whether the device locale or IANA timezone is Indonesian (for fallback regional pricing copy). */
export function isIndonesiaLocale(): boolean {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (
      tz === "Asia/Jakarta" ||
      tz === "Asia/Makassar" ||
      tz === "Asia/Jayapura" ||
      tz === "Asia/Pontianak"
    ) {
      return true;
    }
    if (typeof navigator !== "undefined") {
      const lang = (navigator.language || "").toLowerCase();
      if (lang === "id" || lang.startsWith("id-")) return true;
    }
  } catch {
    // Default to global fallback
  }
  return false;
}

/** Validates an internal tester redeem code; returns false immediately when flag is disabled. */
export function validateTesterRedeemCode(
  rawCode: string,
  enabled: boolean = TESTER_REDEEM_ENABLED,
): boolean {
  if (!enabled) return false;
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) return false;
  return (VALID_TESTER_REDEEM_CODES as readonly string[]).includes(normalized);
}

export function readStoredTesterPro(): boolean {
  if (!TESTER_REDEEM_ENABLED || typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(TESTER_PRO_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeStoredTesterPro(active: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (active && TESTER_REDEEM_ENABLED) {
      window.localStorage.setItem(TESTER_PRO_STORAGE_KEY, "1");
    } else {
      window.localStorage.removeItem(TESTER_PRO_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Enforces Gratis vs Pro only in Capacitor native mobile builds (Android/iOS),
 * or when explicitly testing via `?proPreview=free` in development/browser.
 */
export function detectMobilePaywallEnforced(): boolean {
  if (isCapacitorNative()) return true;
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const preview = params.get("proPreview");
    if (preview === "free") {
      window.sessionStorage.setItem(PRO_PREVIEW_SESSION_KEY, "1");
      return true;
    }
    if (preview === "off") {
      window.sessionStorage.removeItem(PRO_PREVIEW_SESSION_KEY);
      return false;
    }
    return window.sessionStorage.getItem(PRO_PREVIEW_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function locationFingerprint(loc: Pick<ObserverLocation, "latitude" | "longitude">): string {
  return `${loc.latitude.toFixed(3)},${loc.longitude.toFixed(3)}`;
}

export function readFavoriteLocations(): ObserverLocation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FAVORITE_LOCATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ObserverLocation =>
        Boolean(item) &&
        typeof item.name === "string" &&
        typeof item.latitude === "number" &&
        typeof item.longitude === "number",
    );
  } catch {
    return [];
  }
}

export function isFavoriteLocation(loc: Pick<ObserverLocation, "latitude" | "longitude">): boolean {
  const key = locationFingerprint(loc);
  return readFavoriteLocations().some((item) => locationFingerprint(item) === key);
}

export function toggleFavoriteLocation(loc: ObserverLocation): ObserverLocation[] {
  if (typeof window === "undefined") return [];
  const current = readFavoriteLocations();
  const key = locationFingerprint(loc);
  const exists = current.some((item) => locationFingerprint(item) === key);
  const next = exists
    ? current.filter((item) => locationFingerprint(item) !== key)
    : [loc, ...current].slice(0, 12);
  try {
    window.localStorage.setItem(FAVORITE_LOCATIONS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
