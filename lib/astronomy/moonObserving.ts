/**
 * Offline Lunar Ephemeris & Moonless Dark Window Calculator.
 *
 * Powered 100% offline by `astronomy-engine` (ELP/VSOP87) — zero API calls,
 * zero hardcoded dates, and accurate across all latitudes including polar zones.
 *
 * Computes:
 * - Current Moon phase angle, canonical phase name, illumination %, magnitude
 * - Exact lunar age in days since the true preceding astronomical New Moon
 * - Topocentric Moon altitude/azimuth, Earth–Moon distance (km), angular diameter (arcmin)
 * - Observer-elevation-aware Moonrise, Upper Transit, and Moonset
 * - Next 4 lunar syzygies (New Moon, First Quarter, Full Moon, Last Quarter)
 * - Active/upcoming Astronomical Night (Sun ≤ -18°) and exact Moonless Dark Windows
 */

import * as Astronomy from "astronomy-engine";
import type { ObserverLocation } from "./topocentricSky";
import {
  clampElevationMeters,
  computeApparentHorizonDipDeg,
} from "./observerElevation";

/** Exact IAU 2012 definition of 1 Astronomical Unit in kilometers */
const AU_KM = 149_597_870.7;

/** Mean lunar radius in kilometers (IAU) */
const MOON_MEAN_RADIUS_KM = 1_737.4;

const RAD2DEG = 180 / Math.PI;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

export type MoonPhaseName =
  | "New Moon"
  | "Waxing Crescent"
  | "First Quarter"
  | "Waxing Gibbous"
  | "Full Moon"
  | "Waning Gibbous"
  | "Last Quarter"
  | "Waning Crescent";

export type ObservingNightStatus =
  | "normal"
  | "continuous_night"
  | "no_astronomical_night";

export type DarknessRating =
  | "Optimal Dark"
  | "Partial Dark Window"
  | "Moonlit Night"
  | "No Astro Night";

export interface TimeInterval {
  start: Date;
  end: Date;
  durationHours: number;
}

export interface MoonObservingReport {
  /** Topocentric lunar phase angle [0, 360): 0=New, 90=Q1, 180=Full, 270=Q3 */
  phaseDeg: number;
  phaseName: MoonPhaseName;
  isWaxing: boolean;
  /** Illuminated disk percentage [0, 100] */
  illuminationPct: number;
  /** Apparent visual magnitude */
  magnitude: number;
  /** Exact days elapsed since the true preceding astronomical New Moon */
  lunarAgeDays: number;
  /** Topocentric Moon altitude (deg, refracted) */
  altitudeDeg: number;
  /** Topocentric Moon azimuth (deg, 0=N, 90=E) */
  azimuthDeg: number;
  /** True when Moon is above the observer's apparent (elevation-dipped) horizon */
  isAboveHorizon: boolean;
  /** Topocentric Earth–Moon center distance in km */
  distanceKm: number;
  /** Apparent lunar angular diameter in arcminutes (~29.4' apogee to ~33.5' perigee) */
  angularDiameterArcmin: number;

  /** Observer-local rise / culmination / set around the reference instant */
  moonrise: Date | null;
  moonTransit: Date | null;
  moonset: Date | null;

  /** Upcoming exact lunar quarter instants (UTC Dates) */
  nextNewMoon: Date | null;
  nextFirstQuarter: Date | null;
  nextFullMoon: Date | null;
  nextLastQuarter: Date | null;

  /** Active or upcoming observing night summary */
  nightStatus: ObservingNightStatus;
  sunset: Date | null;
  sunrise: Date | null;
  astronomicalNight: TimeInterval | null;
  /** Exact intervals inside astronomical night when the Moon is below the observer's horizon */
  moonlessWindows: TimeInterval[];
  totalMoonlessHours: number;
  darknessRating: DarknessRating;
}

/**
 * Classifies a lunar phase angle [0, 360) into canonical astronomical phase names.
 * Primary syzygies (New, Q1, Full, Q3) span ±7.5° (~±15 hours around exact instant),
 * matching standard astronomical almanac convention.
 */
export function getMoonPhaseName(phaseDeg: number): MoonPhaseName {
  const p = ((phaseDeg % 360) + 360) % 360;
  if (p < 7.5 || p >= 352.5) return "New Moon";
  if (p < 82.5) return "Waxing Crescent";
  if (p < 97.5) return "First Quarter";
  if (p < 172.5) return "Waxing Gibbous";
  if (p < 187.5) return "Full Moon";
  if (p < 262.5) return "Waning Gibbous";
  if (p < 277.5) return "Last Quarter";
  return "Waning Crescent";
}

/**
 * Computes exact lunar age (days elapsed since the true preceding astronomical New Moon).
 * Avoids the ±0.5 day elliptical-orbit error of linear phase-angle approximations.
 */
export function computeExactLunarAgeDays(date: Date): number {
  // Search forward from 31 days prior; there are 1 or 2 New Moons in a 31-day span.
  let cursor = new Date(date.getTime() - 31 * MS_PER_DAY);
  let lastNewMoonMs: number | null = null;

  for (let i = 0; i < 3; i++) {
    const found = Astronomy.SearchMoonPhase(0, cursor, 35);
    if (!found) break;
    const tMs = found.date.getTime();
    if (tMs <= date.getTime()) {
      lastNewMoonMs = tMs;
      // Step 20 days forward to see if another New Moon occurred before `date`
      cursor = new Date(tMs + 20 * MS_PER_DAY);
    } else {
      break;
    }
  }

  if (lastNewMoonMs !== null) {
    return Math.max(0, (date.getTime() - lastNewMoonMs) / MS_PER_DAY);
  }
  // Safe fallback if search window boundary was hit
  const phase = Astronomy.MoonPhase(Astronomy.MakeTime(date));
  return (phase / 360) * 29.530588853;
}

/**
 * Evaluates Sun geometric altitude (unrefracted, per IAU twilight convention) at `date`.
 */
function getSunGeometricAltDeg(date: Date, obs: Astronomy.Observer): number {
  const time = Astronomy.MakeTime(date);
  const eq = Astronomy.Equator(Astronomy.Body.Sun, time, obs, true, true);
  const hor = Astronomy.Horizon(time, obs, eq.ra, eq.dec);
  return hor.altitude;
}

/**
 * Evaluates Moon refracted altitude at `date` relative to the observer's apparent horizon
 * (accounting for observer elevation dip).
 */
function getMoonHeightAboveApparentHorizonDeg(
  date: Date,
  obs: Astronomy.Observer,
  apparentDipDeg: number,
): number {
  const time = Astronomy.MakeTime(date);
  const eq = Astronomy.Equator(Astronomy.Body.Moon, time, obs, true, true);
  const hor = Astronomy.Horizon(time, obs, eq.ra, eq.dec, "normal");
  return hor.altitude + apparentDipDeg;
}

/**
 * Resolves the active (if currently astronomical night) or next upcoming
 * astronomical night interval `[astroDusk, astroDawn]` where Sun geometric altitude <= -18°.
 */
function resolveAstronomicalNight(
  date: Date,
  obs: Astronomy.Observer,
  metersAboveGround: number,
): {
  nightStatus: ObservingNightStatus;
  sunset: Date | null;
  sunrise: Date | null;
  astronomicalNight: TimeInterval | null;
} {
  const sunAltNow = getSunGeometricAltDeg(date, obs);
  const isCurrentlyAstroNight = sunAltNow <= -18;

  let astroStart: Date | null = null;
  let astroEnd: Date | null = null;
  let sunset: Date | null = null;
  let sunrise: Date | null = null;

  if (isCurrentlyAstroNight) {
    // Active astronomical night: search backward for dusk (-18° descending) and forward for dawn (-18° ascending)
    const prevDusk = Astronomy.SearchAltitude(Astronomy.Body.Sun, obs, -1, date, -1.2, -18);
    const nextDawn = Astronomy.SearchAltitude(Astronomy.Body.Sun, obs, +1, date, 1.2, -18);

    if (!prevDusk && !nextDawn) {
      // Polar winter: continuous astronomical darkness over the 24h cycle
      const end24 = new Date(date.getTime() + 24 * MS_PER_HOUR);
      return {
        nightStatus: "continuous_night",
        sunset: null,
        sunrise: null,
        astronomicalNight: { start: date, end: end24, durationHours: 24 },
      };
    }

    astroStart = prevDusk ? prevDusk.date : date;
    astroEnd = nextDawn ? nextDawn.date : new Date(date.getTime() + 12 * MS_PER_HOUR);
    sunset = Astronomy.SearchRiseSet(Astronomy.Body.Sun, obs, -1, date, -1.2, metersAboveGround)?.date ?? null;
    sunrise = Astronomy.SearchRiseSet(Astronomy.Body.Sun, obs, +1, date, 1.2, metersAboveGround)?.date ?? null;
  } else {
    // Daytime or twilight: find the upcoming astronomical dusk (-18° descending) within 24h
    const nextDusk = Astronomy.SearchAltitude(Astronomy.Body.Sun, obs, -1, date, 1.2, -18);
    sunset = Astronomy.SearchRiseSet(Astronomy.Body.Sun, obs, -1, date, 1.2, metersAboveGround)?.date ?? null;

    if (!nextDusk) {
      // High-latitude summer: Sun never descends to -18° (no astronomical night)
      sunrise = Astronomy.SearchRiseSet(Astronomy.Body.Sun, obs, +1, date, 1.2, metersAboveGround)?.date ?? null;
      return {
        nightStatus: "no_astronomical_night",
        sunset,
        sunrise,
        astronomicalNight: null,
      };
    }

    astroStart = nextDusk.date;
    const nextDawn = Astronomy.SearchAltitude(Astronomy.Body.Sun, obs, +1, astroStart, 1.2, -18);
    if (!nextDawn) {
      const end24 = new Date(astroStart.getTime() + 24 * MS_PER_HOUR);
      return {
        nightStatus: "continuous_night",
        sunset,
        sunrise: null,
        astronomicalNight: { start: astroStart, end: end24, durationHours: 24 },
      };
    }
    astroEnd = nextDawn.date;
    sunrise = Astronomy.SearchRiseSet(Astronomy.Body.Sun, obs, +1, astroStart, 1.2, metersAboveGround)?.date ?? null;
  }

  if (!astroStart || !astroEnd || astroEnd.getTime() <= astroStart.getTime()) {
    return {
      nightStatus: "no_astronomical_night",
      sunset,
      sunrise,
      astronomicalNight: null,
    };
  }

  return {
    nightStatus: "normal",
    sunset,
    sunrise,
    astronomicalNight: {
      start: astroStart,
      end: astroEnd,
      durationHours: (astroEnd.getTime() - astroStart.getTime()) / MS_PER_HOUR,
    },
  };
}

/**
 * Intersects an astronomical night interval `[start, end]` with the intervals where the
 * Moon is below the observer's apparent horizon (using exact `SearchRiseSet` events).
 */
function computeMoonlessSubIntervals(
  night: TimeInterval,
  obs: Astronomy.Observer,
  metersAboveGround: number,
  apparentDipDeg: number,
): TimeInterval[] {
  const startMs = night.start.getTime();
  const endMs = night.end.getTime();
  const limitDays = (endMs - startMs) / MS_PER_DAY + 0.05;

  // Collect all Moon rise/set transition timestamps strictly inside (start, end)
  const events: Array<{ ms: number; type: "rise" | "set" }> = [];

  let cursor = night.start;
  for (let i = 0; i < 4; i++) {
    const r = Astronomy.SearchRiseSet(Astronomy.Body.Moon, obs, +1, cursor, limitDays, metersAboveGround);
    if (!r || r.date.getTime() >= endMs) break;
    if (r.date.getTime() > startMs) {
      events.push({ ms: r.date.getTime(), type: "rise" });
    }
    cursor = new Date(r.date.getTime() + 60_000);
  }

  cursor = night.start;
  for (let i = 0; i < 4; i++) {
    const s = Astronomy.SearchRiseSet(Astronomy.Body.Moon, obs, -1, cursor, limitDays, metersAboveGround);
    if (!s || s.date.getTime() >= endMs) break;
    if (s.date.getTime() > startMs) {
      events.push({ ms: s.date.getTime(), type: "set" });
    }
    cursor = new Date(s.date.getTime() + 60_000);
  }

  events.sort((a, b) => a.ms - b.ms);

  // Build ordered segments between [startMs, ...events, endMs] and classify each by its exact midpoint
  const boundaries = [startMs, ...events.map((e) => e.ms), endMs];
  const moonless: TimeInterval[] = [];

  for (let i = 0; i < boundaries.length - 1; i++) {
    const segStart = boundaries[i];
    const segEnd = boundaries[i + 1];
    if (segEnd - segStart < 60_000) continue; // ignore sub-minute boundary noise

    const midDate = new Date((segStart + segEnd) * 0.5);
    // Moon upper limb is ~0.26° above center; Moon is completely down when center < -0.26° - dip
    const moonAboveApparent = getMoonHeightAboveApparentHorizonDeg(midDate, obs, apparentDipDeg);
    if (moonAboveApparent <= -0.25) {
      moonless.push({
        start: new Date(segStart),
        end: new Date(segEnd),
        durationHours: (segEnd - segStart) / MS_PER_HOUR,
      });
    }
  }

  return moonless;
}

/**
 * Computes a complete offline lunar ephemeris & Moonless Dark Window observing report.
 */
export function computeMoonObservingReport(
  date: Date,
  location: ObserverLocation,
): MoonObservingReport {
  const elev = clampElevationMeters(location.elevationMeters ?? 0);
  const metersAboveGround = Math.max(0, elev);
  const apparentDipDeg = computeApparentHorizonDipDeg(elev);

  const time = Astronomy.MakeTime(date);
  const obs = new Astronomy.Observer(location.latitude, location.longitude, elev);

  // 1. Current lunar phase, illumination, distance, angular diameter, and topocentric position
  const phaseDeg = Astronomy.MoonPhase(time);
  const phaseName = getMoonPhaseName(phaseDeg);
  const illum = Astronomy.Illumination(Astronomy.Body.Moon, time);
  const eq = Astronomy.Equator(Astronomy.Body.Moon, time, obs, true, true);
  const hor = Astronomy.Horizon(time, obs, eq.ra, eq.dec, "normal");

  const distanceKm = eq.dist * AU_KM;
  const angularDiameterArcmin =
    2 * Math.asin(Math.min(1, MOON_MEAN_RADIUS_KM / distanceKm)) * RAD2DEG * 60;
  const lunarAgeDays = computeExactLunarAgeDays(date);

  // 2. Elevation-aware Moonrise / Transit / Moonset
  const moonrise =
    Astronomy.SearchRiseSet(Astronomy.Body.Moon, obs, +1, time, 1.1, metersAboveGround)?.date ?? null;
  const moonset =
    Astronomy.SearchRiseSet(Astronomy.Body.Moon, obs, -1, time, 1.1, metersAboveGround)?.date ?? null;
  const moonTransit =
    Astronomy.SearchHourAngle(Astronomy.Body.Moon, obs, 0, time, +1)?.time.date ?? null;

  // 3. Next 4 lunar syzygies
  const nextNewMoon = Astronomy.SearchMoonPhase(0, time, 40)?.date ?? null;
  const nextFirstQuarter = Astronomy.SearchMoonPhase(90, time, 40)?.date ?? null;
  const nextFullMoon = Astronomy.SearchMoonPhase(180, time, 40)?.date ?? null;
  const nextLastQuarter = Astronomy.SearchMoonPhase(270, time, 40)?.date ?? null;

  // 4. Astronomical Night & Moonless Dark Windows
  const { nightStatus, sunset, sunrise, astronomicalNight } = resolveAstronomicalNight(
    date,
    obs,
    metersAboveGround,
  );

  const moonlessWindows = astronomicalNight
    ? computeMoonlessSubIntervals(astronomicalNight, obs, metersAboveGround, apparentDipDeg)
    : [];
  const totalMoonlessHours = moonlessWindows.reduce((acc, w) => acc + w.durationHours, 0);

  const illuminationPct = illum.phase_fraction * 100;

  let darknessRating: DarknessRating;
  if (nightStatus === "no_astronomical_night" || !astronomicalNight) {
    darknessRating = "No Astro Night";
  } else if (
    illuminationPct < 8 ||
    totalMoonlessHours >= Math.min(4, astronomicalNight.durationHours * 0.75)
  ) {
    darknessRating = "Optimal Dark";
  } else if (totalMoonlessHours >= 1) {
    darknessRating = "Partial Dark Window";
  } else {
    darknessRating = "Moonlit Night";
  }

  return {
    phaseDeg,
    phaseName,
    isWaxing: phaseDeg < 180,
    illuminationPct,
    magnitude: illum.mag,
    lunarAgeDays,
    altitudeDeg: hor.altitude,
    azimuthDeg: hor.azimuth,
    isAboveHorizon: hor.altitude >= -apparentDipDeg,
    distanceKm,
    angularDiameterArcmin,
    moonrise,
    moonTransit,
    moonset,
    nextNewMoon,
    nextFirstQuarter,
    nextFullMoon,
    nextLastQuarter,
    nightStatus,
    sunset,
    sunrise,
    astronomicalNight,
    moonlessWindows,
    totalMoonlessHours,
    darknessRating,
  };
}
