import { describe, expect, it } from "vitest";
import { Body, Equator, Horizon, Observer } from "astronomy-engine";
import { earthSunDirection } from "../../lib/astronomy/earthLighting";
import { computeEarthRotationY } from "../../lib/astronomy/solarSystemPhysics";
import { resolveInitialObserverLocation } from "../../lib/astronomy/deviceRegion";

describe("Earth live illumination & rotation alignment", () => {
  const sites = [
    { name: "Banda Aceh", lat: 5.5483, lon: 95.3238 },
    { name: "Jakarta", lat: -6.2088, lon: 106.8456 },
    { name: "New Delhi", lat: 28.6139, lon: 77.209 },
    { name: "Kolkata", lat: 22.5726, lon: 88.3639 },
    { name: "opposite meridian", lat: -5.5483, lon: -84.6762 },
  ];

  for (const iso of ["2026-12-01T18:00:00+07:00", "2026-06-21T00:00:00Z"]) {
    it.each(sites)(`$name at ${iso} agrees with geometric horizon altitude`, ({ lat, lon }) => {
      const date = new Date(iso);
      const sun = earthSunDirection(date);
      const radians = Math.PI / 180;
      const latitude = lat * radians;
      const longitude = lon * radians;
      const sine =
        Math.cos(latitude) * (Math.cos(longitude) * sun.x + Math.sin(longitude) * sun.y) +
        Math.sin(latitude) * sun.z;
      const observer = new Observer(lat, lon, 0);
      const eq = Equator(Body.Sun, date, observer, true, true);
      const altitude = Horizon(date, observer, eq.ra, eq.dec).altitude;
      expect(Math.abs(Math.asin(sine) / radians - altitude)).toBeLessThan(0.003);
    });
  }

  it("returns subsolar latitude/longitude consistent with solstices and solar noon", () => {
    const juneSolsticeNoonGreenwich = new Date("2026-06-21T12:01:45Z");
    const sun = earthSunDirection(juneSolsticeNoonGreenwich);
    expect(sun.solarLatDeg).toBeGreaterThan(23.3);
    expect(sun.solarLatDeg).toBeLessThan(23.5);
    expect(Math.abs(sun.solarLonDeg)).toBeLessThan(0.5);

    const ry = computeEarthRotationY(juneSolsticeNoonGreenwich);
    expect(Number.isFinite(ry)).toBe(true);
  });

  it("resolves a valid initial observer location without throwing in headless/SSR environments", () => {
    const loc = resolveInitialObserverLocation("nonexistent_test_key");
    expect(typeof loc.latitude).toBe("number");
    expect(typeof loc.longitude).toBe("number");
    expect(loc.name.length).toBeGreaterThan(0);
  });
});
