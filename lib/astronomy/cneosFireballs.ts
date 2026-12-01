/**
 * NASA JPL CNEOS Fireball & Bolide Data Parser + Exact 3D Topocentric Projection
 *
 * Official Source: NASA/JPL Center for Near-Earth Object Studies (CNEOS)
 * Fireball Data API — https://ssd-api.jpl.nasa.gov/fireball.api
 *
 * Contains verified atmospheric impact events detected by US Government optical
 * & infrasound sensors. Strictly historical/observed telemetry (never synthetic).
 */

import type { ObserverLocation } from "./topocentricSky";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371.0088;

export interface CneosFireballApiResponse {
  signature?: {
    version?: string;
    source?: string;
  };
  count?: string | number;
  fields?: string[];
  data?: Array<Array<string | number | null>>;
}

export interface CneosFireballEvent {
  /** Stable unique ID derived from UTC peak brightness timestamp */
  id: string;
  /** Peak brightness UTC timestamp (ISO-8601) */
  dateUtcIso: string;
  /** Raw CNEOS timestamp string ("YYYY-MM-DD HH:MM:SS") */
  dateLabel: string;
  /** Latitude in signed decimal degrees (+N / -S) */
  latitude: number;
  /** Longitude in signed decimal degrees (+E / -W) */
  longitude: number;
  /** Burst altitude above geoid in km (null when not reported by sensor) */
  altitudeKm: number | null;
  /** Pre-impact atmospheric velocity in km/s (null when not reported) */
  velocityKmS: number | null;
  /** Total optical radiated energy in units of 10^10 Joules (CNEOS `energy`) */
  radiatedEnergy10e10J: number;
  /** Calculated total impact energy in kilotons of TNT (CNEOS `impact-e`) */
  impactEnergyKt: number;
}

export interface TopocentricCneosFireball extends CneosFireballEvent {
  /** Great-circle surface distance from observer in km */
  groundDistanceKm: number;
  /** 3D straight-line slant range from observer to burst point in km */
  slantRangeKm: number;
  /** Initial compass bearing / topocentric azimuth from observer (deg, 0=N, 90=E) */
  azDeg: number;
  /** Exact geometric elevation angle of the atmospheric burst above observer horizon (deg) */
  altDeg: number;
  /** True when the burst altitude was above the observer's geometric horizon */
  isLineOfSight: boolean;
  /** 3D interior sky-dome coordinates at requested dome radius */
  x: number;
  y: number;
  z: number;
  /** Absolute time difference in hours from the currently selected Sky Map epoch */
  hoursFromEpoch: number;
}

function parseNum(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Parses an official NASA/JPL CNEOS Fireball API JSON payload into typed records.
 * Skips any record missing geographic coordinates (`lat`/`lon`).
 */
export function parseCneosFireballPayload(
  payload: CneosFireballApiResponse | null | undefined,
): CneosFireballEvent[] {
  if (!payload || !Array.isArray(payload.fields) || !Array.isArray(payload.data)) {
    return [];
  }

  const idx = new Map<string, number>();
  payload.fields.forEach((f, i) => idx.set(f, i));

  const iDate = idx.get("date");
  const iEnergy = idx.get("energy");
  const iImpactE = idx.get("impact-e");
  const iLat = idx.get("lat");
  const iLatDir = idx.get("lat-dir");
  const iLon = idx.get("lon");
  const iLonDir = idx.get("lon-dir");
  const iAlt = idx.get("alt");
  const iVel = idx.get("vel");

  if (
    iDate === undefined ||
    iLat === undefined ||
    iLon === undefined ||
    iEnergy === undefined ||
    iImpactE === undefined
  ) {
    return [];
  }

  const events: CneosFireballEvent[] = [];

  for (const row of payload.data) {
    if (!Array.isArray(row)) continue;
    const rawDate = row[iDate];
    if (typeof rawDate !== "string" || rawDate.length < 10) continue;

    const latMag = parseNum(row[iLat]);
    const lonMag = parseNum(row[iLon]);
    const energy = parseNum(row[iEnergy]);
    const impactE = parseNum(row[iImpactE]);
    if (latMag === null || lonMag === null || energy === null || impactE === null) {
      continue;
    }

    const latDir = iLatDir !== undefined ? String(row[iLatDir] ?? "N").toUpperCase() : "N";
    const lonDir = iLonDir !== undefined ? String(row[iLonDir] ?? "E").toUpperCase() : "E";
    const latitude = latDir === "S" ? -Math.abs(latMag) : Math.abs(latMag);
    const longitude = lonDir === "W" ? -Math.abs(lonMag) : Math.abs(lonMag);

    const altitudeKm = iAlt !== undefined ? parseNum(row[iAlt]) : null;
    const velocityKmS = iVel !== undefined ? parseNum(row[iVel]) : null;

    // CNEOS timestamps are UTC ("YYYY-MM-DD HH:MM:SS")
    const isoCandidate = rawDate.includes("T")
      ? rawDate.endsWith("Z")
        ? rawDate
        : `${rawDate}Z`
      : `${rawDate.replace(" ", "T")}Z`;
    const parsedDate = new Date(isoCandidate);
    if (Number.isNaN(parsedDate.getTime())) continue;

    events.push({
      id: `cneos-${rawDate.replace(/[^0-9]/g, "")}`,
      dateUtcIso: parsedDate.toISOString(),
      dateLabel: rawDate,
      latitude,
      longitude,
      altitudeKm,
      velocityKmS,
      radiatedEnergy10e10J: energy,
      impactEnergyKt: impactE,
    });
  }

  return events;
}

/**
 * Computes exact ECEF -> local ENU topocentric azimuth, elevation, ground distance,
 * and 3D interior sky-dome coordinates for a CNEOS atmospheric fireball burst.
 */
export function projectCneosFireballTopocentric(
  event: CneosFireballEvent,
  observer: ObserverLocation,
  referenceDate: Date,
  domeRadius: number = 482,
): TopocentricCneosFireball {
  const lat0 = observer.latitude * DEG2RAD;
  const lon0 = observer.longitude * DEG2RAD;
  const r0 = EARTH_RADIUS_KM + (observer.elevationMeters ?? 0) / 1000;

  const latF = event.latitude * DEG2RAD;
  const lonF = event.longitude * DEG2RAD;
  // Standard bolide airburst height when sensor altitude is unavailable is ~35 km
  const burstAltKm = event.altitudeKm ?? 35;
  const rF = EARTH_RADIUS_KM + burstAltKm;

  // ECEF positions (km)
  const x0 = r0 * Math.cos(lat0) * Math.cos(lon0);
  const y0 = r0 * Math.cos(lat0) * Math.sin(lon0);
  const z0 = r0 * Math.sin(lat0);

  const xF = rF * Math.cos(latF) * Math.cos(lonF);
  const yF = rF * Math.cos(latF) * Math.sin(lonF);
  const zF = rF * Math.sin(latF);

  const dx = xF - x0;
  const dy = yF - y0;
  const dz = zF - z0;
  const slantRangeKm = Math.sqrt(dx * dx + dy * dy + dz * dz);

  // Local ENU basis at observer
  const sinLat = Math.sin(lat0);
  const cosLat = Math.cos(lat0);
  const sinLon = Math.sin(lon0);
  const cosLon = Math.cos(lon0);

  const east = -sinLon * dx + cosLon * dy;
  const north = -sinLat * cosLon * dx - sinLat * sinLon * dy + cosLat * dz;
  const up = cosLat * cosLon * dx + cosLat * sinLon * dy + sinLat * dz;

  const horiz = Math.sqrt(east * east + north * north);
  let azDeg = Math.atan2(east, north) * RAD2DEG;
  if (azDeg < 0) azDeg += 360;
  const altDeg = Math.atan2(up, horiz) * RAD2DEG;

  // Haversine ground distance (km)
  const dLat = latF - lat0;
  const dLon = lonF - lon0;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat0) * Math.cos(latF) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const groundDistanceKm = 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));

  // Three.js interior sky-dome coordinates (North = +Z, East = -X, Zenith = +Y)
  const altRad = altDeg * DEG2RAD;
  const azRad = azDeg * DEG2RAD;
  const cosAlt = Math.cos(altRad);
  const x = -domeRadius * cosAlt * Math.sin(azRad);
  const y = domeRadius * Math.sin(altRad);
  const z = domeRadius * cosAlt * Math.cos(azRad);

  const hoursFromEpoch =
    Math.abs(referenceDate.getTime() - new Date(event.dateUtcIso).getTime()) / 3600_000;

  return {
    ...event,
    groundDistanceKm,
    slantRangeKm,
    azDeg,
    altDeg,
    isLineOfSight: altDeg > 0,
    x,
    y,
    z,
    hoursFromEpoch,
  };
}
