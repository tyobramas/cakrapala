import {
  Body,
  EquatorFromVector,
  GeoVector,
  RotateVector,
  Rotation_EQJ_EQD,
  SiderealTime,
} from "astronomy-engine";

const RAD2DEG = 180 / Math.PI;

export interface EarthSunState {
  /** Unit vector in Earth-Fixed geographic frame: +X=(0°N,0°E), +Y=(0°N,90°E), +Z=90°N */
  x: number;
  y: number;
  z: number;
  /** Subsolar geographic latitude in degrees (-23.44..+23.44) */
  solarLatDeg: number;
  /** Subsolar geographic longitude in degrees (-180..+180, East positive) */
  solarLonDeg: number;
}

/** Apparent solar direction & subsolar coordinates in an Earth-fixed frame (Greenwich, 90°E, North). */
export function earthSunDirection(date: Date): EarthSunState {
  const sun = EquatorFromVector(
    RotateVector(Rotation_EQJ_EQD(date), GeoVector(Body.Sun, date, true)),
  );
  const lonRad = ((sun.ra - SiderealTime(date)) * Math.PI) / 12;
  const latRad = (sun.dec * Math.PI) / 180;
  const horizontal = Math.cos(latRad);
  const x = horizontal * Math.cos(lonRad);
  const y = horizontal * Math.sin(lonRad);
  const z = Math.sin(latRad);

  const solarLonDeg = Math.atan2(y, x) * RAD2DEG;
  const solarLatDeg = Math.asin(Math.max(-1, Math.min(1, z))) * RAD2DEG;

  return { x, y, z, solarLatDeg, solarLonDeg };
}
