"use client";

/**
 * SkyObservatoryContainer — Full-Viewport Precision IAU Celestial Sky Observatory.
 * Location resolution priority (zero New York bias on GPS-less devices like Meta Quest):
 *   1. Explicit user-selected location persisted in localStorage
 *   2. Instant device IANA timezone anchor (`resolveInitialObserverLocation`) on frame 0
 *   3. Automatic live GPS (Capacitor native Geolocation or browser Geolocation)
 *   4. Automatic IP geolocation (`/api/geocode/ip` on Vercel Edge) when GPS is unavailable/denied
 */

import { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { type ObserverLocation } from "@/lib/astronomy/topocentricSky";
import { resolveInitialObserverLocation } from "@/lib/astronomy/deviceRegion";
import { getCurrentPositionCrossPlatform } from "@/lib/mobile/nativeBridge";
import ObservatoryLoader from "@/components/ui/ObservatoryLoader";

const STORAGE_KEY = "cakrapala_sky_location_v3";

const GroundSkyScene = dynamic(() => import("./GroundSkyScene"), {
  ssr: false,
  loading: () => (
    <ObservatoryLoader
      variant="fullscreen"
      title="CAKRAPALA"
      subtitle="Aligning IAU celestial sphere"
    />
  ),
});

export default function SkyObservatoryContainer() {
  const [location, setLocation] = useState<ObserverLocation>(() =>
    resolveInitialObserverLocation(STORAGE_KEY),
  );

  useEffect(() => {
    let active = true;

    const resolveFromIp = async () => {
      try {
        const res = await fetch("/api/geocode/ip", { cache: "no-store" });
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          ok?: boolean;
          city?: string;
          country?: string;
          latitude?: number;
          longitude?: number;
          timeZone?: string;
        };
        if (
          data.ok &&
          typeof data.latitude === "number" &&
          typeof data.longitude === "number" &&
          active
        ) {
          const offsetHours = -new Date().getTimezoneOffset() / 60;
          setLocation((prev) =>
            prev.elevationSource === "gps" || prev.country === "Current GPS"
              ? prev
              : {
                  name: data.city || "Local Observatory",
                  country: data.country || "IP Region",
                  latitude: data.latitude!,
                  longitude: data.longitude!,
                  timezoneOffsetHours: offsetHours,
                  timeZone:
                    data.timeZone ||
                    Intl.DateTimeFormat().resolvedOptions().timeZone ||
                    undefined,
                  elevationMeters: 20,
                  elevationSource: "preset",
                },
          );
        }
      } catch {
        // Keep IANA timezone-matched location cleanly
      }
    };

    const resolveInitialLocation = () => {
      // 1. Respect explicit user-chosen location saved previously
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as ObserverLocation;
          if (
            parsed &&
            typeof parsed.latitude === "number" &&
            typeof parsed.longitude === "number" &&
            parsed.name
          ) {
            if (active) setLocation(parsed);
            return;
          }
        }
      } catch {
        // Ignore storage errors
      }

      // 2. Immediately anchor to device's real IANA timezone (e.g. Asia/Jakarta -> Jakarta)
      if (active) {
        setLocation(resolveInitialObserverLocation(STORAGE_KEY));
      }

      // 3. Immediately refine via Vercel Edge IP geolocation (<200ms on Meta Quest / Wi-Fi devices),
      //    while live hardware GPS (below) automatically supersedes IP geo whenever available.
      void resolveFromIp();

      // 4. Try automatic live GPS; on GPS-less devices (Meta Quest / Desktop), IP geo + IANA stay active
      void getCurrentPositionCrossPlatform({ timeoutMs: 6500, maximumAgeMs: 120000 })
        .then(async (coords) => {
          if (!active) return;
          const lat = Math.round(coords.latitude * 10000) / 10000;
          const lon = Math.round(coords.longitude * 10000) / 10000;
          const hasGpsAlt =
            typeof coords.altitude === "number" && Number.isFinite(coords.altitude);
          const elev = hasGpsAlt ? Math.round(coords.altitude as number) : 10;
          const browserTz =
            Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
          const offsetHours = -new Date().getTimezoneOffset() / 60;

          const baseLoc: ObserverLocation = {
            name: "My Location",
            country: "Current GPS",
            latitude: lat,
            longitude: lon,
            timezoneOffsetHours: offsetHours,
            timeZone: browserTz,
            elevationMeters: elev,
            elevationSource: hasGpsAlt ? "gps" : "preset",
          };

          if (active) setLocation(baseLoc);

          // Best-effort reverse geocode to show human-readable city name (safe when offline)
          try {
            const res = await fetch(
              `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`,
            );
            if (!res.ok || !active) return;
            const geo = (await res.json()) as {
              city?: string;
              locality?: string;
              principalSubdivision?: string;
              countryName?: string;
            };
            const resolvedName =
              geo.city || geo.locality || geo.principalSubdivision || "My Location";
            const resolvedCountry = geo.countryName || "Current GPS";
            if (active) {
              setLocation({
                ...baseLoc,
                name: resolvedName,
                country: resolvedCountry,
              });
            }
          } catch {
            // Keep "My Location" with exact GPS coordinates, altitude & real timezone
          }
        })
        .catch(() => {
          // GPS unavailable/denied (common on Meta Quest & desktops) -> refine with real IP city geolocation
          void resolveFromIp();
        });
    };

    queueMicrotask(resolveInitialLocation);

    return () => {
      active = false;
    };
  }, []);

  const handleSelectLocation = useCallback((loc: ObserverLocation) => {
    setLocation(loc);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(loc));
    } catch {
      // Ignore storage errors
    }
  }, []);

  return (
    <div className="h-[100dvh] w-screen overflow-hidden bg-[#01030a]">
      <GroundSkyScene
        location={location}
        onSelectLocation={handleSelectLocation}
      />
    </div>
  );
}
