import * as satellite from "satellite.js";
import * as Astronomy from "astronomy-engine";
import rawCatalog from "@/public/data/active-satellites-1000.json";

export interface TopocentricSatellite {
  id: string;
  noradId: number;
  name: string;
  category: "station" | "telescope" | "starlink" | "weather" | "science" | "navigation" | "comms" | "other";
  categoryLabel: string;
  azimuthDeg: number;
  altitudeDeg: number;
  rangeKm: number;
  altitudeKm: number;
  speedKmS: number;
  speedKmH: number;
  isSunlit: boolean;
  isVisibleAboveHorizon: boolean;
  pos3D: { x: number; y: number; z: number };
  colorHex: string;
  intlDesig: string;
  trail?: { x: number; y: number; z: number; az: number; alt: number }[];
}

export interface SatellitePassArcPoint {
  timeMs: number;
  azDeg: number;
  altDeg: number;
  x: number;
  y: number;
  z: number;
  isSunlit: boolean;
}

export interface SelectedSatellitePassArc {
  noradId: number;
  name: string;
  isUpcoming: boolean;
  isCurrentlySunlit: boolean;
  aosTimeIso: string | null;
  peakTimeIso: string;
  losTimeIso: string | null;
  maxAltDeg: number;
  points: SatellitePassArcPoint[];
}

interface PreparedSat {
  noradId: number;
  name: string;
  intlDesig: string;
  category: TopocentricSatellite["category"];
  categoryLabel: string;
  colorHex: string;
  satrec: satellite.SatRec;
}

function categorizeSatellite(name: string, noradId: number): {
  category: TopocentricSatellite["category"];
  categoryLabel: string;
  colorHex: string;
} {
  const n = name.toUpperCase();
  if (n.includes("ISS") || n.includes("ZARYA") || n.includes("TIANHE") || n.includes("CSS") || n.includes("TIANGONG") || noradId === 25544) {
    return { category: "station", categoryLabel: "Space Station", colorHex: "#10b981" }; // Emerald
  }
  if (n.includes("HST") || n.includes("HUBBLE") || n.includes("JWST") || n.includes("SPITZER") || n.includes("CHANDRA") || n.includes("FERMI") || n.includes("SWIFT")) {
    return { category: "telescope", categoryLabel: "Space Telescope", colorHex: "#38bdf8" }; // Cyan
  }
  if (n.includes("STARLINK")) {
    return { category: "starlink", categoryLabel: "Starlink Megaconstellation", colorHex: "#c084fc" }; // Purple
  }
  if (n.includes("NOAA") || n.includes("METEOSAT") || n.includes("GOES") || n.includes("HIMAWARI") || n.includes("FENGYUN") || n.includes("ELEKTRO") || n.includes("EWS")) {
    return { category: "weather", categoryLabel: "Meteorological / Weather", colorHex: "#fb923c" }; // Amber
  }
  if (n.includes("LANDSAT") || n.includes("SENTINEL") || n.includes("TERRA") || n.includes("AQUA") || n.includes("ENVISAT") || n.includes("ALOS") || n.includes("CRYOSAT")) {
    return { category: "science", categoryLabel: "Earth Observation & Science", colorHex: "#34d399" }; // Mint
  }
  if (n.includes("NAVSTAR") || n.includes("GPS") || n.includes("GLONASS") || n.includes("GALILEO") || n.includes("BEIDOU") || n.includes("QZSS") || n.includes("IRNSS")) {
    return { category: "navigation", categoryLabel: "GNSS / Navigation", colorHex: "#60a5fa" }; // Blue
  }
  if (n.includes("IRIDIUM") || n.includes("ONEWEB") || n.includes("INTELSAT") || n.includes("SES") || n.includes("EUTELSAT") || n.includes("TELKOM") || n.includes("INMARSAT")) {
    return { category: "comms", categoryLabel: "Communications", colorHex: "#f472b6" }; // Pink
  }
  return { category: "other", categoryLabel: "Orbital Satellite", colorHex: "#94a3b8" }; // Slate
}

// Prepare satrec records once in memory
let preparedSatellitesCache: PreparedSat[] | null = null;

export function getPreparedSatellites(): PreparedSat[] {
  if (preparedSatellitesCache) return preparedSatellitesCache;

  const result: PreparedSat[] = [];
  for (const s of rawCatalog as Array<{ NORAD_CAT_ID: number; OBJECT_NAME?: string; INTLDES?: string }>) {
    try {
      const satrec = satellite.json2satrec(s as unknown as satellite.OMMJsonObject);
      if (satrec && satrec.error === 0) {
        const name = s.OBJECT_NAME || `SAT-${s.NORAD_CAT_ID}`;
        const noradId = s.NORAD_CAT_ID;
        const meta = categorizeSatellite(name, noradId);
        result.push({
          noradId,
          name,
          intlDesig: s.INTLDES || "",
          category: meta.category,
          categoryLabel: meta.categoryLabel,
          colorHex: meta.colorHex,
          satrec,
        });
      }
    } catch {
      // Ignore corrupted TLE record
    }
  }

  preparedSatellitesCache = result;
  return result;
}

function azAltToVec3(azDeg: number, altDeg: number, r: number): { x: number; y: number; z: number } {
  const az = (azDeg * Math.PI) / 180;
  const alt = (altDeg * Math.PI) / 180;
  const ca = Math.cos(alt);
  return {
    x: -r * ca * Math.sin(az), // East = -X
    y: r * Math.sin(alt),
    z: r * ca * Math.cos(az),
  };
}

function getSunUnitVectorEci(date: Date): { x: number; y: number; z: number } {
  const time = Astronomy.MakeTime(date);
  const sunEqj = Astronomy.GeoVector(Astronomy.Body.Sun, time, true);
  // Rotate J2000 equatorial -> true equator & equinox of date (matches SGP4 TEME frame to < 0.1°)
  const eqjToEqd = Astronomy.Rotation_EQJ_EQD(time);
  const sunEqd = Astronomy.RotateVector(eqjToEqd, sunEqj);
  const len = Math.hypot(sunEqd.x, sunEqd.y, sunEqd.z) || 1;
  return { x: sunEqd.x / len, y: sunEqd.y / len, z: sunEqd.z / len };
}

/**
 * Exact cylindrical Earth umbra intersection test in ECI coordinates.
 * Returns `true` when spacecraft is illuminated by direct sunlight.
 */
export function isEciPositionSunlit(
  posEciKm: { x: number; y: number; z: number },
  sunUnitEci: { x: number; y: number; z: number },
): boolean {
  const dot = posEciKm.x * sunUnitEci.x + posEciKm.y * sunUnitEci.y + posEciKm.z * sunUnitEci.z;
  if (dot >= 0) return true; // Sunlit hemisphere
  const r2 = posEciKm.x * posEciKm.x + posEciKm.y * posEciKm.y + posEciKm.z * posEciKm.z;
  const perpKm = Math.sqrt(Math.max(0, r2 - dot * dot));
  return perpKm > 6371.0;
}

export interface TopocentricSatelliteOptions {
  /** Maximum active overhead satellites to return (keeps mobile GPU/CPU locked at 60 FPS). */
  maxAboveHorizon?: number;
  /** Maximum orbital pass trails to sample via multi-step SGP4 (default 4). */
  maxTrails?: number;
  /** Include flagship stations/telescopes (ISS, Tiangong, Hubble) in rendered list even below horizon. */
  includeFlagshipsBelowHorizon?: boolean;
  /** Restrict returned `satellites` strictly to the 6 flagship spacecraft (used by Gratis mobile tier). */
  flagshipsOnly?: boolean;
}

/**
 * Computes topocentric satellites over the observer's horizon for a specific timestamp,
 * with strict mobile-safe SGP4 budgets and always-observable flagship stations/telescopes.
 */
export function computeTopocentricSatellites(
  date: Date,
  latDeg: number,
  lngDeg: number,
  elevationMeters: number = 260,
  domeRadius: number = 475,
  selectedSatId?: string | number | null,
  options: TopocentricSatelliteOptions = {},
): {
  satellites: TopocentricSatellite[];
  flagshipSatellites: TopocentricSatellite[];
  totalAboveHorizon: number;
  spaceStationsCount: number;
} {
  const maxAboveHorizon = options.maxAboveHorizon ?? 120;
  const maxTrails = options.maxTrails ?? 4;
  const includeFlagshipsBelowHorizon = options.includeFlagshipsBelowHorizon ?? true;
  const flagshipsOnly = options.flagshipsOnly ?? false;

  const catalog = getPreparedSatellites();
  const gmst = satellite.gstime(date);
  const sunUnitNow = getSunUnitVectorEci(date);
  const observerGd: satellite.GeodeticLocation = {
    latitude: latDeg * (Math.PI / 180),
    longitude: lngDeg * (Math.PI / 180),
    height: elevationMeters / 1000,
  };

  const overheadCandidates: { sat: PreparedSat; altDeg: number; azDeg: number; rangeKm: number; altitudeKm: number; speedKmS: number; speedKmH: number; isSunlit: boolean; isFlagship: boolean; isSelected: boolean }[] = [];
  const belowFlagships: { sat: PreparedSat; altDeg: number; azDeg: number; rangeKm: number; altitudeKm: number; speedKmS: number; speedKmH: number; isSunlit: boolean; isFlagship: boolean; isSelected: boolean }[] = [];
  let spaceStationsCount = 0;

  for (let i = 0; i < catalog.length; i++) {
    const sat = catalog[i];
    const pv = satellite.propagate(sat.satrec, date);
    if (!pv || !pv.position || !pv.velocity) continue;
    if (typeof pv.position === "boolean") continue;

    const posEci = pv.position as satellite.EciVec3<number>;
    const velEci = pv.velocity as satellite.EciVec3<number>;

    const ecf = satellite.eciToEcf(posEci, gmst);
    const look = satellite.ecfToLookAngles(observerGd, ecf);
    const altDeg = look.elevation * (180 / Math.PI);
    const azDeg = ((look.azimuth * (180 / Math.PI)) % 360 + 360) % 360;
    const isFlagship =
      sat.category === "station" ||
      sat.category === "telescope" ||
      sat.noradId === 25544;
    const isSelected = Boolean(
      selectedSatId && (selectedSatId === sat.noradId || selectedSatId === `sat_${sat.noradId}`),
    );

    if (altDeg < -1.0 && !isFlagship && !isSelected) continue;
    if (flagshipsOnly && !isFlagship) continue;

    const rKm = Math.sqrt(posEci.x * posEci.x + posEci.y * posEci.y + posEci.z * posEci.z);
    const speedKmS = Math.sqrt(velEci.x * velEci.x + velEci.y * velEci.y + velEci.z * velEci.z);
    const altitudeKm = Math.max(100, rKm - 6371);
    const speedKmH = Math.round(speedKmS * 3600);
    const isSunlit = isEciPositionSunlit(posEci, sunUnitNow);

    const rec = { sat, altDeg, azDeg, rangeKm: Math.round(look.rangeSat), altitudeKm: Math.round(altitudeKm), speedKmS: Number(speedKmS.toFixed(2)), speedKmH, isSunlit, isFlagship, isSelected };

    if (altDeg >= -1.0) {
      if (sat.category === "station") spaceStationsCount++;
      overheadCandidates.push(rec);
    } else {
      belowFlagships.push(rec);
    }
  }

  // Prioritize stations, telescopes, selected, then highest elevation above horizon
  overheadCandidates.sort((a, b) => {
    if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
    if (a.sat.category === "station" && b.sat.category !== "station") return -1;
    if (b.sat.category === "station" && a.sat.category !== "station") return 1;
    if (a.sat.category === "telescope" && b.sat.category !== "telescope") return -1;
    if (b.sat.category === "telescope" && a.sat.category !== "telescope") return 1;
    return b.altDeg - a.altDeg;
  });

  const totalAboveHorizon = overheadCandidates.length;
  const trimmedOverhead = overheadCandidates.slice(0, maxAboveHorizon);
  const combined = includeFlagshipsBelowHorizon
    ? [...trimmedOverhead, ...belowFlagships]
    : [...trimmedOverhead, ...belowFlagships.filter((x) => x.isSelected)];

  let trailsBuilt = 0;
  const buildEntry = (rec: (typeof overheadCandidates)[number]): TopocentricSatellite => {
    let trail: TopocentricSatellite["trail"] = undefined;
    const wantsTrail = rec.isSelected || (rec.isFlagship && rec.altDeg >= -1.0);
    if (wantsTrail && trailsBuilt < maxTrails) {
      trailsBuilt++;
      trail = [];
      for (let dt = -6; dt <= 6; dt += 2) {
        const tSample = new Date(date.getTime() + dt * 60000);
        const pvSample = satellite.propagate(rec.sat.satrec, tSample);
        if (pvSample && pvSample.position && typeof pvSample.position !== "boolean") {
          const gmstSample = satellite.gstime(tSample);
          const ecfSample = satellite.eciToEcf(pvSample.position as satellite.EciVec3<number>, gmstSample);
          const lookSample = satellite.ecfToLookAngles(observerGd, ecfSample);
          const aDeg = lookSample.elevation * (180 / Math.PI);
          const zDeg = ((lookSample.azimuth * (180 / Math.PI)) % 360 + 360) % 360;
          if (aDeg >= -2.0 || rec.isSelected) {
            const p3d = azAltToVec3(zDeg, aDeg, domeRadius - 2);
            trail.push({ x: p3d.x, y: p3d.y, z: p3d.z, az: zDeg, alt: aDeg });
          }
        }
      }
    }

    return {
      id: `sat_${rec.sat.noradId}`,
      noradId: rec.sat.noradId,
      name: rec.sat.name,
      category: rec.sat.category,
      categoryLabel: rec.sat.categoryLabel,
      azimuthDeg: rec.azDeg,
      altitudeDeg: rec.altDeg,
      rangeKm: rec.rangeKm,
      altitudeKm: rec.altitudeKm,
      speedKmS: rec.speedKmS,
      speedKmH: rec.speedKmH,
      isSunlit: rec.isSunlit,
      isVisibleAboveHorizon: rec.altDeg > 0,
      pos3D: azAltToVec3(rec.azDeg, rec.altDeg, domeRadius - 4),
      colorHex: rec.sat.colorHex,
      intlDesig: rec.sat.intlDesig,
      trail: trail && trail.length >= 2 ? trail : undefined,
    };
  };

  const results = combined.map(buildEntry);
  const flagshipSatellites = results
    .filter((s) => s.category === "station" || s.category === "telescope" || s.noradId === 25544)
    .sort((a, b) => {
      if (a.noradId === 25544) return -1;
      if (b.noradId === 25544) return 1;
      return b.altitudeDeg - a.altitudeDeg;
    });

  return {
    satellites: results,
    flagshipSatellites,
    totalAboveHorizon,
    spaceStationsCount,
  };
}

/**
 * Computes the complete SGP4 AOS (Rise 0°) -> Max Elevation -> LOS (Set 0°) sky arc
 * for a single selected satellite (with Sunlit vs Earth-Shadow status at every point).
 *
 * If the satellite is currently below the horizon, searches forward up to 12 hours
 * to trace its next overhead pass over the observer! Runs in < 2 ms per satellite.
 */
export function computeSelectedSatellitePassArc(
  satIdOrNorad: string | number,
  date: Date,
  latDeg: number,
  lngDeg: number,
  elevationMeters: number = 0,
  domeRadius: number = 480,
): SelectedSatellitePassArc | null {
  const noradNum =
    typeof satIdOrNorad === "number"
      ? satIdOrNorad
      : Number(String(satIdOrNorad).replace(/^sat[_-]?/i, ""));
  if (!Number.isFinite(noradNum)) return null;

  const sat = getPreparedSatellites().find((s) => s.noradId === noradNum);
  if (!sat) return null;

  const observerGd: satellite.GeodeticLocation = {
    latitude: latDeg * (Math.PI / 180),
    longitude: lngDeg * (Math.PI / 180),
    height: elevationMeters / 1000,
  };
  const sunUnit = getSunUnitVectorEci(date);

  const sampleAt = (tMs: number): (SatellitePassArcPoint & { isSunlit: boolean }) | null => {
    const tDate = new Date(tMs);
    const pv = satellite.propagate(sat.satrec, tDate);
    if (!pv || !pv.position || typeof pv.position === "boolean") return null;
    const posEci = pv.position as satellite.EciVec3<number>;
    const gmst = satellite.gstime(tDate);
    const ecf = satellite.eciToEcf(posEci, gmst);
    const look = satellite.ecfToLookAngles(observerGd, ecf);
    const altDeg = look.elevation * (180 / Math.PI);
    const azDeg = ((look.azimuth * (180 / Math.PI)) % 360 + 360) % 360;
    const p3d = azAltToVec3(azDeg, altDeg, domeRadius - 2);
    return {
      timeMs: tMs,
      azDeg,
      altDeg,
      x: p3d.x,
      y: p3d.y,
      z: p3d.z,
      isSunlit: isEciPositionSunlit(posEci, sunUnit),
    };
  };

  const nowMs = date.getTime();
  const nowSample = sampleAt(nowMs);
  if (!nowSample) return null;

  // Determine pass anchor: either the active pass right now, or the next pass within 12 hours
  let anchorMs = nowMs;
  let isUpcoming = false;
  if (nowSample.altDeg < 0) {
    isUpcoming = true;
    let foundPass = false;
    // Step forward in 60s steps up to 12 hours to find the next horizon crossing
    for (let dtSec = 60; dtSec <= 12 * 3600; dtSec += 60) {
      const s = sampleAt(nowMs + dtSec * 1000);
      if (s && s.altDeg >= 0.5) {
        anchorMs = s.timeMs;
        foundPass = true;
        break;
      }
    }
    if (!foundPass) return null;
  }

  // Walk backwards from anchor to AOS (horizon 0° crossing) and forwards to LOS (up to ±25 min)
  const stepMs = 15_000;
  const backward: SatellitePassArcPoint[] = [];
  for (let i = 1; i <= 100; i++) {
    const s = sampleAt(anchorMs - i * stepMs);
    if (!s || s.altDeg < -0.5) break;
    backward.push(s);
  }
  backward.reverse();

  const forward: SatellitePassArcPoint[] = [];
  const center = sampleAt(anchorMs);
  if (center && center.altDeg >= -0.5) forward.push(center);
  for (let i = 1; i <= 100; i++) {
    const s = sampleAt(anchorMs + i * stepMs);
    if (!s || s.altDeg < -0.5) break;
    forward.push(s);
  }

  const points = [...backward, ...forward];
  if (points.length < 2) return null;

  let maxPt = points[0];
  for (const pt of points) {
    if (pt.altDeg > maxPt.altDeg) maxPt = pt;
  }

  return {
    noradId: sat.noradId,
    name: sat.name,
    isUpcoming,
    isCurrentlySunlit: nowSample.isSunlit,
    aosTimeIso: new Date(points[0].timeMs).toISOString(),
    peakTimeIso: new Date(maxPt.timeMs).toISOString(),
    losTimeIso: new Date(points[points.length - 1].timeMs).toISOString(),
    maxAltDeg: Number(maxPt.altDeg.toFixed(1)),
    points,
  };
}
