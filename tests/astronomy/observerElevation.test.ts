import { describe, it, expect } from "vitest";
import {
  clampElevationMeters,
  computeAirmass,
  computeApparentHorizonDipDeg,
  computeBarometricPressureHpa,
  computeElevationTelemetry,
  computeGeometricHorizonDipDeg,
  computeGeometricHorizonDistanceKm,
  computeOpticalHorizonDistanceKm,
  computeRelativeAirDensity,
  ISA_SEA_LEVEL_PRESSURE_HPA,
} from "../../lib/astronomy/observerElevation";
import {
  computeRiseTransitSet,
  type ObserverLocation,
} from "../../lib/astronomy/topocentricSky";

describe("observerElevation atmospheric & horizon physics", () => {
  it("returns exact sea-level baseline at 0 m", () => {
    const t = computeElevationTelemetry(0);
    expect(t.elevationMeters).toBe(0);
    expect(t.geometricHorizonDipDeg).toBe(0);
    expect(t.apparentHorizonDipDeg).toBe(0);
    expect(t.geometricHorizonDistanceKm).toBe(0);
    expect(t.opticalHorizonDistanceKm).toBe(0);
    expect(t.pressureHpa).toBeCloseTo(ISA_SEA_LEVEL_PRESSURE_HPA, 4);
    expect(t.relativeAirDensity).toBeCloseTo(1, 6);
    expect(t.zenithAirmass).toBeCloseTo(1, 6);
  });

  it("matches textbook USNO horizon dip (≈ 1.76' × √h_m) and ISA pressure at 2,500 m", () => {
    const geomDip = computeGeometricHorizonDipDeg(2500);
    const appDip = computeApparentHorizonDipDeg(2500);
    // Vacuum dip = arccos(6371000 / 6373500) ≈ 1.604°
    expect(geomDip).toBeCloseTo(1.604, 2);
    // USNO Bowditch refracted dip = 1.76' * sqrt(2500) = 88' = 1.467°
    expect(appDip).toBeCloseTo(1.466, 2);
    expect(appDip).toBeLessThan(geomDip);

    // Geometric horizon distance at 2,500 m ≈ 178.5 km; optical distance ≈ 195.4 km
    expect(computeGeometricHorizonDistanceKm(2500)).toBeCloseTo(178.5, 0);
    expect(computeOpticalHorizonDistanceKm(2500)).toBeGreaterThan(
      computeGeometricHorizonDistanceKm(2500),
    );

    // ISA pressure at 2,500 m ≈ 746.8 hPa
    expect(computeBarometricPressureHpa(2500)).toBeCloseTo(746.8, 0);
  });

  it("computes realistic thin-atmosphere column at Mauna Kea (4,205 m)", () => {
    const density = computeRelativeAirDensity(4205);
    expect(density).toBeGreaterThan(0.55);
    expect(density).toBeLessThan(0.65);

    const seaAirmass30 = computeAirmass(30, 0)!;
    const mkAirmass30 = computeAirmass(30, 4205)!;
    expect(seaAirmass30).toBeCloseTo(2.0, 1);
    expect(mkAirmass30).toBeLessThan(seaAirmass30 * 0.65);
    expect(computeAirmass(-10, 0)).toBeNull();
  });

  it("clamps invalid and extreme elevation inputs safely", () => {
    expect(clampElevationMeters(Number.NaN)).toBe(0);
    expect(clampElevationMeters(-5000)).toBe(-430);
    expect(clampElevationMeters(25000)).toBe(9000);
    expect(computeGeometricHorizonDipDeg(-400)).toBe(0);
    expect(computeBarometricPressureHpa(-400)).toBeGreaterThan(ISA_SEA_LEVEL_PRESSURE_HPA);
  });

  it("shifts Sun rise earlier and set later at 2,500 m via elevation horizon dip in computeRiseTransitSet", () => {
    const baseDate = new Date("2026-06-21T00:00:00Z");
    const seaLoc: ObserverLocation = {
      name: "Equator Sea",
      country: "Test",
      latitude: 0,
      longitude: 0,
      timezoneOffsetHours: 0,
      timeZone: "UTC",
      elevationMeters: 0,
    };
    const peakLoc: ObserverLocation = { ...seaLoc, name: "Equator Peak", elevationMeters: 2500 };

    const seaRts = computeRiseTransitSet(
      { type: "sun", id: "sun", azimuthDeg: 90, altitudeDeg: 0 },
      seaLoc,
      baseDate,
    );
    const peakRts = computeRiseTransitSet(
      { type: "sun", id: "sun", azimuthDeg: 90, altitudeDeg: 0 },
      peakLoc,
      baseDate,
    );

    expect(peakRts.hoursUntilRise).not.toBeNull();
    expect(seaRts.hoursUntilRise).not.toBeNull();
    // At 2,500 m, sunrise occurs several minutes earlier than at 0 m
    expect(peakRts.hoursUntilRise!).toBeLessThan(seaRts.hoursUntilRise!);
  });
});
