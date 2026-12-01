/**
 * Real-Time Multi-Category Upcoming Astronomical Events Solver
 *
 * Strictly zero hardcoded dates — solves forward in real time from ANY selected
 * epoch across 1900–2150 using JPL/VSOP87 ephemerides (`astronomy-engine`) and
 * official IAU MDC / IMO 2026 solar longitude ephemeris (`topocentricMeteors`).
 *
 * Categories computed dynamically:
 * - Eclipses: Next Global Solar & Lunar Eclipses (including totality/peak path)
 * - Meteor Showers: Upcoming IMO/IAU shower maxima (`zhrMax >= 10` or variable outburst)
 * - Planetary Conjunctions: Close apparent geocentric approaches (<= 4.5°) among naked-eye planets
 * - Planetary Milestones: Outer planet Oppositions (Mars, Jupiter, Saturn) & Venus/Mercury Greatest Elongation
 * - Lunar Phases: Upcoming Full Moon & New Moon syzygies
 */

import * as Astronomy from "astronomy-engine";
import { computeNextEclipses, type ComputedEclipseEvent } from "./skyEvents";
import {
  OFFICIAL_IMO_METEOR_SHOWERS,
  solveSolarLongitudeDate,
} from "./topocentricMeteors";

const RAD2DEG = 180 / Math.PI;
const DAY_MS = 86_400_000;

export type AstronomicalEventCategory =
  | "eclipse"
  | "meteor"
  | "conjunction"
  | "planet"
  | "lunar";

export interface AstronomicalSkyEvent {
  id: string;
  category: AstronomicalEventCategory;
  title: string;
  subtitle: string;
  peakDate: Date;
  badgeText: string;
  /** Populated for solar/lunar eclipses (supports Earth peak-path coordinate jump). */
  eclipse?: ComputedEclipseEvent;
  /** Target ID compatible with SkyDomeView selection (e.g. "jupiter", "mars", "gem"). */
  focusTargetId?: string;
  /** J2000 apparent sky coordinates for centering conjunction midpoints or radiants. */
  focusRaDec?: { raDeg: number; decDeg: number };
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

const PLANET_METADATA: Array<{
  body: Astronomy.Body;
  id: string;
  name: string;
}> = [
  { body: Astronomy.Body.Mercury, id: "mercury", name: "Mercury" },
  { body: Astronomy.Body.Venus, id: "venus", name: "Venus" },
  { body: Astronomy.Body.Mars, id: "mars", name: "Mars" },
  { body: Astronomy.Body.Jupiter, id: "jupiter", name: "Jupiter" },
  { body: Astronomy.Body.Saturn, id: "saturn", name: "Saturn" },
];

function clampYearDate(d: Date): Date {
  const minMs = Date.UTC(1900, 0, 2);
  const maxMs = Date.UTC(2149, 11, 30);
  if (d.getTime() < minMs) return new Date(minMs);
  if (d.getTime() > maxMs) return new Date(maxMs);
  return d;
}

function normalizeUnit(v: Vec3): Vec3 {
  const mag = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / mag, y: v.y / mag, z: v.z / mag };
}

function vecToRaDecDeg(v: Vec3): { raDeg: number; decDeg: number } {
  const mag = Math.hypot(v.x, v.y, v.z) || 1;
  const raRad = Math.atan2(v.y, v.x);
  const decRad = Math.asin(Math.max(-1, Math.min(1, v.z / mag)));
  return {
    raDeg: ((raRad * RAD2DEG) % 360 + 360) % 360,
    decDeg: decRad * RAD2DEG,
  };
}

function angleDegBetween(u: Vec3, v: Vec3): number {
  const dot = Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y + u.z * v.z));
  return Math.acos(dot) * RAD2DEG;
}

function computeMultipleEclipses(fromDate: Date, cycles = 2): AstronomicalSkyEvent[] {
  const events: AstronomicalSkyEvent[] = [];
  let solarCursor = new Date(fromDate.getTime());
  let lunarCursor = new Date(fromDate.getTime());

  // Collect sequential solar eclipses
  for (let i = 0; i < cycles; i++) {
    const batch = computeNextEclipses(solarCursor);
    const solar = batch.find((b) => b.type === "solar");
    if (!solar) break;
    events.push({
      id: `eclipse-solar-${solar.peakDate.getTime()}`,
      category: "eclipse",
      title: solar.kindLabel,
      subtitle: solar.peakCoords
        ? `Path ${Math.abs(solar.peakCoords.latitude).toFixed(1)}°${solar.peakCoords.latitude >= 0 ? "N" : "S"}, ${Math.abs(solar.peakCoords.longitude).toFixed(1)}°${solar.peakCoords.longitude >= 0 ? "E" : "W"}`
        : "Global Solar Alignment",
      peakDate: solar.peakDate,
      badgeText: solar.kindLabel.includes("Total")
        ? "TOTAL SOLAR"
        : solar.kindLabel.includes("Annular")
          ? "ANNULAR"
          : "SOLAR",
      eclipse: solar,
      focusTargetId: "sun",
    });
    solarCursor = new Date(solar.peakDate.getTime() + 10 * DAY_MS);
  }

  // Collect sequential lunar eclipses
  for (let i = 0; i < cycles; i++) {
    const batch = computeNextEclipses(lunarCursor);
    const lunar = batch.find((b) => b.type === "lunar");
    if (!lunar) break;
    events.push({
      id: `eclipse-lunar-${lunar.peakDate.getTime()}`,
      category: "eclipse",
      title: lunar.kindLabel,
      subtitle: "Visible from night hemisphere",
      peakDate: lunar.peakDate,
      badgeText: lunar.kindLabel.includes("Total")
        ? "BLOOD MOON"
        : lunar.kindLabel.includes("Partial")
          ? "PARTIAL LUNAR"
          : "PENUMBRAL",
      eclipse: lunar,
      focusTargetId: "moon",
    });
    lunarCursor = new Date(lunar.peakDate.getTime() + 10 * DAY_MS);
  }

  return events;
}

function computeUpcomingMeteorPeaks(fromDate: Date): AstronomicalSkyEvent[] {
  const fromMs = fromDate.getTime();
  const notableShowers = OFFICIAL_IMO_METEOR_SHOWERS.filter(
    (s) => s.zhrMax >= 10 || s.isVariable,
  );
  const events: AstronomicalSkyEvent[] = [];

  for (const s of notableShowers) {
    // solveSolarLongitudeDate finds closest crossing within +/-183d of referenceDate.
    // Stepping reference centers at +170d, +365d, +545d guarantees strictly next >= fromDate.
    let peakDate: Date | null = null;
    for (const offsetDays of [170, 365, 545]) {
      const candidate = solveSolarLongitudeDate(
        s.peakSolarLonDeg,
        new Date(fromMs + offsetDays * DAY_MS),
      );
      if (candidate.getTime() >= fromMs) {
        peakDate = candidate;
        break;
      }
    }
    if (!peakDate) continue;

    events.push({
      id: `meteor-${s.code}-${peakDate.getTime()}`,
      category: "meteor",
      title: `${s.name} Peak`,
      subtitle: `${s.isVariable ? "Variable burst" : `ZHR ~${s.zhrMax}/hr`} · ${s.velocityKmS} km/s · ${s.parentBody}`,
      peakDate,
      badgeText: s.isVariable ? "VAR ZHR" : `ZHR ${s.zhrMax}`,
      focusTargetId: `meteor-${s.code.toLowerCase()}`,
      focusRaDec: { raDeg: s.peakRaDeg, decDeg: s.peakDecDeg },
    });
  }

  return events;
}

function computePlanetaryConjunctions(
  fromDate: Date,
  horizonDays = 365,
): AstronomicalSkyEvent[] {
  const startMs = fromDate.getTime();
  const stepDays = 3;
  const totalSteps = Math.floor(horizonDays / stepDays);

  // Precompute geocentric unit vectors for each naked-eye planet on the 3-day grid
  const vectorsByBody = PLANET_METADATA.map((pm) => {
    const arr: Vec3[] = new Array(totalSteps + 1);
    for (let s = 0; s <= totalSteps; s++) {
      const t = new Date(startMs + s * stepDays * DAY_MS);
      const gv = Astronomy.GeoVector(pm.body, t, true);
      arr[s] = normalizeUnit(gv);
    }
    return arr;
  });

  const events: AstronomicalSkyEvent[] = [];

  for (let i = 0; i < PLANET_METADATA.length; i++) {
    for (let j = i + 1; j < PLANET_METADATA.length; j++) {
      const vecsA = vectorsByBody[i];
      const vecsB = vectorsByBody[j];
      const bodyA = PLANET_METADATA[i];
      const bodyB = PLANET_METADATA[j];

      const seps = new Array<number>(totalSteps + 1);
      for (let s = 0; s <= totalSteps; s++) {
        seps[s] = angleDegBetween(vecsA[s], vecsB[s]);
      }

      const sepAt = (ms: number): number => {
        const dt = new Date(ms);
        const uA = normalizeUnit(Astronomy.GeoVector(bodyA.body, dt, true));
        const uB = normalizeUnit(Astronomy.GeoVector(bodyB.body, dt, true));
        return angleDegBetween(uA, uB);
      };

      for (let s = 1; s < totalSteps; s++) {
        // Local minimum on 3-day grid within 6.5° triggers sub-hour golden-section refinement
        if (seps[s] <= seps[s - 1] && seps[s] <= seps[s + 1] && seps[s] <= 6.5) {
          let lo = Math.max(startMs, startMs + (s - 1) * stepDays * DAY_MS);
          let hi = startMs + (s + 1) * stepDays * DAY_MS;
          const phi = (Math.sqrt(5) - 1) / 2;

          let x1 = hi - phi * (hi - lo);
          let x2 = lo + phi * (hi - lo);
          let f1 = sepAt(x1);
          let f2 = sepAt(x2);

          for (let iter = 0; iter < 20; iter++) {
            if (f1 < f2) {
              hi = x2;
              x2 = x1;
              f2 = f1;
              x1 = hi - phi * (hi - lo);
              f1 = sepAt(x1);
            } else {
              lo = x1;
              x1 = x2;
              f1 = f2;
              x2 = lo + phi * (hi - lo);
              f2 = sepAt(x2);
            }
          }

          const bestMs = (lo + hi) * 0.5;
          if (bestMs < startMs) continue;
          const bestDate = new Date(bestMs);
          const uA = normalizeUnit(Astronomy.GeoVector(bodyA.body, bestDate, true));
          const uB = normalizeUnit(Astronomy.GeoVector(bodyB.body, bestDate, true));
          const minSep = angleDegBetween(uA, uB);

          if (minSep <= 4.5) {
            const uSun = normalizeUnit(Astronomy.GeoVector(Astronomy.Body.Sun, bestDate, true));
            const midVec = normalizeUnit({
              x: uA.x + uB.x,
              y: uA.y + uB.y,
              z: uA.z + uB.z,
            });
            const sunElong = angleDegBetween(midVec, uSun);
            const focusRaDec = vecToRaDecDeg(midVec);

            events.push({
              id: `conj-${bodyA.id}-${bodyB.id}-${Math.round(bestMs / 3_600_000)}`,
              category: "conjunction",
              title: `${bodyA.name} – ${bodyB.name} Conjunction`,
              subtitle:
                sunElong < 15
                  ? `${minSep.toFixed(2)}° apart · Close to Sun (${sunElong.toFixed(0)}° elong)`
                  : `${minSep.toFixed(2)}° apparent separation · ${sunElong.toFixed(0)}° from Sun`,
              peakDate: bestDate,
              badgeText: `${minSep.toFixed(1)}°`,
              focusTargetId: bodyB.id,
              focusRaDec,
            });
          }
        }
      }
    }
  }

  return events;
}

function computePlanetaryMilestones(fromDate: Date): AstronomicalSkyEvent[] {
  const events: AstronomicalSkyEvent[] = [];

  // Outer planet Oppositions (Sun-Earth-Planet 180° alignment => brightest all-night view)
  const outerBodies: Array<{ body: Astronomy.Body; id: string; name: string }> = [
    { body: Astronomy.Body.Mars, id: "mars", name: "Mars" },
    { body: Astronomy.Body.Jupiter, id: "jupiter", name: "Jupiter" },
    { body: Astronomy.Body.Saturn, id: "saturn", name: "Saturn" },
  ];

  for (const ob of outerBodies) {
    try {
      const opp = Astronomy.SearchRelativeLongitude(ob.body, 0, fromDate);
      if (opp && opp.date.getTime() >= fromDate.getTime()) {
        const gv = Astronomy.GeoVector(ob.body, opp.date, true);
        const distAu = Math.hypot(gv.x, gv.y, gv.z);
        events.push({
          id: `opp-${ob.id}-${opp.date.getTime()}`,
          category: "planet",
          title: `${ob.name} at Opposition`,
          subtitle: `Brightest all-night view · ${distAu.toFixed(2)} AU from Earth`,
          peakDate: opp.date,
          badgeText: "OPPOSITION",
          focusTargetId: ob.id,
          focusRaDec: vecToRaDecDeg(gv),
        });
      }
    } catch {
      // Ignore out-of-range ephemeris bounds
    }
  }

  // Inner planet Greatest Elongations (best dawn / dusk visibility)
  const innerBodies: Array<{ body: Astronomy.Body; id: string; name: string }> = [
    { body: Astronomy.Body.Venus, id: "venus", name: "Venus" },
    { body: Astronomy.Body.Mercury, id: "mercury", name: "Mercury" },
  ];

  for (const ib of innerBodies) {
    try {
      const el = Astronomy.SearchMaxElongation(ib.body, fromDate);
      if (el && el.time.date.getTime() >= fromDate.getTime()) {
        const gv = Astronomy.GeoVector(ib.body, el.time.date, true);
        const skyHalf = el.visibility === "evening" ? "Evening Sky" : "Morning Sky";
        events.push({
          id: `elong-${ib.id}-${el.time.date.getTime()}`,
          category: "planet",
          title: `${ib.name} Max Elongation`,
          subtitle: `${el.elongation.toFixed(1)}° from Sun · Best in ${skyHalf}`,
          peakDate: el.time.date,
          badgeText: `${el.elongation.toFixed(0)}° ${el.visibility === "evening" ? "EVE" : "AM"}`,
          focusTargetId: ib.id,
          focusRaDec: vecToRaDecDeg(gv),
        });
      }
    } catch {
      // Ignore out-of-range bounds
    }
  }

  return events;
}

function computeUpcomingLunarPhases(fromDate: Date, cycles = 2): AstronomicalSkyEvent[] {
  const events: AstronomicalSkyEvent[] = [];

  let fullCursor = new Date(fromDate.getTime());
  let newCursor = new Date(fromDate.getTime());

  for (let i = 0; i < cycles; i++) {
    const full = Astronomy.SearchMoonPhase(180, fullCursor, 35);
    if (full && full.date.getTime() >= fromDate.getTime()) {
      events.push({
        id: `lunar-full-${full.date.getTime()}`,
        category: "lunar",
        title: "Full Moon",
        subtitle: "100% lunar disc illumination · Bright night sky",
        peakDate: full.date,
        badgeText: "FULL MOON",
        focusTargetId: "moon",
      });
      fullCursor = new Date(full.date.getTime() + 10 * DAY_MS);
    }

    const nm = Astronomy.SearchMoonPhase(0, newCursor, 35);
    if (nm && nm.date.getTime() >= fromDate.getTime()) {
      events.push({
        id: `lunar-new-${nm.date.getTime()}`,
        category: "lunar",
        title: "New Moon",
        subtitle: "0% lunar glare · Prime window for deep-sky & Milky Way",
        peakDate: nm.date,
        badgeText: "NEW MOON",
        focusTargetId: "moon",
      });
      newCursor = new Date(nm.date.getTime() + 10 * DAY_MS);
    }
  }

  return events;
}

/**
 * Computes upcoming multi-category celestial events strictly forward from `fromDate`.
 * Sorted chronologically (`peakDate` ascending). Zero hardcoded tables.
 */
export function computeUpcomingAstronomicalEvents(
  fromDate: Date,
  options?: {
    horizonDays?: number;
  },
): AstronomicalSkyEvent[] {
  const safeFrom = clampYearDate(fromDate);
  const horizonDays = options?.horizonDays ?? 365;

  const all: AstronomicalSkyEvent[] = [
    ...computeMultipleEclipses(safeFrom, 2),
    ...computeUpcomingMeteorPeaks(safeFrom),
    ...computePlanetaryConjunctions(safeFrom, horizonDays),
    ...computePlanetaryMilestones(safeFrom),
    ...computeUpcomingLunarPhases(safeFrom, 2),
  ];

  return all
    .filter((ev) => Number.isFinite(ev.peakDate.getTime()) && ev.peakDate.getTime() >= safeFrom.getTime())
    .sort((a, b) => a.peakDate.getTime() - b.peakDate.getTime());
}
