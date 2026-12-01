import { describe, it, expect } from "vitest";
import * as Astronomy from "astronomy-engine";
import {
  computeExactLunarAgeDays,
  computeMoonObservingReport,
  getMoonPhaseName,
} from "../../lib/astronomy/moonObserving";
import type { ObserverLocation } from "../../lib/astronomy/topocentricSky";

const BOSSCHA_LEMBANG: ObserverLocation = {
  name: "Bandung (Bosscha Lembang)",
  country: "Indonesia",
  latitude: -6.8246,
  longitude: 107.6159,
  timezoneOffsetHours: 7,
  timeZone: "Asia/Jakarta",
  elevationMeters: 1310,
};

const REYKJAVIK: ObserverLocation = {
  name: "Reykjavik",
  country: "Iceland",
  latitude: 64.1466,
  longitude: -21.9426,
  timezoneOffsetHours: 0,
  timeZone: "Atlantic/Reykjavik",
  elevationMeters: 15,
};

describe("moonObserving offline lunar ephemeris & dark window engine", () => {
  it("classifies canonical lunar phase names cleanly around primary syzygies", () => {
    expect(getMoonPhaseName(0)).toBe("New Moon");
    expect(getMoonPhaseName(355)).toBe("New Moon");
    expect(getMoonPhaseName(45)).toBe("Waxing Crescent");
    expect(getMoonPhaseName(90)).toBe("First Quarter");
    expect(getMoonPhaseName(135)).toBe("Waxing Gibbous");
    expect(getMoonPhaseName(180)).toBe("Full Moon");
    expect(getMoonPhaseName(225)).toBe("Waning Gibbous");
    expect(getMoonPhaseName(270)).toBe("Last Quarter");
    expect(getMoonPhaseName(315)).toBe("Waning Crescent");
  });

  it("reports Optimal Dark and full-night Moonless Dark Window around astronomical New Moon", () => {
    const newMoon = Astronomy.SearchMoonPhase(0, new Date("2026-06-01T00:00:00Z"), 40)!.date;
    const report = computeMoonObservingReport(newMoon, BOSSCHA_LEMBANG);

    expect(report.phaseName).toBe("New Moon");
    expect(report.illuminationPct).toBeLessThan(1.5);
    expect(report.lunarAgeDays).toBeLessThan(0.1);
    expect(report.nightStatus).toBe("normal");
    expect(report.astronomicalNight).not.toBeNull();
    expect(report.totalMoonlessHours).toBeGreaterThan(8);
    expect(report.darknessRating).toBe("Optimal Dark");

    // Physical topocentric surface-to-Moon distance (perigee zenith ~350,000 km to apogee nadir ~413,100 km)
    expect(report.distanceKm).toBeGreaterThan(349_000);
    expect(report.distanceKm).toBeLessThan(414_000);
    expect(report.angularDiameterArcmin).toBeGreaterThan(28.8);
    expect(report.angularDiameterArcmin).toBeLessThan(34.5);
  });

  it("reports Moonlit Night with near-zero moonless hours on Full Moon night", () => {
    const fullMoon = Astronomy.SearchMoonPhase(180, new Date("2026-06-01T00:00:00Z"), 40)!.date;
    const report = computeMoonObservingReport(fullMoon, BOSSCHA_LEMBANG);

    expect(report.phaseName).toBe("Full Moon");
    expect(report.illuminationPct).toBeGreaterThan(98.5);
    expect(report.lunarAgeDays).toBeGreaterThan(13.5);
    expect(report.lunarAgeDays).toBeLessThan(16.0);
    expect(report.totalMoonlessHours).toBeLessThan(1.0);
    expect(report.darknessRating).toBe("Moonlit Night");
  });

  it("finds a real multi-hour Moonless Dark Window during First Quarter night", () => {
    const q1 = Astronomy.SearchMoonPhase(90, new Date("2026-06-01T00:00:00Z"), 40)!.date;
    const report = computeMoonObservingReport(q1, BOSSCHA_LEMBANG);

    expect(report.phaseName).toBe("First Quarter");
    expect(report.astronomicalNight).not.toBeNull();
    expect(report.moonlessWindows.length).toBeGreaterThanOrEqual(1);
    expect(report.totalMoonlessHours).toBeGreaterThan(3.5);
    expect(report.totalMoonlessHours).toBeLessThan(report.astronomicalNight!.durationHours);
    expect(report.nextFullMoon).not.toBeNull();
    expect(report.nextNewMoon).not.toBeNull();
  });

  it("computes exact lunar age monotonically across a synodic cycle", () => {
    const nm = Astronomy.SearchMoonPhase(0, new Date("2026-07-01T00:00:00Z"), 40)!.date;
    const ageAtNew = computeExactLunarAgeDays(new Date(nm.getTime() + 60_000));
    const agePlus10 = computeExactLunarAgeDays(new Date(nm.getTime() + 10 * 86_400_000));
    expect(ageAtNew).toBeCloseTo(0, 2);
    expect(agePlus10).toBeCloseTo(10, 2);
  });

  it("handles high-latitude polar summer (Reykjavik June solstice) cleanly without crashing", () => {
    const solstice = new Date("2026-06-21T12:00:00Z");
    const report = computeMoonObservingReport(solstice, REYKJAVIK);

    expect(report.nightStatus).toBe("no_astronomical_night");
    expect(report.astronomicalNight).toBeNull();
    expect(report.moonlessWindows).toEqual([]);
    expect(report.totalMoonlessHours).toBe(0);
    expect(report.darknessRating).toBe("No Astro Night");
  });
});
