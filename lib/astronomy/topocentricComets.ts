/**
 * topocentricComets — Observatory-Grade Comet Astrometry & Anti-Solar Tail Engine.
 *
 * Uses official full-precision heliocentric ecliptic J2000 osculating orbital elements
 * from the NASA/JPL Small-Body Database (SBDB) (`q, e, i, om, w, tp, M1, K1`) and
 * propagates across all three conic regimes (elliptical, near-parabolic Barker, and
 * hyperbolic) with:
 *  - Exact Terrestrial Time (TT/TDB) Julian Date
 *  - First-order light-time aberration correction (τ = Δ / c)
 *  - IAU J2000 → Equator-of-Date precession + nutation via `astronomy-engine`
 *  - Topocentric horizontal Az/Alt with atmospheric refraction & observer altitude
 *  - Physically projected 3D anti-solar ion-tail vector on the sky dome
 *  - Official NASA/JPL total magnitude formula: m1 = M1 + 5·log10(Δ) + K1·log10(r)
 */

import * as Astronomy from "astronomy-engine";
import {
  createEqjToHorMatrix,
  projectJ2000ToHorizontal,
  type ObserverLocation,
} from "./topocentricSky";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
/** Gaussian gravitational constant k (rad / day). */
const GAUSS_K = 0.01720209895;
/** Light travel time per AU in days (1 AU / c). */
const LIGHT_TIME_DAYS_PER_AU = 0.00577551833;
/** IAU J2000 mean obliquity of the ecliptic (23°26'21.406"). */
const OBLIQUITY_J2000_RAD = 23.439291111 * DEG2RAD;
const COS_EPS = Math.cos(OBLIQUITY_J2000_RAD);
const SIN_EPS = Math.sin(OBLIQUITY_J2000_RAD);
/** Julian Date of Unix epoch (1970-01-01T00:00:00Z). */
const JD_UNIX_EPOCH = 2440587.5;
/** Julian Date of J2000.0 (2000-01-01T12:00:00 TT). */
const JD_J2000 = 2451545.0;

export interface CometOrbitalElements {
  /** Stable unique ID (e.g. "comet:12P" or "comet:C/2026 P2") */
  id: string;
  /** Official IAU primary designation (e.g. "12P", "C/2026 P2") */
  designation: string;
  /** Official full name from NASA/JPL SBDB (e.g. "12P/Pons-Brooks") */
  name: string;
  /** Orbit class code (e.g. "HTC", "JFc", "COM", "HYP", "PAR") */
  orbitClass: string;
  /** Osculating elements epoch in Julian Date (TDB) */
  epochJd: number;
  /** Perihelion distance q in AU */
  q: number;
  /** Orbital eccentricity e */
  e: number;
  /** Inclination to J2000 ecliptic in degrees */
  iDeg: number;
  /** Longitude of ascending node Ω in degrees */
  omDeg: number;
  /** Argument of perihelion ω in degrees */
  wDeg: number;
  /** Time of perihelion passage Tp in Julian Date (TDB) */
  tpJd: number;
  /** JPL comet total absolute magnitude M1 */
  m1: number;
  /** JPL comet total magnitude slope parameter K1 (already equals 2.5 * n) */
  k1: number;
}

export interface TopocentricComet {
  id: string;
  designation: string;
  name: string;
  orbitClass: string;
  epochJd: number;
  /** Apparent total visual magnitude m1 */
  mag: number;
  /** Astrometric J2000 Right Ascension in hours [0, 24) */
  raHours: number;
  /** Astrometric J2000 Declination in degrees [-90, +90] */
  decDeg: number;
  /** Topocentric azimuth in degrees [0, 360) */
  azimuthDeg: number;
  /** Topocentric altitude in degrees [-90, +90] */
  altitudeDeg: number;
  /** 3D unit direction on the SkyDome Three.js horizontal sphere */
  x: number;
  y: number;
  z: number;
  /** 3D sky-dome point slightly along the physical anti-solar ion tail */
  tailX: number;
  tailY: number;
  tailZ: number;
  /** Projected tail position angle on sky (deg East of North) */
  tailPaDeg: number;
  /** Heliocentric distance r in AU */
  heliocentricAu: number;
  /** Geocentric distance Δ in AU */
  geocentricAu: number;
  /** Perihelion distance q in AU */
  perihelionAu: number;
  /** Orbital eccentricity e */
  eccentricity: number;
  /** Perihelion date ISO string (YYYY-MM-DD) */
  perihelionDateIso: string;
  /** Days relative to perihelion (negative = approaching, positive = receding) */
  daysFromPerihelion: number;
  /** Phase angle Sun-Comet-Earth in degrees */
  phaseAngleDeg: number;
  /** Solar elongation Earth-Sun angle in degrees */
  elongationDeg: number;
}

export interface JplSbdbQueryResponse {
  fields?: string[];
  data?: (string | number | null)[][];
}

export function jdToIsoDate(jd: number): string {
  const ms = (jd - JD_UNIX_EPOCH) * 86400_000;
  const d = new Date(ms);
  if (!Number.isFinite(d.getTime())) return "Unknown";
  return d.toISOString().slice(0, 10);
}

/**
 * Parses NASA/JPL Small-Body Database (SBDB) Query API JSON into validated orbital elements.
 */
export function parseJplSbdbCometPayload(
  payload: JplSbdbQueryResponse,
): CometOrbitalElements[] {
  if (!payload || !Array.isArray(payload.fields) || !Array.isArray(payload.data)) {
    return [];
  }

  const idx = new Map<string, number>();
  payload.fields.forEach((f, i) => idx.set(f, i));

  const getStr = (row: (string | number | null)[], key: string): string => {
    const i = idx.get(key);
    if (i === undefined) return "";
    const v = row[i];
    return v === null || v === undefined ? "" : String(v).trim();
  };

  const getNum = (row: (string | number | null)[], key: string): number => {
    const s = getStr(row, key);
    if (!s) return NaN;
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  };

  const parsed: CometOrbitalElements[] = [];
  const seen = new Set<string>();

  for (const row of payload.data) {
    if (!Array.isArray(row)) continue;
    const designation = getStr(row, "pdes");
    const fullName = getStr(row, "full_name") || designation;
    const orbitClass = getStr(row, "class") || "COM";
    const epochJd = getNum(row, "epoch");
    const q = getNum(row, "q");
    const e = getNum(row, "e");
    const iDeg = getNum(row, "i");
    const omDeg = getNum(row, "om");
    const wDeg = getNum(row, "w");
    const tpJd = getNum(row, "tp");
    const m1 = getNum(row, "M1");
    const k1Raw = getNum(row, "K1");

    if (
      !designation ||
      !Number.isFinite(q) ||
      q <= 0 ||
      !Number.isFinite(e) ||
      e < 0 ||
      !Number.isFinite(iDeg) ||
      !Number.isFinite(omDeg) ||
      !Number.isFinite(wDeg) ||
      !Number.isFinite(tpJd) ||
      !Number.isFinite(m1)
    ) {
      continue;
    }

    const id = `comet:${designation}`;
    if (seen.has(id)) continue;
    seen.add(id);

    parsed.push({
      id,
      designation,
      name: fullName.replace(/\s+/g, " ").trim(),
      orbitClass,
      epochJd: Number.isFinite(epochJd) ? epochJd : tpJd,
      q,
      e,
      iDeg,
      omDeg,
      wDeg,
      tpJd,
      m1,
      // Standard JPL default comet slope when K1 is unpublished is 10.0 (equivalent to n=4)
      k1: Number.isFinite(k1Raw) ? k1Raw : 10.0,
    });
  }

  return parsed;
}

/**
 * Parses NASA JPL Horizons `EPHEM_TYPE='ELEMENTS', CSV_FORMAT='YES'` response text
 * into full 16-digit double-precision osculating `CometOrbitalElements` at the requested epoch.
 */
export function parseJplHorizonsElementsCsv(
  resultText: string,
  meta: {
    designation: string;
    name: string;
    orbitClass: string;
    m1: number;
    k1: number;
  },
): CometOrbitalElements | null {
  if (!resultText) return null;
  const soeIdx = resultText.indexOf("$$SOE");
  const eoeIdx = resultText.indexOf("$$EOE");
  if (soeIdx < 0 || eoeIdx <= soeIdx) return null;

  // Locate CSV header line immediately preceding the *** delimiter above $$SOE
  const preSoe = resultText.slice(0, soeIdx).trimEnd();
  const linesBefore = preSoe.split(/\r?\n/);
  let headerLine = "";
  for (let i = linesBefore.length - 1; i >= 0; i--) {
    const ln = linesBefore[i].trim();
    if (ln.includes("JDTDB") && ln.includes("EC") && ln.includes("QR")) {
      headerLine = ln;
      break;
    }
  }

  const dataBlock = resultText.slice(soeIdx + 5, eoeIdx).trim();
  const firstDataLine = dataBlock
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstDataLine) return null;

  const cols = firstDataLine.split(",").map((c) => c.trim());
  const headers = headerLine
    ? headerLine.split(",").map((h) => h.trim().toUpperCase())
    : ["JDTDB", "CAL", "EC", "QR", "IN", "OM", "W", "TP", "N", "MA", "TA", "A", "AD", "PR"];

  const idxOf = (key: string) => headers.indexOf(key.toUpperCase());
  const num = (key: string): number => {
    const i = idxOf(key);
    if (i < 0 || i >= cols.length) return NaN;
    const n = Number(cols[i]);
    return Number.isFinite(n) ? n : NaN;
  };

  const epochJd = num("JDTDB");
  const e = num("EC");
  const q = num("QR");
  const iDeg = num("IN");
  const omDeg = num("OM");
  const wDeg = num("W");
  const tpJd = num("TP");

  if (
    !Number.isFinite(epochJd) ||
    !Number.isFinite(e) ||
    !Number.isFinite(q) ||
    q <= 0 ||
    !Number.isFinite(iDeg) ||
    !Number.isFinite(omDeg) ||
    !Number.isFinite(wDeg) ||
    !Number.isFinite(tpJd)
  ) {
    return null;
  }

  return {
    id: `comet:${meta.designation}`,
    designation: meta.designation,
    name: meta.name,
    orbitClass: meta.orbitClass,
    epochJd,
    q,
    e,
    iDeg,
    omDeg,
    wDeg,
    tpJd,
    m1: meta.m1,
    k1: meta.k1,
  };
}

/**
 * Solves perifocal coordinates (xOrb, yOrb) in AU for any conic section:
 *  - Elliptical (e < 0.999999)
 *  - Near-parabolic Barker cubic (|1 - e| <= 1e-6)
 *  - Hyperbolic (e > 1.000001)
 */
function solvePerifocalPositionAu(
  q: number,
  e: number,
  dtDays: number,
): { xOrb: number; yOrb: number } {
  if (Math.abs(1 - e) <= 1e-6) {
    // Near-parabolic orbit: Barker's equation D + D^3/3 = W
    const W = ((3 * GAUSS_K) / (Math.SQRT2 * Math.pow(q, 1.5))) * dtDays;
    // Exact Cardano real root of D^3 + 3D - W = 0
    const halfW = W * 0.5;
    const disc = Math.sqrt(halfW * halfW + 1);
    const u = Math.cbrt(halfW + disc);
    const v = Math.cbrt(halfW - disc);
    const D = u + v;
    return {
      xOrb: q * (1 - D * D),
      yOrb: 2 * q * D,
    };
  }

  if (e < 1) {
    // Elliptical orbit: Kepler's equation E - e*sin(E) = M
    const a = q / (1 - e);
    const n = GAUSS_K / Math.pow(a, 1.5);
    let M = n * dtDays;
    // Wrap M into [-pi, pi] for unconditionally fast convergence
    const TWO_PI = 2 * Math.PI;
    M = ((M + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;

    let E = e > 0.8 ? (M >= 0 ? Math.PI : -Math.PI) : M;
    for (let iter = 0; iter < 32; iter++) {
      const sinE = Math.sin(E);
      const cosE = Math.cos(E);
      const f = E - e * sinE - M;
      if (Math.abs(f) < 1e-12) break;
      const fp = 1 - e * cosE;
      const fpp = e * sinE;
      // Halley's method (cubic convergence even at e = 0.999)
      const delta = f / (fp - (0.5 * f * fpp) / fp);
      E -= delta;
      if (Math.abs(delta) < 1e-12) break;
    }

    return {
      xOrb: a * (Math.cos(E) - e),
      yOrb: a * Math.sqrt(1 - e * e) * Math.sin(E),
    };
  }

  // Hyperbolic orbit: e*sinh(H) - H = Mh
  const a = q / (e - 1);
  const n = GAUSS_K / Math.pow(a, 1.5);
  const Mh = n * dtDays;

  let H =
    Math.abs(Mh) < 1
      ? Mh / (e - 1)
      : Math.sign(Mh) * Math.log((2 * Math.abs(Mh)) / e + 1.8);

  for (let iter = 0; iter < 40; iter++) {
    const sinhH = Math.sinh(H);
    const coshH = Math.cosh(H);
    const f = e * sinhH - H - Mh;
    if (Math.abs(f) < 1e-12) break;
    const fp = e * coshH - 1;
    const delta = f / fp;
    H -= delta;
    if (Math.abs(delta) < 1e-12) break;
  }

  return {
    xOrb: a * (e - Math.cosh(H)),
    yOrb: a * Math.sqrt(e * e - 1) * Math.sinh(H),
  };
}

/**
 * Computes heliocentric Equatorial J2000 (ICRF) position vector in AU at exact TT Julian Date.
 */
export function solveHeliocentricCometEqj(
  el: CometOrbitalElements,
  jdTT: number,
): { x: number; y: number; z: number; rAu: number } {
  const dtDays = jdTT - el.tpJd;
  const { xOrb, yOrb } = solvePerifocalPositionAu(el.q, el.e, dtDays);

  return perifocalToEqj(el, xOrb, yOrb);
}

export function perifocalToEqj(el: CometOrbitalElements, xOrb: number, yOrb: number) {
  const om = el.omDeg * DEG2RAD;
  const w = el.wDeg * DEG2RAD;
  const inc = el.iDeg * DEG2RAD;

  const cosOm = Math.cos(om);
  const sinOm = Math.sin(om);
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cosI = Math.cos(inc);
  const sinI = Math.sin(inc);

  // Gauss perifocal-to-ecliptic P & Q basis vectors
  const Px = cosOm * cosW - sinOm * sinW * cosI;
  const Py = sinOm * cosW + cosOm * sinW * cosI;
  const Pz = sinW * sinI;

  const Qx = -cosOm * sinW - sinOm * cosW * cosI;
  const Qy = -sinOm * sinW + cosOm * cosW * cosI;
  const Qz = cosW * sinI;

  const xEcl = Px * xOrb + Qx * yOrb;
  const yEcl = Py * xOrb + Qy * yOrb;
  const zEcl = Pz * xOrb + Qz * yOrb;

  // Ecliptic J2000 -> Equatorial J2000 (ICRF)
  const x = xEcl;
  const y = yEcl * COS_EPS - zEcl * SIN_EPS;
  const z = yEcl * SIN_EPS + zEcl * COS_EPS;
  const rAu = Math.hypot(x, y, z);

  return { x, y, z, rAu };
}

function vectorToRaDec(x: number, y: number, z: number): {
  raHours: number;
  decDeg: number;
  dist: number;
} {
  const dist = Math.hypot(x, y, z) || 1;
  let raRad = Math.atan2(y, x);
  if (raRad < 0) raRad += 2 * Math.PI;
  const decRad = Math.asin(Math.max(-1, Math.min(1, z / dist)));
  return {
    raHours: (raRad * RAD2DEG) / 15,
    decDeg: decRad * RAD2DEG,
    dist,
  };
}

/**
 * Computes full astrometric J2000 + topocentric horizontal coordinates + 3D anti-solar tail
 * for a single comet at a given observation date and observer location.
 */
export function computeCometAstrometry(
  el: CometOrbitalElements,
  date: Date,
  location: ObserverLocation,
  precomputedRot?: number[][],
  precomputedEarthHelio?: Astronomy.Vector,
): TopocentricComet {
  const astroTime = Astronomy.MakeTime(date);
  const jdTT = astroTime.tt + JD_J2000;
  const rot =
    precomputedRot ??
    createEqjToHorMatrix(
      date,
      location.latitude,
      location.longitude,
      location.elevationMeters ?? 0,
    );

  // Earth heliocentric EQJ vector (VSOP87)
  const earthHelio =
    precomputedEarthHelio ??
    Astronomy.HelioVector(Astronomy.Body.Earth, astroTime);

  // Pass 1: geometric comet vector for light-time estimate
  const c0 = solveHeliocentricCometEqj(el, jdTT);
  const delta0 = Math.hypot(
    c0.x - earthHelio.x,
    c0.y - earthHelio.y,
    c0.z - earthHelio.z,
  );
  const lightTimeDays = delta0 * LIGHT_TIME_DAYS_PER_AU;

  // Pass 2: light-time corrected astrometric comet vector
  const c1 = solveHeliocentricCometEqj(el, jdTT - lightTimeDays);
  const gx = c1.x - earthHelio.x;
  const gy = c1.y - earthHelio.y;
  const gz = c1.z - earthHelio.z;

  const { raHours, decDeg, dist: geocentricAu } = vectorToRaDec(gx, gy, gz);
  const heliocentricAu = c1.rAu;
  const earthDistAu = Math.hypot(earthHelio.x, earthHelio.y, earthHelio.z);

  // Exact J2000 -> Topocentric Horizontal (IAU Precession + Nutation + Refraction)
  // matching SkyDomeView's Three.js interior dome coordinate frame bit-for-bit.
  const hor = projectJ2000ToHorizontal(raHours * 15, decDeg, rot, 1, true);

  // Physical 3D anti-solar ion-tail projection:
  // A point down the exact 3D anti-solar vector (+r̂ from comet nucleus) projected onto the sky dome.
  const invR = heliocentricAu > 1e-6 ? 1 / heliocentricAu : 1;
  const tailStepAu = Math.min(0.06, Math.max(0.015, geocentricAu * 0.03));
  const tgx = c1.x + c1.x * invR * tailStepAu - earthHelio.x;
  const tgy = c1.y + c1.y * invR * tailStepAu - earthHelio.y;
  const tgz = c1.z + c1.z * invR * tailStepAu - earthHelio.z;
  const tailEqj = vectorToRaDec(tgx, tgy, tgz);
  const tailHor = projectJ2000ToHorizontal(
    tailEqj.raHours * 15,
    tailEqj.decDeg,
    rot,
    1,
    true,
  );

  // Position angle of tail on celestial sphere (deg East of North)
  const dRa = (tailEqj.raHours - raHours) * 15 * Math.cos(decDeg * DEG2RAD);
  const dDec = tailEqj.decDeg - decDeg;
  let tailPaDeg = Math.atan2(dRa, dDec) * RAD2DEG;
  if (tailPaDeg < 0) tailPaDeg += 360;

  // Official NASA/JPL comet total apparent visual magnitude:
  // m1 = M1 + 5*log10(Δ) + K1*log10(r)
  const mag =
    el.m1 +
    5 * Math.log10(Math.max(1e-4, geocentricAu)) +
    el.k1 * Math.log10(Math.max(1e-4, heliocentricAu));

  // Solar elongation (Sun-Earth-Comet) and Phase angle (Sun-Comet-Earth)
  const cosElong =
    (earthDistAu * earthDistAu + geocentricAu * geocentricAu - heliocentricAu * heliocentricAu) /
    Math.max(1e-9, 2 * earthDistAu * geocentricAu);
  const elongationDeg = Math.acos(Math.max(-1, Math.min(1, cosElong))) * RAD2DEG;

  const cosPhase =
    (heliocentricAu * heliocentricAu + geocentricAu * geocentricAu - earthDistAu * earthDistAu) /
    Math.max(1e-9, 2 * heliocentricAu * geocentricAu);
  const phaseAngleDeg = Math.acos(Math.max(-1, Math.min(1, cosPhase))) * RAD2DEG;

  return {
    id: el.id,
    designation: el.designation,
    name: el.name,
    orbitClass: el.orbitClass,
    epochJd: el.epochJd,
    mag,
    raHours,
    decDeg,
    azimuthDeg: hor.azDeg,
    altitudeDeg: hor.altDeg,
    x: hor.x,
    y: hor.y,
    z: hor.z,
    tailX: tailHor.x,
    tailY: tailHor.y,
    tailZ: tailHor.z,
    tailPaDeg,
    heliocentricAu,
    geocentricAu,
    perihelionAu: el.q,
    eccentricity: el.e,
    perihelionDateIso: jdToIsoDate(el.tpJd),
    daysFromPerihelion: jdTT - el.tpJd,
    phaseAngleDeg,
    elongationDeg,
  };
}

/** Canonical observable comet limit (naked-eye, binocular & amateur/smart telescopes). */
export const OBSERVABLE_COMET_MAX_MAG = 18.0;
/** Maximum number of brightest active comets shown & searched consistently. */
export const OBSERVABLE_COMET_LIMIT = 24;

/**
 * Computes topocentric positions for the entire live comet catalog, sorted brightest-first.
 */
export function computeTopocentricComets(
  catalog: CometOrbitalElements[],
  date: Date,
  location: ObserverLocation,
  options?: {
    /** Maximum visual magnitude to include (default OBSERVABLE_COMET_MAX_MAG = 18.0). */
    maxMagnitude?: number;
    /** Maximum number of comets returned (default OBSERVABLE_COMET_LIMIT = 24). */
    limit?: number;
  },
): TopocentricComet[] {
  if (!catalog.length) return [];
  const maxMag = options?.maxMagnitude ?? OBSERVABLE_COMET_MAX_MAG;
  const limit = options?.limit ?? OBSERVABLE_COMET_LIMIT;

  const astroTime = Astronomy.MakeTime(date);
  const rot = createEqjToHorMatrix(
    date,
    location.latitude,
    location.longitude,
    location.elevationMeters ?? 0,
  );
  const earthHelio = Astronomy.HelioVector(Astronomy.Body.Earth, astroTime);

  const computed: TopocentricComet[] = [];
  for (const el of catalog) {
    try {
      const c = computeCometAstrometry(el, date, location, rot, earthHelio);
      if (Number.isFinite(c.mag) && c.mag <= maxMag) {
        computed.push(c);
      }
    } catch {
      // Skip malformed orbital record safely
    }
  }

  computed.sort((a, b) => a.mag - b.mag);
  return computed.slice(0, limit);
}
