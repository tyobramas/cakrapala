import { PRESET_CITIES, type ObserverLocation } from "./topocentricSky";

const IANA_REGION_ANCHORS: Record<
  string,
  { name: string; country: string; lat: number; lon: number; elev: number }
> = {
  "Asia/Jakarta": { name: "Jakarta", country: "Indonesia", lat: -6.2088, lon: 106.8456, elev: 10 },
  "Asia/Pontianak": { name: "Pontianak", country: "Indonesia", lat: -0.0263, lon: 109.3425, elev: 10 },
  "Asia/Makassar": { name: "Denpasar", country: "Indonesia", lat: -8.6705, lon: 115.2126, elev: 20 },
  "Asia/Jayapura": { name: "Jayapura", country: "Indonesia", lat: -2.5337, lon: 140.7181, elev: 25 },
  "Asia/Singapore": { name: "Singapore", country: "Singapore", lat: 1.3521, lon: 103.8198, elev: 15 },
  "Asia/Kuala_Lumpur": { name: "Kuala Lumpur", country: "Malaysia", lat: 3.139, lon: 101.6869, elev: 45 },
  "Asia/Bangkok": { name: "Bangkok", country: "Thailand", lat: 13.7563, lon: 100.5018, elev: 10 },
  "Asia/Manila": { name: "Manila", country: "Philippines", lat: 14.5995, lon: 120.9842, elev: 15 },
  "Asia/Tokyo": { name: "Tokyo", country: "Japan", lat: 35.6762, lon: 139.6503, elev: 40 },
  "Asia/Seoul": { name: "Seoul", country: "South Korea", lat: 37.5665, lon: 126.978, elev: 38 },
  "Asia/Shanghai": { name: "Shanghai", country: "China", lat: 31.2304, lon: 121.4737, elev: 12 },
  "Asia/Hong_Kong": { name: "Hong Kong", country: "China", lat: 22.3193, lon: 114.1694, elev: 30 },
  "Asia/Kolkata": { name: "New Delhi", country: "India", lat: 28.6139, lon: 77.209, elev: 216 },
  "Asia/Dubai": { name: "Dubai", country: "UAE", lat: 25.2048, lon: 55.2708, elev: 15 },
  "Asia/Riyadh": { name: "Riyadh", country: "Saudi Arabia", lat: 24.7136, lon: 46.6753, elev: 612 },
  "America/New_York": { name: "New York", country: "United States", lat: 40.7128, lon: -74.006, elev: 10 },
  "America/Detroit": { name: "Detroit", country: "United States", lat: 42.3314, lon: -83.0458, elev: 183 },
  "America/Chicago": { name: "Chicago", country: "United States", lat: 41.8781, lon: -87.6298, elev: 181 },
  "America/Denver": { name: "Denver", country: "United States", lat: 39.7392, lon: -104.9903, elev: 1609 },
  "America/Phoenix": { name: "Phoenix", country: "United States", lat: 33.4484, lon: -112.074, elev: 331 },
  "America/Los_Angeles": { name: "Los Angeles", country: "United States", lat: 34.0522, lon: -118.2437, elev: 89 },
  "America/Anchorage": { name: "Anchorage", country: "United States", lat: 61.2181, lon: -149.9003, elev: 31 },
  "Pacific/Honolulu": { name: "Honolulu", country: "United States", lat: 21.3069, lon: -157.8583, elev: 15 },
  "America/Toronto": { name: "Toronto", country: "Canada", lat: 43.6532, lon: -79.3832, elev: 76 },
  "America/Vancouver": { name: "Vancouver", country: "Canada", lat: 49.2827, lon: -123.1207, elev: 30 },
  "America/Mexico_City": { name: "Mexico City", country: "Mexico", lat: 19.4326, lon: -99.1332, elev: 2240 },
  "America/Sao_Paulo": { name: "São Paulo", country: "Brazil", lat: -23.5505, lon: -46.6333, elev: 760 },
  "America/Argentina/Buenos_Aires": { name: "Buenos Aires", country: "Argentina", lat: -34.6037, lon: -58.3816, elev: 25 },
  "America/Santiago": { name: "Santiago", country: "Chile", lat: -33.4489, lon: -70.6693, elev: 570 },
  "Europe/London": { name: "London", country: "United Kingdom", lat: 51.5072, lon: -0.1276, elev: 35 },
  "Europe/Paris": { name: "Paris", country: "France", lat: 48.8566, lon: 2.3522, elev: 35 },
  "Europe/Berlin": { name: "Berlin", country: "Germany", lat: 52.52, lon: 13.405, elev: 34 },
  "Europe/Madrid": { name: "Madrid", country: "Spain", lat: 40.4168, lon: -3.7038, elev: 657 },
  "Europe/Rome": { name: "Rome", country: "Italy", lat: 41.9028, lon: 12.4964, elev: 21 },
  "Europe/Amsterdam": { name: "Amsterdam", country: "Netherlands", lat: 52.3676, lon: 4.9041, elev: 5 },
  "Europe/Istanbul": { name: "Istanbul", country: "Turkey", lat: 41.0082, lon: 28.9784, elev: 39 },
  "Europe/Moscow": { name: "Moscow", country: "Russia", lat: 55.7558, lon: 37.6173, elev: 156 },
  "Africa/Cairo": { name: "Cairo", country: "Egypt", lat: 30.0444, lon: 31.2357, elev: 23 },
  "Africa/Johannesburg": { name: "Johannesburg", country: "South Africa", lat: -26.2041, lon: 28.0473, elev: 1753 },
  "Australia/Sydney": { name: "Sydney", country: "Australia", lat: -33.8688, lon: 151.2093, elev: 40 },
  "Australia/Melbourne": { name: "Melbourne", country: "Australia", lat: -37.8136, lon: 144.9631, elev: 31 },
  "Australia/Perth": { name: "Perth", country: "Australia", lat: -31.9505, lon: 115.8605, elev: 20 },
  "Pacific/Auckland": { name: "Auckland", country: "New Zealand", lat: -36.8509, lon: 174.7645, elev: 25 },
};

/**
 * Resolves an immediate, zero-permission observer region from `localStorage` or
 * the device's active IANA timezone (e.g. `America/New_York` -> United States,
 * `Asia/Jakarta` -> Indonesia) so Earth faces the user's real country on frame 0.
 */
export function resolveInitialObserverLocation(storageKey: string): ObserverLocation {
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as ObserverLocation;
        if (
          parsed &&
          typeof parsed.latitude === "number" &&
          typeof parsed.longitude === "number" &&
          parsed.name
        ) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }

    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const offsetHours = -new Date().getTimezoneOffset() / 60;
      if (tz && IANA_REGION_ANCHORS[tz]) {
        const a = IANA_REGION_ANCHORS[tz];
        return {
          name: a.name,
          country: a.country,
          latitude: a.lat,
          longitude: a.lon,
          timezoneOffsetHours: offsetHours,
          timeZone: tz,
          elevationMeters: a.elev,
          elevationSource: "preset",
        };
      }

      if (tz) {
        const cityLabel = tz.split("/").pop()?.replace(/_/g, " ") || "Local Sector";
        const regionPrefix = tz.split("/")[0] || "";
        const estLon = Math.max(-180, Math.min(180, offsetHours * 15));
        const estLat =
          regionPrefix === "America"
            ? 34
            : regionPrefix === "Europe"
              ? 48
              : regionPrefix === "Australia"
                ? -30
                : regionPrefix === "Africa"
                  ? 4
                  : 0;
        return {
          name: cityLabel,
          country: regionPrefix || "Local Timezone",
          latitude: estLat,
          longitude: estLon,
          timezoneOffsetHours: offsetHours,
          timeZone: tz,
          elevationMeters: 20,
          elevationSource: "preset",
        };
      }
    } catch {
      // Fall through to default preset
    }
  }

  return PRESET_CITIES[0];
}
