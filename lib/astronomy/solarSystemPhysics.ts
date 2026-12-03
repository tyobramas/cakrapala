/**
 * solarSystemPhysics — Real First-Principles Celestial Mechanics & VSOP87 Ephemeris.
 *
 * Replaces all hardcoded circular orbits and fake angular speeds with authentic
 * NASA/JPL-grade planetary positions computed via `astronomy-engine` (VSOP87):
 *   - True elliptical 3D heliocentric orbits (eccentricity, perihelion, aphelion, inclination)
 *   - Real-time orbital velocity via the Vis-Viva equation: v = sqrt(mu_sun * (2/r - 1/a))
 *   - Real lunar geocentric ephemeris (true Moon phase & 5.14° inclined orbit)
 *   - Real IAU sidereal axial rotation periods & obliquities
 *   - Single continuous monotonic AU-to-scene mapping (`auToSceneRadius`) applied
 *     consistently to every planet, orbit path, and asteroid belt radius
 */

import * as Astronomy from "astronomy-engine";
import { Vector3 } from "@babylonjs/core";
import type { PlanetId } from "./types";
import {
  perifocalToEqj,
  solveHeliocentricCometEqj,
  type CometOrbitalElements,
} from "./topocentricComets";

export type OrbitingPlanetId = Exclude<PlanetId, "sun">;

/** Standard gravitational parameter of the Sun: GM_sun in km^3 / s^2 (IAU 2015). */
export const MU_SUN_KM3_S2 = 1.32712440018e11;

/** Exact Astronomical Unit in kilometres (IAU 2012). */
export const AU_IN_KM = 149597870.7;

/** Speed of light in vacuum (km/s). */
export const SPEED_OF_LIGHT_KM_S = 299792.458;

/** J2000 Mean Obliquity of the Ecliptic (radians, 23.4392911°). */
const OBLIQUITY_J2000_RAD = (23.4392911 * Math.PI) / 180;
const COS_EPS = Math.cos(OBLIQUITY_J2000_RAD);
const SIN_EPS = Math.sin(OBLIQUITY_J2000_RAD);

export interface RealPlanetConstants {
  body: Astronomy.Body;
  /** True J2000 Semi-Major Axis (AU). */
  semiMajorAxisAU: number;
  /** True orbital eccentricity (dimensionless). */
  eccentricity: number;
  /** True sidereal orbital period (Earth days). */
  siderealPeriodDays: number;
  /** True sidereal axial rotation period (hours; negative = retrograde). */
  siderealRotationHours: number;
  /** True axial obliquity to orbit (degrees). */
  axialTiltDeg: number;
}

export const REAL_PLANET_CONSTANTS: Record<OrbitingPlanetId, RealPlanetConstants> = {
  mercury: {
    body: Astronomy.Body.Mercury,
    semiMajorAxisAU: 0.38709893,
    eccentricity: 0.20563069,
    siderealPeriodDays: 87.9691,
    siderealRotationHours: 1407.6,
    axialTiltDeg: 0.034,
  },
  venus: {
    body: Astronomy.Body.Venus,
    semiMajorAxisAU: 0.72333199,
    eccentricity: 0.00677323,
    siderealPeriodDays: 224.701,
    siderealRotationHours: -5832.5,
    axialTiltDeg: 2.64,
  },
  earth: {
    body: Astronomy.Body.Earth,
    semiMajorAxisAU: 1.00000011,
    eccentricity: 0.01671022,
    siderealPeriodDays: 365.25636,
    siderealRotationHours: 23.9345,
    axialTiltDeg: 23.4393,
  },
  mars: {
    body: Astronomy.Body.Mars,
    semiMajorAxisAU: 1.52366231,
    eccentricity: 0.09341233,
    siderealPeriodDays: 686.98,
    siderealRotationHours: 24.6229,
    axialTiltDeg: 25.19,
  },
  jupiter: {
    body: Astronomy.Body.Jupiter,
    semiMajorAxisAU: 5.20336301,
    eccentricity: 0.04839266,
    siderealPeriodDays: 4332.589,
    siderealRotationHours: 9.925,
    axialTiltDeg: 3.13,
  },
  saturn: {
    body: Astronomy.Body.Saturn,
    semiMajorAxisAU: 9.53707032,
    eccentricity: 0.0541506,
    siderealPeriodDays: 10759.22,
    siderealRotationHours: 10.656,
    axialTiltDeg: 26.73,
  },
  uranus: {
    body: Astronomy.Body.Uranus,
    semiMajorAxisAU: 19.19126393,
    eccentricity: 0.04716771,
    siderealPeriodDays: 30688.5,
    siderealRotationHours: -17.24,
    axialTiltDeg: 97.77,
  },
  neptune: {
    body: Astronomy.Body.Neptune,
    semiMajorAxisAU: 30.06896348,
    eccentricity: 0.00858587,
    siderealPeriodDays: 60182.0,
    siderealRotationHours: 16.11,
    axialTiltDeg: 28.32,
  },
};

export interface LivePlanetTelemetry {
  id: PlanetId;
  /** Instantaneous heliocentric distance in AU (varies between perihelion & aphelion). */
  distanceAU: number;
  /** Instantaneous orbital velocity in km/s via the Vis-Viva equation. */
  velocityKmS: number;
  /** Instantaneous J2000 heliocentric ecliptic longitude (degrees, 0–360). */
  eclipticLonDeg: number;
  /** Instantaneous J2000 heliocentric ecliptic latitude (degrees, -90..+90). */
  eclipticLatDeg: number;
}

/**
 * Physical simulation time presets (in simulated Earth days per real second).
 */
export const SOLAR_TIME_PRESETS = [
  { id: "live", label: "LIVE", daysPerSec: 1 / 86400 },
  { id: "1h", label: "1 H/s", daysPerSec: 1 / 24 },
  { id: "3d", label: "3 D/s", daysPerSec: 3 },
  { id: "15d", label: "15 D/s", daysPerSec: 15 },
  { id: "60d", label: "2 M/s", daysPerSec: 60 },
  { id: "365d", label: "1 Y/s", daysPerSec: 365.256 },
] as const;

export type SolarTimePresetId = (typeof SOLAR_TIME_PRESETS)[number]["id"];

/**
 * Continuous monotonic AU -> 3D scene distance mapping.
 *
 * Keeps the full 0.30 AU (Mercury perihelion) to 30.3 AU (Neptune aphelion) span
 * readable in a single 3D viewport while preserving true orbital eccentricity,
 * off-center solar focus, perihelion/aphelion asymmetry, and 3D inclination.
 */
export function auToSceneRadius(rAU: number): number {
  return 3.4 + 13.4 * Math.pow(Math.max(rAU, 0.05), 0.565);
}

/**
 * Converts J2000 Equatorial Cartesian AU vector (from astronomy-engine) into
 * Babylon.js Ecliptic Cartesian units (XZ = Ecliptic plane, +Y = North Ecliptic Pole,
 * +X = Vernal Equinox λ=0°, +Z = λ=90°).
 */
export function equatorialAuToEclipticScene(
  eqX: number,
  eqY: number,
  eqZ: number,
  out = new Vector3()
): {
  scenePos: Vector3;
  distanceAU: number;
  eclipticLonDeg: number;
  eclipticLatDeg: number;
} {
  // Rotate J2000 equatorial -> J2000 ecliptic
  const eclX = eqX;
  const eclY = eqY * COS_EPS + eqZ * SIN_EPS;
  const eclZ = -eqY * SIN_EPS + eqZ * COS_EPS;

  const rAU = Math.hypot(eclX, eclY, eclZ);
  const safeR = Math.max(rAU, 1e-9);
  const sceneR = auToSceneRadius(rAU);
  const scale = sceneR / safeR;

  // Map Ecliptic (eclX, eclY, eclZ) -> Babylon (X=eclX, Y=eclZ [North], Z=eclY [λ=90°])
  out.set(eclX * scale, eclZ * scale, eclY * scale);

  let lonDeg = (Math.atan2(eclY, eclX) * 180) / Math.PI;
  if (lonDeg < 0) lonDeg += 360;
  const latDeg = (Math.asin(Math.max(-1, Math.min(1, eclZ / safeR))) * 180) / Math.PI;

  return {
    scenePos: out,
    distanceAU: rAU,
    eclipticLonDeg: lonDeg,
    eclipticLatDeg: latDeg,
  };
}

/**
 * Evaluates a planet's real VSOP87 3D heliocentric position and Vis-Viva telemetry at `date`.
 */
export function computePlanetEphemeris(
  planetId: OrbitingPlanetId,
  date: Date,
  outPos = new Vector3()
): LivePlanetTelemetry & { scenePos: Vector3 } {
  const c = REAL_PLANET_CONSTANTS[planetId];
  const vec = Astronomy.HelioVector(c.body, date);
  const { scenePos, distanceAU, eclipticLonDeg, eclipticLatDeg } =
    equatorialAuToEclipticScene(vec.x, vec.y, vec.z, outPos);

  // Vis-Viva equation: v = sqrt(mu_sun * (2/r - 1/a))
  const rKm = distanceAU * AU_IN_KM;
  const aKm = c.semiMajorAxisAU * AU_IN_KM;
  const v2 = MU_SUN_KM3_S2 * (2 / rKm - 1 / aKm);
  const velocityKmS = Math.sqrt(Math.max(0, v2));

  return {
    id: planetId,
    scenePos,
    distanceAU,
    velocityKmS,
    eclipticLonDeg,
    eclipticLatDeg,
  };
}

/**
 * Samples a planet's true 3D elliptical, inclined VSOP87 orbit across one full sidereal period.
 */
export function sampleRealPlanetOrbit(
  planetId: OrbitingPlanetId,
  referenceDate: Date,
  segments = 240
): Vector3[] {
  const c = REAL_PLANET_CONSTANTS[planetId];
  const periodMs = c.siderealPeriodDays * 86400 * 1000;
  const t0 = referenceDate.getTime();
  const points: Vector3[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = new Date(t0 + (i / segments) * periodMs);
    const vec = Astronomy.HelioVector(c.body, t);
    const { scenePos } = equatorialAuToEclipticScene(
      vec.x,
      vec.y,
      vec.z,
      new Vector3()
    );
    points.push(scenePos);
  }
  return points;
}

const greenwich = new Astronomy.Observer(0, 0, 0);

/** Align the sphere's Greenwich meridian with its direction in the J2000 scene. */
export function computeEarthRotationY(date: Date): number {
  const meridian = Astronomy.ObserverVector(date, greenwich, false);
  return Math.PI - Math.atan2(meridian.y, meridian.x);
}

/**
 * Computes the Moon's true geocentric ecliptic unit direction vector at `date`
 * in Babylon Ecliptic coordinates (XZ = Ecliptic, +Y = North Ecliptic Pole).
 */
export function computeMoonEclipticDirection(
  date: Date,
  out = new Vector3()
): Vector3 {
  const geo = Astronomy.GeoVector(Astronomy.Body.Moon, date, false);
  const eclX = geo.x;
  const eclY = geo.y * COS_EPS + geo.z * SIN_EPS;
  const eclZ = -geo.y * SIN_EPS + geo.z * COS_EPS;
  out.set(eclX, eclZ, eclY);
  if (out.lengthSquared() > 1e-12) {
    out.normalize();
  } else {
    out.set(1, 0, 0);
  }
  return out;
}

export interface InterBodyDistanceResult {
  distanceAu: number;
  distanceKm: number;
  lightTimeSec: number;
  lightTimeFormatted: string;
}

/**
 * Returns the exact J2000 equatorial heliocentric Cartesian vector (x, y, z in AU)
 * for any Solar System body (`sun`, planets, `moon`, or a loaded comet `comet:<id>`).
 */
export function getSolarBodyHeliocentricAu(
  bodyId: string,
  date: Date,
  comets: readonly CometOrbitalElements[] = [],
): { x: number; y: number; z: number } | null {
  if (bodyId === "sun") return { x: 0, y: 0, z: 0 };

  if (bodyId === "moon") {
    const earth = Astronomy.HelioVector(Astronomy.Body.Earth, date);
    const geoMoon = Astronomy.GeoVector(Astronomy.Body.Moon, date, false);
    return {
      x: earth.x + geoMoon.x,
      y: earth.y + geoMoon.y,
      z: earth.z + geoMoon.z,
    };
  }

  if (bodyId.startsWith("comet:")) {
    const cid = bodyId.slice(6);
    const comet = comets.find((c) => c.id === cid);
    if (!comet) return null;
    const jdTT = Astronomy.MakeTime(date).tt + 2451545.0;
    const solved = solveHeliocentricCometEqj(comet, jdTT);
    return { x: solved.x, y: solved.y, z: solved.z };
  }

  const planetConst = REAL_PLANET_CONSTANTS[bodyId as OrbitingPlanetId];
  if (!planetConst) return null;
  const v = Astronomy.HelioVector(planetConst.body, date);
  return { x: v.x, y: v.y, z: v.z };
}

export function formatLightTimeDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0s";
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins < 60) return `${mins}m ${String(secs).padStart(2, "0")}s`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return `${hrs}h ${String(remMin).padStart(2, "0")}m`;
}

/**
 * Computes exact true 3D physical distance (AU, km) and one-way radio light time
 * from un-compressed J2000 heliocentric coordinates between any two Solar System bodies.
 */
export function computeInterBodyDistance(
  idA: string,
  idB: string,
  date: Date,
  comets: readonly CometOrbitalElements[] = [],
): InterBodyDistanceResult | null {
  const a = getSolarBodyHeliocentricAu(idA, date, comets);
  const b = getSolarBodyHeliocentricAu(idB, date, comets);
  if (!a || !b) return null;

  const distanceAu = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  const distanceKm = distanceAu * AU_IN_KM;
  const lightTimeSec = distanceKm / SPEED_OF_LIGHT_KM_S;

  return {
    distanceAu,
    distanceKm,
    lightTimeSec,
    lightTimeFormatted: formatLightTimeDuration(lightTimeSec),
  };
}

/**
 * Samples a real comet's 3D inclined orbital trajectory in Babylon scene coordinates:
 * - Closed ellipses inside `maxAu` (`e < 1` & `Q <= maxAu`, e.g. Encke, 67P, 1P/Halley):
 *   sampled uniformly in Eccentric Anomaly `E` across `[-π, +π]` for zero aphelion polygon kinks.
 * - Long-period, parabolic, or hyperbolic orbits (`e >= 1` or `Q > maxAu`):
 *   sampled uniformly in `s = tan(ν/2)` within exact `r <= maxAu` clipping bounds.
 */
export function sampleCometOrbitScenePoints(
  comet: CometOrbitalElements,
  _referenceDate: Date,
  maxAu: number = 38,
  steps: number = 180,
): Vector3[] {
  if (!(comet.q > 0) || comet.q > maxAu || steps < 4) return [];

  const points: Vector3[] = [];
  const e = comet.e;

  if (e >= 0 && e < 0.9999) {
    const a = comet.q / (1 - e);
    const aphelionAu = a * (1 + e);
    if (aphelionAu <= maxAu) {
      const b = a * Math.sqrt(Math.max(0, 1 - e * e));
      for (let i = 0; i <= steps; i++) {
        const eccAnomaly = -Math.PI + (2 * Math.PI * i) / steps;
        const xp = a * (Math.cos(eccAnomaly) - e);
        const yp = b * Math.sin(eccAnomaly);
        const eq = perifocalToEqj(comet, xp, yp);
        points.push(equatorialAuToEclipticScene(eq.x, eq.y, eq.z).scenePos);
      }
      return points;
    }
  }

  // Open or clipped conic branch inside `r <= maxAu`
  const p = comet.q * (1 + e);
  const cosMax = e === 0 ? -1 : Math.max(-0.9998, Math.min(1, (p / maxAu - 1) / e));
  const nuMax = Math.acos(cosMax);
  const sMax = Math.tan(Math.min(nuMax, Math.PI * 0.992) * 0.5);

  for (let i = 0; i <= steps; i++) {
    const s = sMax * ((2 * i) / steps - 1);
    const s2 = s * s;
    const cosNu = (1 - s2) / (1 + s2);
    const sinNu = (2 * s) / (1 + s2);
    const denom = Math.max(1e-6, 1 + e * cosNu);
    const radius = Math.min(maxAu, p / denom);
    const eq = perifocalToEqj(comet, radius * cosNu, radius * sinNu);
    points.push(equatorialAuToEclipticScene(eq.x, eq.y, eq.z).scenePos);
  }
  return points;
}
