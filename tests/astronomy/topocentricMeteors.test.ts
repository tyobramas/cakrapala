import { describe, it, expect } from "vitest";
import {
  computeSolarLongitudeJ2000Deg,
  computeTopocentricMeteorShowers,
  estimateMeteorLimitingMag,
  isSolarLongitudeInWindow,
  OFFICIAL_IMO_METEOR_SHOWERS,
  solveSolarLongitudeDate,
} from "@/lib/astronomy/topocentricMeteors";
import {
  parseCneosFireballPayload,
  projectCneosFireballTopocentric,
  type CneosFireballApiResponse,
} from "@/lib/astronomy/cneosFireballs";
import type { ObserverLocation } from "@/lib/astronomy/topocentricSky";

const JAKARTA: ObserverLocation = {
  name: "Jakarta",
  country: "Indonesia",
  latitude: -6.2088,
  longitude: 106.8456,
  elevationMeters: 8,
  timezoneOffsetHours: 7,
};

describe("Observatory-Grade Meteor Shower Ephemeris (IAU MDC & IMO 2026)", () => {
  it("contains all 37 official IAU-numbered visual meteor showers with valid parameters", () => {
    expect(OFFICIAL_IMO_METEOR_SHOWERS.length).toBe(37);
    const codes = new Set(OFFICIAL_IMO_METEOR_SHOWERS.map((s) => s.code));
    expect(codes.size).toBe(37);
    for (const s of OFFICIAL_IMO_METEOR_SHOWERS) {
      expect(s.iauNumber).toBeGreaterThan(0);
      expect(s.peakSolarLonDeg).toBeGreaterThanOrEqual(0);
      expect(s.peakSolarLonDeg).toBeLessThan(360);
      expect(s.velocityKmS).toBeGreaterThanOrEqual(11);
      expect(s.velocityKmS).toBeLessThanOrEqual(73);
      expect(s.popIndexR).toBeGreaterThanOrEqual(1.8);
      expect(s.zhrMax).toBeGreaterThan(0);
    }
  });

  it("matches official IMO 2026 Table 5 peak dates from J2000 solar longitude (zero hardcode)", () => {
    // Quadrantids λ☉ = 283.15° -> Jan 03, 2026
    const quaPeak = solveSolarLongitudeDate(283.15, new Date("2026-01-01T00:00:00Z"));
    expect(quaPeak.getUTCFullYear()).toBe(2026);
    expect(quaPeak.getUTCMonth()).toBe(0); // January
    expect(quaPeak.getUTCDate()).toBe(3);

    // April Lyrids λ☉ = 32.32° -> Apr 22, 2026
    const lyrPeak = solveSolarLongitudeDate(32.32, new Date("2026-04-15T00:00:00Z"));
    expect(lyrPeak.getUTCMonth()).toBe(3); // April
    expect(lyrPeak.getUTCDate()).toBe(22);

    // Perseids λ☉ = 140.0° -> Aug 13, 2026 (IMO: Aug 12/13)
    const perPeak = solveSolarLongitudeDate(140.0, new Date("2026-08-10T00:00:00Z"));
    expect(perPeak.getUTCMonth()).toBe(7); // August
    expect([12, 13]).toContain(perPeak.getUTCDate());

    // Geminids λ☉ = 262.2° -> Dec 14, 2026
    const gemPeak = solveSolarLongitudeDate(262.2, new Date("2026-12-10T00:00:00Z"));
    expect(gemPeak.getUTCMonth()).toBe(11); // December
    expect(gemPeak.getUTCDate()).toBe(14);

    // Works accurately in distant future epochs too (e.g. 2061 Geminids!)
    const gem2061 = solveSolarLongitudeDate(262.2, new Date("2061-12-10T00:00:00Z"));
    expect(gem2061.getUTCFullYear()).toBe(2061);
    expect(gem2061.getUTCMonth()).toBe(11);
    expect(Math.abs(computeSolarLongitudeJ2000Deg(gem2061) - 262.2)).toBeLessThan(0.01);
  });

  it("correctly handles 360° -> 0° wrap-around solar longitude windows (Quadrantids)", () => {
    expect(isSolarLongitudeInWindow(355, 350, 10)).toBe(true);
    expect(isSolarLongitudeInWindow(5, 350, 10)).toBe(true);
    expect(isSolarLongitudeInWindow(180, 350, 10)).toBe(false);
  });

  it("predicts Geminids peak on Dec 14, 2026 pre-dawn over Jakarta with realistic local HR", () => {
    // Dec 14, 2026 02:00 WIB = Dec 13, 2026 19:00 UTC (dark moonless night in Jakarta)
    const date = new Date("2026-12-13T19:00:00Z");
    const active = computeTopocentricMeteorShowers(date, JAKARTA);
    const gem = active.find((s) => s.code === "GEM");

    expect(gem).toBeDefined();
    expect(gem!.status).toBe("peak");
    expect(gem!.altDeg).toBeGreaterThan(40); // Gemini culminates high over Jakarta (~50°)
    expect(gem!.predictedZhrNow).toBeGreaterThan(80);
    expect(gem!.predictedHourlyRate).toBeGreaterThan(30);
    expect(gem!.predictedHourlyRate).toBeLessThanOrEqual(gem!.predictedZhrNow);
    // Perseids should NOT be active in December
    expect(active.find((s) => s.code === "PER")).toBeUndefined();
  });

  it("predicts zero visible local rate in daylight and degrades rate realistically under Full Moon", () => {
    // Midday in Jakarta on Dec 14, 2026 (05:00 UTC = 12:00 WIB)
    const noon = new Date("2026-12-14T05:00:00Z");
    const gemNoon = computeTopocentricMeteorShowers(noon, JAKARTA).find((s) => s.code === "GEM");
    expect(gemNoon).toBeDefined();
    expect(gemNoon!.predictedHourlyRate).toBe(0);
    expect(gemNoon!.visibilityLabel).toContain("Daylight");

    // Dark night vs high Full Moon limiting magnitude
    const darkLm = estimateMeteorLimitingMag(-30, -20, 0.0);
    const fullMoonLm = estimateMeteorLimitingMag(-30, 75, 1.0);
    expect(darkLm).toBeCloseTo(6.0, 1);
    expect(fullMoonLm).toBeLessThan(4.2);
  });

  it("applies IMO Table 6 radiant drift across the Perseids activity window", () => {
    const early = computeTopocentricMeteorShowers(new Date("2026-07-25T18:00:00Z"), JAKARTA).find(
      (s) => s.code === "PER",
    );
    const peak = computeTopocentricMeteorShowers(new Date("2026-08-13T18:00:00Z"), JAKARTA).find(
      (s) => s.code === "PER",
    );
    expect(early).toBeDefined();
    expect(peak).toBeDefined();
    // Perseids radiant drifts Eastward (+1.39°/deg λ☉) from ~22° on Jul 25 to ~48° on Aug 13
    expect(early!.raDeg).toBeLessThan(30);
    expect(peak!.raDeg).toBeGreaterThan(45);
    expect(peak!.raDeg).toBeLessThan(52);
  });
});

describe("NASA JPL CNEOS Fireball Parser & 3D Topocentric Projection", () => {
  const SAMPLE_PAYLOAD: CneosFireballApiResponse = {
    signature: { version: "1.2", source: "NASA/JPL Fireball Data API" },
    count: "2",
    fields: ["date", "energy", "impact-e", "lat", "lat-dir", "lon", "lon-dir", "alt", "vel"],
    data: [
      ["2026-10-04 03:14:45", "5.4", "0.18", "41.8", "S", "173.1", "W", "26.9", "13.8"],
      ["2026-09-11 01:12:11", "24.6", "0.67", "54.4", "N", "100.1", "W", "38.0", null],
    ],
  };

  it("parses official NASA CNEOS JSON fields with exact signed coordinates", () => {
    const events = parseCneosFireballPayload(SAMPLE_PAYLOAD);
    expect(events).toHaveLength(2);
    expect(events[0].latitude).toBeCloseTo(-41.8, 3);
    expect(events[0].longitude).toBeCloseTo(-173.1, 3);
    expect(events[0].altitudeKm).toBeCloseTo(26.9, 2);
    expect(events[0].velocityKmS).toBeCloseTo(13.8, 2);
    expect(events[0].impactEnergyKt).toBeCloseTo(0.18, 3);
    expect(events[1].velocityKmS).toBeNull();
  });

  it("projects an overhead airburst at +90° Zenith and distant airburst below horizon", () => {
    const overhead = projectCneosFireballTopocentric(
      {
        id: "cneos-test-overhead",
        dateUtcIso: "2026-10-04T03:14:45.000Z",
        dateLabel: "2026-10-04 03:14:45",
        latitude: JAKARTA.latitude,
        longitude: JAKARTA.longitude,
        altitudeKm: 35,
        velocityKmS: 18,
        radiatedEnergy10e10J: 10,
        impactEnergyKt: 0.3,
      },
      JAKARTA,
      new Date("2026-10-04T03:14:45.000Z"),
    );
    expect(overhead.altDeg).toBeGreaterThan(89.5);
    expect(overhead.groundDistanceKm).toBeLessThan(0.1);
    expect(overhead.isLineOfSight).toBe(true);

    // Burst 1° due North (~111 km away) at 35 km altitude -> Azimuth ~0°, positive elevation ~17°
    const northBurst = projectCneosFireballTopocentric(
      {
        id: "cneos-test-north",
        dateUtcIso: "2026-10-04T03:14:45.000Z",
        dateLabel: "2026-10-04 03:14:45",
        latitude: JAKARTA.latitude + 1.0,
        longitude: JAKARTA.longitude,
        altitudeKm: 35,
        velocityKmS: 20,
        radiatedEnergy10e10J: 10,
        impactEnergyKt: 0.3,
      },
      JAKARTA,
      new Date("2026-10-04T03:14:45.000Z"),
    );
    expect(northBurst.azDeg < 1 || northBurst.azDeg > 359).toBe(true);
    expect(northBurst.altDeg).toBeGreaterThan(15);
    expect(northBurst.altDeg).toBeLessThan(20);
    expect(northBurst.isLineOfSight).toBe(true);
  });
});
