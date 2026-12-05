/**
 * Planetary Natural Satellites & Saturn Ring Geometry Engine (Zero Gimmick, Zero Fake Orbits)
 *
 * 1. Offline Exact Ephemeris (`astronomy-engine`):
 *    - Jupiter's 4 Galilean moons (Io, Europa, Ganymede, Callisto):
 *      Uses `Astronomy.JupiterMoons(time)` (J2000 jovicentric AU vectors corrected to topocentric
 *      apparent J2000 & Horizontal Az/Alt + arcminute offsets East/North from Jupiter center).
 *    - Saturn's Ring Plane Tilt B & Position Angle P:
 *      Uses `Astronomy.RotationAxis(Body.Saturn, time)` spin pole vector combined with
 *      Saturn-to-observer vector to compute exact apparent opening angle B (-27°..+27°) and PA.
 *
 * 2. Official NASA/JPL Horizons Live Natural Satellite Ephemerides:
 *    - Mars: Phobos (401), Deimos (402)
 *    - Saturn: Titan (606), Rhea (605), Enceladus (602)
 *    - Uranus: Titania (703), Oberon (704)
 *    - Neptune: Triton (801)
 *    Fetched on-demand per observation day & planet via `/api/moons` (Web) or `CapacitorHttp`
 *    (Android/iOS) and cached per `(planet, YYYY-MM-DD)` in `localStorage`.
 *    When offline and uncached, cleanly reports unavailable without inventing fake positions.
 */

import * as Astronomy from "astronomy-engine";
import { CapacitorHttp } from "@capacitor/core";
import { isCapacitorNative } from "@/lib/mobile/runtime";
import {
  createEqjToHorMatrix,
  projectJ2000ToHorizontal,
  type ObserverLocation,
} from "./topocentricSky";
import {
  getNaturalSatellitesByParent,
  PLANET_IAU_FRAMES,
  solvePlanetocentricMoonState,
} from "./planetaryMoonCatalog";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const CACHE_PREFIX = "bumantara:moons:horizons:v1:";

export interface PlanetaryMoonTelemetry {
  id: string;
  /** Canonical ID matching `NATURAL_SATELLITE_CATALOG` (e.g. "jupiter-io", "saturn-titan"). */
  catalogId: string;
  name: string;
  parentId: "jupiter" | "mars" | "saturn" | "uranus" | "neptune";
  source: "astronomy-engine (Galilean)" | "NASA/JPL Horizons" | "IAU/JPL J2000 Keplerian";
  raDeg: number;
  decDeg: number;
  azDeg: number;
  altDeg: number;
  /** Angular separation East of parent planet (+East = right in standard chart, left on sky), arcminutes */
  offsetEastArcmin: number;
  /** Angular separation North of parent planet (+North = up), arcminutes */
  offsetNorthArcmin: number;
  /** Total angular separation from parent center in arcminutes */
  separationArcmin: number;
  /** True when behind Jupiter's disk or in front in transit (Jupiter only) */
  stateNote: string;
  mag: number;
  colorHex: string;
}

export interface SaturnRingGeometry {
  /** Signed apparent ring plane tilt B toward observer (deg, + = North face illuminated/tilted toward Earth) */
  ringTiltDeg: number;
  /** Sky position angle of Saturn's North Pole / minor ring axis measured East from North (deg) */
  northPolePaDeg: number;
  /** Apparent major diameter of outer A-ring in arcseconds (typically ~35–46") */
  majorDiameterArcsec: number;
  /** Apparent minor diameter in arcseconds */
  minorDiameterArcsec: number;
}

interface HorizonsMoonDef {
  id: string;
  catalogId: string;
  command: string;
  name: string;
  colorHex: string;
  defaultMag: number;
}

function buildHorizonsMoonDefs(
  parentId: "mars" | "saturn" | "uranus" | "neptune",
): readonly HorizonsMoonDef[] {
  return getNaturalSatellitesByParent(parentId).map((m) => ({
    id: m.jplId,
    catalogId: m.id,
    command: m.jplId,
    name: m.name,
    colorHex: m.colorHex,
    defaultMag: m.defaultMag,
  }));
}

export const HORIZONS_PLANET_MOONS: Record<
  "mars" | "saturn" | "uranus" | "neptune",
  readonly HorizonsMoonDef[]
> = {
  mars: buildHorizonsMoonDefs("mars"),
  saturn: buildHorizonsMoonDefs("saturn"),
  uranus: buildHorizonsMoonDefs("uranus"),
  neptune: buildHorizonsMoonDefs("neptune"),
};

function formatDayIso(d: Date): string {
  const y = Math.max(1900, Math.min(2150, d.getUTCFullYear()));
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function j2000VecToRaDec(x: number, y: number, z: number): { raDeg: number; decDeg: number; dist: number } {
  const dist = Math.hypot(x, y, z) || 1;
  let raDeg = Math.atan2(y, x) * RAD2DEG;
  if (raDeg < 0) raDeg += 360;
  const decDeg = Math.asin(Math.max(-1, Math.min(1, z / dist))) * RAD2DEG;
  return { raDeg, decDeg, dist };
}

function angularOffsetsArcmin(
  parentRaDeg: number,
  parentDecDeg: number,
  moonRaDeg: number,
  moonDecDeg: number,
): { eastArcmin: number; northArcmin: number; separationArcmin: number } {
  let dRaDeg = ((moonRaDeg - parentRaDeg + 540) % 360) - 180;
  dRaDeg *= Math.cos(parentDecDeg * DEG2RAD);
  const dDecDeg = moonDecDeg - parentDecDeg;
  const eastArcmin = dRaDeg * 60;
  const northArcmin = dDecDeg * 60;
  return {
    eastArcmin,
    northArcmin,
    separationArcmin: Math.hypot(eastArcmin, northArcmin),
  };
}

/**
 * Computes exact topocentric J2000 & Horizontal positions for Jupiter's 4 Galilean moons
 * using `astronomy-engine` (`Astronomy.JupiterMoons`). 100% offline & analytical.
 */
export function computeJupiterGalileanMoons(
  date: Date,
  location: ObserverLocation,
  domeRadius: number = 480,
): PlanetaryMoonTelemetry[] {
  const time = Astronomy.MakeTime(date);
  const obs = new Astronomy.Observer(
    location.latitude,
    location.longitude,
    location.elevationMeters ?? 0,
  );
  const eqjToHor = createEqjToHorMatrix(
    date,
    location.latitude,
    location.longitude,
    location.elevationMeters ?? 0,
  );

  // Use J2000 astrometric vector to match jovicentric J2000 offsets cleanly
  const jupGeo = Astronomy.GeoVector(Astronomy.Body.Jupiter, time, true);
  const jupEq = Astronomy.Equator(Astronomy.Body.Jupiter, time, obs, false, true);
  const jupRaDeg = jupEq.ra * 15;
  const jupDecDeg = jupEq.dec;
  const jupDistAu = Math.hypot(jupGeo.x, jupGeo.y, jupGeo.z);

  // Light-time back-dated evaluation for Jupiter moons mirrors physical observation
  const lightTimeDays = jupDistAu / 173.144632674;
  const evalTime = time.AddDays(-lightTimeDays);
  const moons = Astronomy.JupiterMoons(evalTime);

  // Convert Jupiter equatorial radius (~71,492 km) to angular arcseconds at current distance
  const jupRadiusArcsec = (71492 / (jupDistAu * 149597870.7)) * 206264.806;

  const entries: Array<{
    id: string;
    name: string;
    vec: { x: number; y: number; z: number };
    mag: number;
    colorHex: string;
  }> = [
    { id: "io", name: "Io", vec: moons.io, mag: 5.02, colorHex: "#fde047" },
    { id: "europa", name: "Europa", vec: moons.europa, mag: 5.29, colorHex: "#e0f2fe" },
    { id: "ganymede", name: "Ganymede", vec: moons.ganymede, mag: 4.61, colorHex: "#cbd5e1" },
    { id: "callisto", name: "Callisto", vec: moons.callisto, mag: 5.65, colorHex: "#94a3b8" },
  ];

  return entries.map((entry) => {
    const mx = jupGeo.x + entry.vec.x;
    const my = jupGeo.y + entry.vec.y;
    const mz = jupGeo.z + entry.vec.z;
    const { raDeg, decDeg, dist } = j2000VecToRaDec(mx, my, mz);
    const hor = projectJ2000ToHorizontal(raDeg, decDeg, eqjToHor, domeRadius, true);
    const { eastArcmin, northArcmin, separationArcmin } = angularOffsetsArcmin(
      jupRaDeg,
      jupDecDeg,
      raDeg,
      decDeg,
    );

    const sepArcsec = separationArcmin * 60;
    let stateNote = eastArcmin >= 0 ? "East of Jupiter" : "West of Jupiter";
    if (sepArcsec < jupRadiusArcsec * 1.05) {
      stateNote = dist < jupDistAu ? "In Transit (Front)" : "Occulted (Behind)";
    }

    return {
      id: `jup-${entry.id}`,
      catalogId: `jupiter-${entry.id}`,
      name: entry.name,
      parentId: "jupiter",
      source: "astronomy-engine (Galilean)",
      raDeg,
      decDeg,
      azDeg: hor.azDeg,
      altDeg: hor.altDeg,
      offsetEastArcmin: eastArcmin,
      offsetNorthArcmin: northArcmin,
      separationArcmin,
      stateNote,
      mag: entry.mag,
      colorHex: entry.colorHex,
    };
  });
}

const PLANET_ASTRO_BODY: Record<"mars" | "saturn" | "uranus" | "neptune", Astronomy.Body> = {
  mars: Astronomy.Body.Mars,
  saturn: Astronomy.Body.Saturn,
  uranus: Astronomy.Body.Uranus,
  neptune: Astronomy.Body.Neptune,
};

/**
 * Computes exact offline topocentric J2000 & Horizontal sky positions for Mars, Saturn,
 * Uranus, and Neptune natural satellites using IAU/JPL J2000 equatorial Keplerian elements
 * corrected for light-time to the observer.
 */
export function computeAnalyticalPlanetMoonsTopocentric(
  planetId: "mars" | "saturn" | "uranus" | "neptune",
  date: Date,
  location: ObserverLocation,
  domeRadius: number = 480,
): PlanetaryMoonTelemetry[] {
  const time = Astronomy.MakeTime(date);
  const obs = new Astronomy.Observer(
    location.latitude,
    location.longitude,
    location.elevationMeters ?? 0,
  );
  const eqjToHor = createEqjToHorMatrix(
    date,
    location.latitude,
    location.longitude,
    location.elevationMeters ?? 0,
  );
  const body = PLANET_ASTRO_BODY[planetId];
  const parentGeo = Astronomy.GeoVector(body, time, true);
  const parentEq = Astronomy.Equator(body, time, obs, false, true);
  const parentRaDeg = parentEq.ra * 15;
  const parentDecDeg = parentEq.dec;
  const parentDistAu = Math.hypot(parentGeo.x, parentGeo.y, parentGeo.z);
  const lightTimeMs = (parentDistAu / 173.144632674) * 86_400_000;
  const evalDate = new Date(date.getTime() - lightTimeMs);

  const eqRadiusKm = PLANET_IAU_FRAMES[planetId].equatorialRadiusKm;
  const parentRadiusArcsec = (eqRadiusKm / (parentDistAu * 149597870.7)) * 206264.806;

  return getNaturalSatellitesByParent(planetId).map((sat) => {
    const state = solvePlanetocentricMoonState(sat, evalDate);
    const mx = parentGeo.x + state.eqjAu.x;
    const my = parentGeo.y + state.eqjAu.y;
    const mz = parentGeo.z + state.eqjAu.z;
    const { raDeg, decDeg, dist } = j2000VecToRaDec(mx, my, mz);
    const hor = projectJ2000ToHorizontal(raDeg, decDeg, eqjToHor, domeRadius, true);
    const { eastArcmin, northArcmin, separationArcmin } = angularOffsetsArcmin(
      parentRaDeg,
      parentDecDeg,
      raDeg,
      decDeg,
    );

    const sepArcsec = separationArcmin * 60;
    let stateNote = eastArcmin >= 0 ? "East of planet" : "West of planet";
    if (sepArcsec < parentRadiusArcsec * 1.05) {
      stateNote = dist < parentDistAu ? "In Transit (Front)" : "Occulted (Behind)";
    }

    return {
      id: `${planetId}-${sat.jplId}-${sat.name.toLowerCase()}`,
      catalogId: sat.id,
      name: sat.name,
      parentId: planetId,
      source: "IAU/JPL J2000 Keplerian",
      raDeg,
      decDeg,
      azDeg: hor.azDeg,
      altDeg: hor.altDeg,
      offsetEastArcmin: eastArcmin,
      offsetNorthArcmin: northArcmin,
      separationArcmin,
      stateNote,
      mag: sat.defaultMag,
      colorHex: sat.colorHex,
    };
  });
}

/**
 * Computes Saturn's apparent ring opening angle B (deg) and pole position angle P (deg)
 * directly from Saturn's IAU J2000 spin pole (`Astronomy.RotationAxis`) and geocentric vector.
 */
export function computeSaturnRingGeometry(date: Date): SaturnRingGeometry {
  const time = Astronomy.MakeTime(date);
  const satGeo = Astronomy.GeoVector(Astronomy.Body.Saturn, time, true);
  const satDistAu = Math.hypot(satGeo.x, satGeo.y, satGeo.z);

  // Unit vector from Saturn toward Earth
  const toEarthX = -satGeo.x / satDistAu;
  const toEarthY = -satGeo.y / satDistAu;
  const toEarthZ = -satGeo.z / satDistAu;

  const axis = Astronomy.RotationAxis(Astronomy.Body.Saturn, time);
  const pole = axis.north;
  const poleLen = Math.hypot(pole.x, pole.y, pole.z) || 1;
  const px = pole.x / poleLen;
  const py = pole.y / poleLen;
  const pz = pole.z / poleLen;

  // Ring plane tilt B = arcsin(pole · toEarth)
  const sinB = Math.max(-1, Math.min(1, px * toEarthX + py * toEarthY + pz * toEarthZ));
  const ringTiltDeg = Math.asin(sinB) * RAD2DEG;

  // Position angle P of projected North pole East from celestial North
  const satRaRad = Math.atan2(satGeo.y, satGeo.x);
  const satDecRad = Math.asin(Math.max(-1, Math.min(1, satGeo.z / satDistAu)));
  // North tangent vector (unit_N) & East tangent vector (unit_E) at Saturn's sky position
  const ex = -Math.sin(satRaRad);
  const ey = Math.cos(satRaRad);
  const ez = 0;
  const nx = -Math.sin(satDecRad) * Math.cos(satRaRad);
  const ny = -Math.sin(satDecRad) * Math.sin(satRaRad);
  const nz = Math.cos(satDecRad);

  const pEast = px * ex + py * ey + pz * ez;
  const pNorth = px * nx + py * ny + pz * nz;
  let northPolePaDeg = Math.atan2(pEast, pNorth) * RAD2DEG;
  if (northPolePaDeg < 0) northPolePaDeg += 360;

  // Outer edge of Saturn's main A-ring radius = 136,775 km (diameter 273,550 km)
  const majorDiameterArcsec = (273550 / (satDistAu * 149597870.7)) * 206264.806;
  const minorDiameterArcsec = majorDiameterArcsec * Math.abs(sinB);

  return {
    ringTiltDeg: Number(ringTiltDeg.toFixed(2)),
    northPolePaDeg: Number(northPolePaDeg.toFixed(1)),
    majorDiameterArcsec: Number(majorDiameterArcsec.toFixed(1)),
    minorDiameterArcsec: Number(minorDiameterArcsec.toFixed(1)),
  };
}

export interface CachedHorizonsMoonRecord {
  id: string;
  catalogId?: string;
  name: string;
  raDeg: number;
  decDeg: number;
  mag: number;
  colorHex: string;
}

/**
 * Parses NASA/JPL Horizons OBSERVER CSV output (`QUANTITIES='1,9'`) for natural satellites.
 */
export function parseHorizonsObserverMoonCsv(
  resultText: string,
  meta: HorizonsMoonDef,
): CachedHorizonsMoonRecord | null {
  const soeIdx = resultText.indexOf("$$SOE");
  const eoeIdx = resultText.indexOf("$$EOE");
  if (soeIdx < 0 || eoeIdx <= soeIdx) return null;

  const block = resultText.slice(soeIdx + 5, eoeIdx).trim();
  const firstLine = block
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstLine) return null;

  // Format with CSV_FORMAT='YES', CAL_FORMAT='JD', ANG_FORMAT='DEG', QUANTITIES='1,9':
  // Date__(UT)__HR:MN, , , R.A._(ICRF), DEC__(ICRF), APmag, S-brt, ...
  const cols = firstLine.split(",").map((c) => c.trim());
  if (cols.length < 5) return null;

  // Horizons CSV inserts two empty columns for solar/lunar flags (cols[1], cols[2])
  // Find numeric columns starting from index 1
  const numericCols: number[] = [];
  for (let i = 1; i < cols.length; i++) {
    const val = Number(cols[i]);
    if (cols[i] !== "" && Number.isFinite(val)) {
      numericCols.push(val);
    }
  }
  if (numericCols.length < 2) return null;

  const raDeg = ((numericCols[0] % 360) + 360) % 360;
  const decDeg = numericCols[1];
  const mag = numericCols.length >= 3 ? numericCols[2] : meta.defaultMag;

  if (!Number.isFinite(raDeg) || !Number.isFinite(decDeg) || Math.abs(decDeg) > 90) {
    return null;
  }

  return {
    id: `${meta.id}-${meta.name.toLowerCase()}`,
    catalogId: meta.catalogId,
    name: meta.name,
    raDeg,
    decDeg,
    mag,
    colorHex: meta.colorHex,
  };
}

export function buildJplHorizonsMoonUrl(command: string, date: Date): string {
  const startDay = formatDayIso(date);
  const stopDate = new Date(date.getTime() + 60 * 60_000);
  const stopIso = stopDate.toISOString().slice(0, 16).replace("T", " ");
  const startIso = date.toISOString().slice(0, 16).replace("T", " ");

  const params = new URLSearchParams({
    format: "json",
    COMMAND: `'${command}'`,
    OBJ_DATA: "'NO'",
    MAKE_EPHEM: "'YES'",
    EPHEM_TYPE: "'OBSERVER'",
    CENTER: "'500@399'",
    START_TIME: `'${startIso}'`,
    STOP_TIME: `'${stopIso > startIso ? stopIso : `${startDay} 01:00`}'`,
    STEP_SIZE: "'1h'",
    QUANTITIES: "'1,9'",
    ANG_FORMAT: "'DEG'",
    CSV_FORMAT: "'YES'",
  });
  return `https://ssd.jpl.nasa.gov/api/horizons.api?${params.toString()}`;
}

export function readCachedHorizonsMoons(
  planetId: "mars" | "saturn" | "uranus" | "neptune",
  date: Date,
): CachedHorizonsMoonRecord[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${CACHE_PREFIX}${planetId}:${formatDayIso(date)}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedHorizonsMoonRecord[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export async function fetchHorizonsPlanetMoons(
  planetId: "mars" | "saturn" | "uranus" | "neptune",
  date: Date,
): Promise<CachedHorizonsMoonRecord[]> {
  const cached = readCachedHorizonsMoons(planetId, date);
  if (cached) return cached;

  try {
    let records: CachedHorizonsMoonRecord[] = [];
    if (isCapacitorNative()) {
      const defs = HORIZONS_PLANET_MOONS[planetId];
      const settled = await Promise.allSettled(
        defs.map(async (meta) => {
          const res = await CapacitorHttp.get({
            url: buildJplHorizonsMoonUrl(meta.command, date),
            connectTimeout: 10000,
            readTimeout: 10000,
            headers: { Accept: "application/json" },
          });
          if (res.status < 200 || res.status >= 300 || !res.data) return null;
          const payload = (
            typeof res.data === "string" ? JSON.parse(res.data) : res.data
          ) as { result?: string };
          return payload.result ? parseHorizonsObserverMoonCsv(payload.result, meta) : null;
        }),
      );
      records = settled
        .map((r) => (r.status === "fulfilled" ? r.value : null))
        .filter((x): x is CachedHorizonsMoonRecord => Boolean(x));
    } else {
      const res = await fetch(
        `/api/moons?planet=${encodeURIComponent(planetId)}&date=${encodeURIComponent(date.toISOString())}`,
        { cache: "no-store" },
      );
      if (res.ok) {
        const json = (await res.json()) as { moons?: CachedHorizonsMoonRecord[] };
        if (Array.isArray(json.moons)) records = json.moons;
      }
    }

    if (records.length > 0 && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          `${CACHE_PREFIX}${planetId}:${formatDayIso(date)}`,
          JSON.stringify(records),
        );
      } catch {
        // Ignore storage quota errors
      }
    }
    return records;
  } catch {
    return [];
  }
}

/**
 * Projects cached/fetched Horizons J2000 moon coordinates into local Horizontal sky coordinates.
 */
export function projectHorizonsMoonsTopocentric(
  planetId: "mars" | "saturn" | "uranus" | "neptune",
  records: readonly CachedHorizonsMoonRecord[],
  date: Date,
  location: ObserverLocation,
  parentRaDeg: number,
  parentDecDeg: number,
  domeRadius: number = 480,
): PlanetaryMoonTelemetry[] {
  const eqjToHor = createEqjToHorMatrix(
    date,
    location.latitude,
    location.longitude,
    location.elevationMeters ?? 0,
  );

  return records.map((rec) => {
    const hor = projectJ2000ToHorizontal(rec.raDeg, rec.decDeg, eqjToHor, domeRadius, true);
    const { eastArcmin, northArcmin, separationArcmin } = angularOffsetsArcmin(
      parentRaDeg,
      parentDecDeg,
      rec.raDeg,
      rec.decDeg,
    );
    return {
      id: `${planetId}-${rec.id}`,
      catalogId: rec.catalogId ?? `${planetId}-${rec.name.toLowerCase()}`,
      name: rec.name,
      parentId: planetId,
      source: "NASA/JPL Horizons",
      raDeg: rec.raDeg,
      decDeg: rec.decDeg,
      azDeg: hor.azDeg,
      altDeg: hor.altDeg,
      offsetEastArcmin: eastArcmin,
      offsetNorthArcmin: northArcmin,
      separationArcmin,
      stateNote: eastArcmin >= 0 ? "East of planet" : "West of planet",
      mag: rec.mag,
      colorHex: rec.colorHex,
    };
  });
}
