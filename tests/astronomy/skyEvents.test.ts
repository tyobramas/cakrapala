import { describe, expect, it } from "vitest";
import {
  computeLocalSolarMilestones,
  computeNextEclipses,
} from "@/lib/astronomy/skyEvents";
import type { ObserverLocation } from "@/lib/astronomy/topocentricSky";

const JAKARTA: ObserverLocation = {
  name: "Jakarta",
  country: "Indonesia",
  latitude: -6.2088,
  longitude: 106.8456,
  timezoneOffsetHours: 7,
  timeZone: "Asia/Jakarta",
  elevationMeters: 10,
};

describe("skyEvents real-time astronomy-engine solver", () => {
  it("computes chronological local night milestones for Jakarta without hardcoding", () => {
    const date = new Date("2026-11-30T10:00:00Z");
    const milestones = computeLocalSolarMilestones(date, JAKARTA);

    expect(milestones.length).toBe(5);
    expect(milestones.map((m) => m.id)).toEqual([
      "sunset",
      "astro_dusk",
      "midnight",
      "astro_dawn",
      "sunrise",
    ]);

    // Strictly chronological through the night
    for (let i = 1; i < milestones.length; i++) {
      expect(milestones[i].date.getTime()).toBeGreaterThan(
        milestones[i - 1].date.getTime(),
      );
    }
  });

  it("dynamically computes upcoming real Solar and Lunar eclipses after any reference date", () => {
    const ref = new Date("2026-11-30T00:00:00Z");
    const eclipses = computeNextEclipses(ref);

    expect(eclipses.length).toBe(2);
    const solar = eclipses.find((e) => e.type === "solar");
    const lunar = eclipses.find((e) => e.type === "lunar");

    expect(solar).toBeDefined();
    expect(lunar).toBeDefined();
    expect(solar!.peakDate.getTime()).toBeGreaterThan(ref.getTime());
    expect(lunar!.peakDate.getTime()).toBeGreaterThan(ref.getTime());
    expect(solar!.peakCoords).toBeDefined();
    expect(Math.abs(solar!.peakCoords!.latitude)).toBeLessThanOrEqual(90);
    expect(Math.abs(solar!.peakCoords!.longitude)).toBeLessThanOrEqual(180);
  });
});
