import { describe, expect, it } from "vitest";
import {
  buildEsriWorldImageryTileUrl,
  computeCloudFadeForAltitude,
  computeIdealTileZoom,
  earthVec3ToLatLon,
  latLonToEarthVec3,
  lonLatToTileXY,
  tileXYToLonLatBounds,
} from "@/lib/earth/hdEarthTiles";

describe("HD Earth Multi-Resolution Tile Engine (WGS-84 / EPSG:3857)", () => {
  it("matches exact Three.js Earth-Fixed SphereGeometry frame & roundtrips coordinates", () => {
    const samples = [
      { name: "Prime Meridian", lat: 0, lon: 0 },
      { name: "Jakarta", lat: -6.2088, lon: 106.8456 },
      { name: "New York", lat: 40.7128, lon: -74.006 },
      { name: "Tokyo", lat: 35.6762, lon: 139.6503 },
      { name: "Ushuaia", lat: -54.8019, lon: -68.303 },
      { name: "Svalbard", lat: 78.2232, lon: 15.6267 },
    ];

    for (const s of samples) {
      const v = latLonToEarthVec3(s.lat, s.lon, 2.0);
      expect(v.length()).toBeCloseTo(2.0, 10);
      const back = earthVec3ToLatLon(v.x, v.y, v.z);
      expect(back.latDeg).toBeCloseTo(s.lat, 8);
      expect(back.lonDeg).toBeCloseTo(s.lon, 8);
    }

    // Cardinal basis checks: (0°N, 0°E) -> +X, (0°N, +90°E) -> -Z, (90°N) -> +Y
    const eq0 = latLonToEarthVec3(0, 0, 2.0);
    expect(eq0.x).toBeCloseTo(2.0, 10);
    expect(eq0.y).toBeCloseTo(0, 10);
    expect(eq0.z).toBeCloseTo(0, 10);

    const eq90E = latLonToEarthVec3(0, 90, 2.0);
    expect(eq90E.x).toBeCloseTo(0, 10);
    expect(eq90E.z).toBeCloseTo(-2.0, 10);

    const northPole = latLonToEarthVec3(90, 0, 2.0);
    expect(northPole.y).toBeCloseTo(2.0, 10);
  });

  it("maps geographic coordinates to exact EPSG:3857 Web Mercator tiles and bounds", () => {
    // Jakarta at zoom 6: lon 106.8456 -> x = floor(((106.8456+180)/360)*64) = 50
    const jkt = lonLatToTileXY(106.8456, -6.2088, 6);
    const bounds = tileXYToLonLatBounds(jkt.x, jkt.y, 6);
    expect(106.8456).toBeGreaterThanOrEqual(bounds.westDeg);
    expect(106.8456).toBeLessThanOrEqual(bounds.eastDeg);
    expect(-6.2088).toBeGreaterThanOrEqual(bounds.southDeg);
    expect(-6.2088).toBeLessThanOrEqual(bounds.northDeg);

    // Equator symmetry check at zoom 5 (32x32 tiles)
    const northOfEq = lonLatToTileXY(0, 0.01, 5);
    const southOfEq = lonLatToTileXY(0, -0.01, 5);
    expect(northOfEq.x).toBe(16);
    expect(northOfEq.y).toBe(15);
    expect(southOfEq.y).toBe(16);

    // Canonical ESRI z/y/x URL order
    expect(buildEsriWorldImageryTileUrl(6, 51, 33)).toBe(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/6/33/51",
    );
  });

  it("selects physical screen-space-error zoom levels monotonically as camera approaches Earth", () => {
    const common = {
      globeRadius: 2.0,
      fovDeg: 45,
      viewportHeightPx: 900,
      devicePixelRatio: 2,
      centerLatDeg: -6.2,
      baseTextureWidthPx: 8192,
    };

    // Far global view (~12,742 km altitude) -> stay on 8K base texture (zoom 0)
    const zFar = computeIdealTileZoom({ ...common, cameraDistance: 6.0 });
    expect(zFar).toBe(0);

    // Medium regional zoom (~2,200 km altitude) -> HD tiles engage
    const zMid = computeIdealTileZoom({ ...common, cameraDistance: 2.7 });
    expect(zMid).toBeGreaterThanOrEqual(5);

    // Low-Earth orbit zoom (~320 km altitude) -> high-res island/city tiles
    const zClose = computeIdealTileZoom({ ...common, cameraDistance: 2.10 });
    expect(zClose).toBeGreaterThan(zMid);
    expect(zClose).toBeLessThanOrEqual(12);
  });

  it("fades orbital clouds smoothly to zero during close-up surface inspection", () => {
    expect(computeCloudFadeForAltitude(5.0, 2.0)).toBe(1);
    const mid = computeCloudFadeForAltitude(2.55, 2.0);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(computeCloudFadeForAltitude(2.15, 2.0)).toBe(0);
  });
});
