/**
 * Precision Astronomical Compass Heading & Tape Math (Horizontal Coordinate System).
 *
 * Pure, zero-DOM utilities powering the 60fps live Azimuth/Altitude heading tape
 * on the Sky Map so observers always know the exact compass direction and elevation
 * angle their view (or live gyroscope) is aimed toward.
 */

export const COMPASS_CARDINALS_16 = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW",
] as const;

export type CompassCardinal16 = (typeof COMPASS_CARDINALS_16)[number];

export interface CompassHeadingReadout {
  /** Normalized azimuth in [0, 360) degrees (0 = True North, 90 = East, 180 = South, 270 = West). */
  azDeg: number;
  /** Integer display azimuth in [0, 359] degrees (never displays 360°). */
  azRounded: number;
  /** Altitude / elevation angle in [-90, +90] degrees (0 = horizon, +90 = zenith). */
  altDeg: number;
  /** Integer display altitude in [-90, +90] degrees. */
  altRounded: number;
  /** Exact 16-point compass rose abbreviation (N, NNE, NE, ...). */
  cardinal: CompassCardinal16;
  /** Formatted zero-padded azimuth string, e.g. "SE · 135°". */
  azText: string;
  /** Formatted signed altitude string, e.g. "ALT +26°" or "ALT -4°". */
  altText: string;
  /** True when aimed near the zenith (>= 84°). */
  isNearZenith: boolean;
}

/**
 * Normalizes any real azimuth angle into [0, 360).
 */
export function normalizeAzimuthDeg(azDeg: number): number {
  if (!Number.isFinite(azDeg)) return 0;
  const wrapped = ((azDeg % 360) + 360) % 360;
  return wrapped >= 360 ? 0 : wrapped;
}

/**
 * Returns the exact 16-point compass rose label for a given azimuth angle.
 * Each sector spans 22.5° centered on its cardinal/intercardinal heading.
 */
export function formatCompassCardinal16(azDeg: number): CompassCardinal16 {
  const norm = normalizeAzimuthDeg(azDeg);
  const idx = Math.floor((norm + 11.25) / 22.5) % 16;
  return COMPASS_CARDINALS_16[idx];
}

/**
 * Computes a complete astronomical Azimuth / Altitude readout from raw camera angles.
 */
export function formatCompassHeading(azDeg: number, altDeg: number): CompassHeadingReadout {
  const normAz = normalizeAzimuthDeg(azDeg);
  const azRounded = Math.round(normAz) % 360;
  const clampedAlt = Number.isFinite(altDeg) ? Math.max(-90, Math.min(90, altDeg)) : 0;
  const altRounded = Math.round(clampedAlt);
  const cardinal = formatCompassCardinal16(normAz);
  const azPadded = String(azRounded).padStart(3, "0");
  const altSign = altRounded > 0 ? "+" : altRounded < 0 ? "−" : "";
  const altAbs = Math.abs(altRounded);

  return {
    azDeg: normAz,
    azRounded,
    altDeg: clampedAlt,
    altRounded,
    cardinal,
    azText: `${azPadded}° ${cardinal}`,
    altText: `EL ${altSign}${altAbs}°`,
    isNearZenith: clampedAlt >= 84,
  };
}

export const ELEVATION_LADDER_MAX_DEG = 90;
export const ELEVATION_LADDER_MIN_DEG = -30;
export const ELEVATION_LADDER_TICKS = [90, 75, 60, 45, 30, 15, 0, -15, -30] as const;

/**
 * Maps an astronomical altitude / elevation angle (-90°..+90°) into a normalized
 * top-down percentage [0..100] along the right-edge aerospace pitch ladder
 * (+90° Zenith at 0% top, 0° Horizon at 75%, -30° at 100% bottom).
 */
export function computeElevationMarkerPct(altDeg: number): number {
  if (!Number.isFinite(altDeg)) return 75;
  const clamped = Math.max(ELEVATION_LADDER_MIN_DEG, Math.min(ELEVATION_LADDER_MAX_DEG, altDeg));
  const span = ELEVATION_LADDER_MAX_DEG - ELEVATION_LADDER_MIN_DEG;
  return ((ELEVATION_LADDER_MAX_DEG - clamped) / span) * 100;
}

/**
 * Formats a compact signed elevation degree string, e.g. "+26°", "0°", "−12°".
 */
export function formatElevationShort(altDeg: number): string {
  const clamped = Number.isFinite(altDeg) ? Math.max(-90, Math.min(90, altDeg)) : 0;
  const rounded = Math.round(clamped);
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "";
  return `${sign}${Math.abs(rounded)}°`;
}

export interface CompassTapeTick {
  /** Absolute degree coordinate along the [-180, 540] seamless 720° strip. */
  stripDeg: number;
  /** True azimuth in [0, 355] degrees. */
  azDeg: number;
  /** Tick hierarchy level for crisp visual rhythm. */
  kind: "cardinal" | "intercardinal" | "major" | "minor";
  /** Optional text label (N, NE, E, SE, S, SW, W, NW or degree numbers every 30°). */
  label?: string;
  /** True for True North (0°) so the tape can highlight it subtly. */
  isNorth: boolean;
}

export const COMPASS_TAPE_START_DEG = -180;
export const COMPASS_TAPE_END_DEG = 540;
export const COMPASS_TAPE_STEP_DEG = 5;

const MAJOR_LABELS: Record<number, { label: string; kind: "cardinal" | "intercardinal" }> = {
  0: { label: "N", kind: "cardinal" },
  45: { label: "NE", kind: "intercardinal" },
  90: { label: "E", kind: "cardinal" },
  135: { label: "SE", kind: "intercardinal" },
  180: { label: "S", kind: "cardinal" },
  225: { label: "SW", kind: "intercardinal" },
  270: { label: "W", kind: "cardinal" },
  315: { label: "NW", kind: "intercardinal" },
};

/**
 * Generates the static 720° seamless compass tape tick table once ([-180°..+540°])
 * so the HUD translates smoothly across 359° <-> 0° with zero wrap jump or React re-renders.
 */
export function buildCompassTapeTicks(): CompassTapeTick[] {
  const ticks: CompassTapeTick[] = [];
  for (let stripDeg = COMPASS_TAPE_START_DEG; stripDeg <= COMPASS_TAPE_END_DEG; stripDeg += COMPASS_TAPE_STEP_DEG) {
    const azDeg = normalizeAzimuthDeg(stripDeg);
    const named = MAJOR_LABELS[azDeg];
    if (named) {
      ticks.push({
        stripDeg,
        azDeg,
        kind: named.kind,
        label: named.label,
        isNorth: azDeg === 0,
      });
    } else if (azDeg % 15 === 0) {
      ticks.push({
        stripDeg,
        azDeg,
        kind: "major",
        isNorth: false,
      });
    } else {
      ticks.push({
        stripDeg,
        azDeg,
        kind: "minor",
        isNorth: false,
      });
    }
  }
  return ticks;
}

/**
 * Computes the horizontal CSS pixel translation for the 720° compass tape strip
 * so `azDeg` sits dead-center beneath the fixed top heading pointer.
 */
export function computeCompassTapeTranslateX(
  azDeg: number,
  viewportWidthPx: number,
  pxPerDeg: number,
): number {
  const norm = normalizeAzimuthDeg(azDeg);
  const offsetDegFromStripStart = norm - COMPASS_TAPE_START_DEG;
  return viewportWidthPx / 2 - offsetDegFromStripStart * pxPerDeg;
}
