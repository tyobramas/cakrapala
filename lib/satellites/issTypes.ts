import type { TleMetadata } from "@/lib/satellites/sgp4Precision";

export interface RealISSPayload {
  id: string;
  name: string;
  fullName: string;
  noradId: number;
  latitude: number;
  longitude: number;
  altitude: number; // km
  velocity: number; // km/h
  visibility: "sunlit" | "eclipsed" | string;
  footprint: number;
  timestamp: number;
  daynum: number;
  solar_lat: number;
  solar_lon: number;
  units: string;
  categoryLabel: string;
  agency: string;
  iconSvg: string;
  themeColor: string;
  orbitTrail: { lat: number; lon: number }[];
  futureOrbit: { lat: number; lon: number }[];
  tle: {
    line1: string;
    line2: string;
    source: "celestrak_live" | "fallback_tle";
  };
  keplerian: TleMetadata;
}
