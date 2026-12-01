/**
 * Observer Elevation & Atmospheric Horizon Physics (100% Offline, Deterministic).
 *
 * Computes physically exact elevation effects for ground-based astronomical observation:
 * - Geometric horizon dip: θ_geom = arccos(R_earth / (R_earth + h))
 * - Refracted (apparent) horizon dip: USNO / Bowditch standard terrestrial refraction (k = 0.165)
 * - Geometric & optical horizon distance (km)
 * - International Standard Atmosphere (ISA) barometric pressure & relative air column density
 * - Pickering (2002) pressure-scaled astronomical airmass
 */

/** IUGG mean spherical Earth radius in meters */
export const EARTH_MEAN_RADIUS_M = 6_371_000;

/** Standard sea-level atmospheric pressure in hPa (ISA) */
export const ISA_SEA_LEVEL_PRESSURE_HPA = 1013.25;

/** Standard terrestrial refraction coefficient k (Bowditch / USNO: dip ≈ 1.76' × √h_m) */
export const TERRESTRIAL_REFRACTION_K = 0.165;

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;

export interface ObserverElevationTelemetry {
  elevationMeters: number;
  geometricHorizonDipDeg: number;
  apparentHorizonDipDeg: number;
  geometricHorizonDistanceKm: number;
  opticalHorizonDistanceKm: number;
  pressureHpa: number;
  relativeAirDensity: number;
  zenithAirmass: number;
}

/**
 * Clamps observer elevation to physically realistic terrestrial bounds:
 * -430 m (Dead Sea depression) to 9,000 m (Mount Everest summit / high ridge).
 */
export function clampElevationMeters(elevationMeters: number): number {
  if (!Number.isFinite(elevationMeters)) return 0;
  return Math.max(-430, Math.min(9000, elevationMeters));
}

/**
 * Exact geometric horizon dip angle (degrees) in vacuum for observer height h > 0 m:
 *   θ_geom = arccos(R_⊕ / (R_⊕ + h))
 * Returns 0° for sea-level or negative elevations.
 */
export function computeGeometricHorizonDipDeg(elevationMeters: number): number {
  const h = clampElevationMeters(elevationMeters);
  if (h <= 0) return 0;
  const ratio = EARTH_MEAN_RADIUS_M / (EARTH_MEAN_RADIUS_M + h);
  return Math.acos(Math.max(-1, Math.min(1, ratio))) * RAD2DEG;
}

/**
 * Apparent (atmospherically refracted) horizon dip angle in degrees.
 * Uses standard terrestrial refraction factor √(1 - k) with k = 0.165,
 * matching the USNO / Bowditch Nautical Almanac relation dip ≈ 1.76' × √(h_m).
 */
export function computeApparentHorizonDipDeg(elevationMeters: number): number {
  const geomDip = computeGeometricHorizonDipDeg(elevationMeters);
  if (geomDip <= 0) return 0;
  return geomDip * Math.sqrt(1 - TERRESTRIAL_REFRACTION_K);
}

/**
 * Exact straight-line geometric distance to the horizon (km):
 *   d = √(2 R_⊕ h + h²) / 1000
 */
export function computeGeometricHorizonDistanceKm(elevationMeters: number): number {
  const h = clampElevationMeters(elevationMeters);
  if (h <= 0) return 0;
  return Math.sqrt(2 * EARTH_MEAN_RADIUS_M * h + h * h) / 1000;
}

/**
 * Refracted optical distance to the visual horizon (km) under standard terrestrial refraction:
 *   d_opt = √(2 R_⊕ h / (1 - k)) / 1000
 */
export function computeOpticalHorizonDistanceKm(elevationMeters: number): number {
  const h = clampElevationMeters(elevationMeters);
  if (h <= 0) return 0;
  return Math.sqrt((2 * EARTH_MEAN_RADIUS_M * h) / (1 - TERRESTRIAL_REFRACTION_K)) / 1000;
}

/**
 * International Standard Atmosphere (ISA) barometric pressure (hPa) in the troposphere (h ≤ 11 km):
 *   P(h) = P_0 × (1 − 2.25577×10⁻⁵ × h)^5.25588
 */
export function computeBarometricPressureHpa(elevationMeters: number): number {
  const h = clampElevationMeters(elevationMeters);
  const base = Math.max(0.01, 1 - 2.25577e-5 * h);
  return ISA_SEA_LEVEL_PRESSURE_HPA * Math.pow(base, 5.25588);
}

/**
 * Ratio of atmospheric column mass above the observer relative to sea level (1.0 at 0 m).
 * For example, at Mauna Kea (4,205 m), only ~0.59 of sea-level atmosphere lies overhead.
 */
export function computeRelativeAirDensity(elevationMeters: number): number {
  return computeBarometricPressureHpa(elevationMeters) / ISA_SEA_LEVEL_PRESSURE_HPA;
}

/**
 * Pickering (2002) astronomical airmass formula scaled by local barometric pressure P(h)/P_0.
 * Valid down to the apparent horizon; returns null below the observer's apparent horizon.
 */
export function computeAirmass(
  apparentAltitudeDeg: number,
  elevationMeters: number = 0,
): number | null {
  if (!Number.isFinite(apparentAltitudeDeg)) return null;
  const dipDeg = computeApparentHorizonDipDeg(elevationMeters);
  if (apparentAltitudeDeg < -dipDeg - 0.5) return null;

  const h = Math.max(0, Math.min(90, apparentAltitudeDeg));
  const denomArg = (h + 244 / (165 + 47 * Math.pow(h, 1.1))) * DEG2RAD;
  const sinVal = Math.sin(denomArg);
  if (sinVal <= 0) return null;

  const seaLevelAirmass = 1 / sinVal;
  return seaLevelAirmass * computeRelativeAirDensity(elevationMeters);
}

/**
 * Computes a complete elevation & horizon telemetry bundle for an observer height in meters.
 */
export function computeElevationTelemetry(elevationMeters: number): ObserverElevationTelemetry {
  const h = clampElevationMeters(elevationMeters);
  const pressureHpa = computeBarometricPressureHpa(h);
  const relativeAirDensity = pressureHpa / ISA_SEA_LEVEL_PRESSURE_HPA;
  return {
    elevationMeters: Math.round(h),
    geometricHorizonDipDeg: computeGeometricHorizonDipDeg(h),
    apparentHorizonDipDeg: computeApparentHorizonDipDeg(h),
    geometricHorizonDistanceKm: computeGeometricHorizonDistanceKm(h),
    opticalHorizonDistanceKm: computeOpticalHorizonDistanceKm(h),
    pressureHpa,
    relativeAirDensity,
    zenithAirmass: relativeAirDensity,
  };
}
