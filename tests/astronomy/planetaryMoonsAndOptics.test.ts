import { describe, it, expect } from "vitest";
import {
  computeJupiterGalileanMoons,
  computeSaturnRingGeometry,
  HORIZONS_PLANET_MOONS,
  parseHorizonsObserverMoonCsv,
} from "@/lib/astronomy/planetaryMoons";
import {
  computeOpticalSensorFovDeg,
  EYEPIECE_OPTICAL_PRESETS,
  projectAngularSpanPx,
} from "@/lib/astronomy/eyepieceFov";
import {
  computeSelectedSatellitePassArc,
  isEciPositionSunlit,
} from "@/lib/astronomy/topocentricSatellites";
import { computeInterBodyDistance } from "@/lib/astronomy/solarSystemPhysics";
import type { ObserverLocation } from "@/lib/astronomy/topocentricSky";

const JAKARTA: ObserverLocation = {
  name: "Jakarta",
  country: "Indonesia",
  latitude: -6.2088,
  longitude: 106.8456,
  elevationMeters: 8,
  timezoneOffsetHours: 7,
};

describe("Planetary Natural Satellites & Saturn Ring Tilt", () => {
  it("computes all 4 Galilean moons offline within physically accurate arcminute bounds", () => {
    const moons = computeJupiterGalileanMoons(new Date("2026-12-01T18:00:00Z"), JAKARTA);
    expect(moons).toHaveLength(4);
    expect(moons.map((m) => m.name)).toEqual(["Io", "Europa", "Ganymede", "Callisto"]);
    for (const m of moons) {
      expect(m.separationArcmin).toBeGreaterThanOrEqual(0);
      expect(m.separationArcmin).toBeLessThan(12); // Callisto max elongation < 11 arcmin
      expect(Number.isFinite(m.azDeg)).toBe(true);
      expect(Number.isFinite(m.altDeg)).toBe(true);
    }
  });

  it("computes Saturn apparent ring plane opening angle B accurately (-27°..+27°)", () => {
    // 2026 vs 2032: Saturn rings widen significantly toward 2032 (~20°+)
    const ring2026 = computeSaturnRingGeometry(new Date("2026-12-01T00:00:00Z"));
    const ring2032 = computeSaturnRingGeometry(new Date("2032-08-01T00:00:00Z"));
    expect(Math.abs(ring2026.ringTiltDeg)).toBeLessThanOrEqual(27.5);
    expect(Math.abs(ring2032.ringTiltDeg)).toBeGreaterThan(18);
    expect(ring2026.majorDiameterArcsec).toBeGreaterThan(30);
    expect(ring2026.majorDiameterArcsec).toBeLessThan(50);
  });

  it("parses official NASA/JPL Horizons OBSERVER CSV output for Titan", () => {
    const sampleCsv = `
*******************************************************************************
$$SOE
2026-Dec-01 00:00, , , 23.45123, -5.81234, 8.62, 11.4,
$$EOE
`;
    const parsed = parseHorizonsObserverMoonCsv(sampleCsv, HORIZONS_PLANET_MOONS.saturn[0]);
    expect(parsed).not.toBeNull();
    expect(parsed!.name).toBe("Titan");
    expect(parsed!.raDeg).toBeCloseTo(23.45123, 4);
    expect(parsed!.decDeg).toBeCloseTo(-5.81234, 4);
    expect(parsed!.mag).toBeCloseTo(8.62, 2);
  });
});

describe("Eyepiece Optical Framing & Projection", () => {
  it("computes rectilinear sensor FOV and proportional screen pixel diameters", () => {
    // Full-frame 36mm lens at 50mm ~ 39.6°
    const fov = computeOpticalSensorFovDeg(36, 50);
    expect(fov).toBeCloseTo(39.6, 1);

    // Matching camera FOV = 10° and reticle FOV = 5° occupies ~50% of screen height
    const px = projectAngularSpanPx(5, 10, 1000);
    expect(px).toBeGreaterThan(490);
    expect(px).toBeLessThan(510);
    expect(EYEPIECE_OPTICAL_PRESETS.length).toBeGreaterThanOrEqual(5);
  });
});

describe("On-Click Full SGP4 Satellite Arc & ECI Earth Umbra Shadow", () => {
  it("evaluates ECI cylindrical Earth shadow geometry accurately", () => {
    const sunDir = { x: 1, y: 0, z: 0 };
    // Sunlit side (+X)
    expect(isEciPositionSunlit({ x: 6800, y: 0, z: 0 }, sunDir)).toBe(true);
    // Directly behind Earth (-X, |y,z| < 6371 km) -> Eclipse!
    expect(isEciPositionSunlit({ x: -6800, y: 500, z: 500 }, sunDir)).toBe(false);
    // Behind Earth radially outside cylinder (|y| > 6371 km) -> Still Sunlit!
    expect(isEciPositionSunlit({ x: -6800, y: 6600, z: 0 }, sunDir)).toBe(true);
  });

  it("computes complete AOS->Peak->LOS SGP4 pass arc for ISS (NORAD 25544)", () => {
    const arc = computeSelectedSatellitePassArc(
      25544,
      new Date("2026-12-01T09:00:00Z"),
      JAKARTA.latitude,
      JAKARTA.longitude,
      JAKARTA.elevationMeters,
    );
    expect(arc).not.toBeNull();
    expect(arc!.noradId).toBe(25544);
    expect(arc!.points.length).toBeGreaterThan(5);
    expect(arc!.maxAltDeg).toBeGreaterThan(0.4);
  });
});

describe("Solar System Real Inter-Body Distance & Radio Light-Time", () => {
  it("computes exact 1 AU Sun-Earth radio light time (~499s / 8m 19s)", () => {
    const res = computeInterBodyDistance("sun", "earth", new Date("2026-04-03T00:00:00Z"));
    expect(res).not.toBeNull();
    expect(res!.distanceAu).toBeCloseTo(1.0, 2);
    expect(res!.lightTimeSec).toBeGreaterThan(490);
    expect(res!.lightTimeSec).toBeLessThan(508);
    expect(res!.lightTimeFormatted).toMatch(/^8m /);
  });
});
