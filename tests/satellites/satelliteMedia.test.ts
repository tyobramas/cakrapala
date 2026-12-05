import { describe, expect, it } from "vitest";
import { getSatelliteMedia } from "../../lib/satellites/satelliteMedia";
import {
    DEFAULT_SMALLSAT_SPRITE,
    resolveSatelliteSpritePath,
} from "../../lib/satellites/satelliteCatalog";

describe("Satellite Media Registry", () => {
    it("returns verified media metadata for flagship satellites", () => {
        const issMedia = getSatelliteMedia(25544);
        expect(issMedia).not.toBeNull();
        expect(issMedia?.noradId).toBe(25544);
        expect(issMedia?.src).toBe("/textures/satellites/iss.webp");
        expect(issMedia?.sourceName).toContain("NASA");
        expect(issMedia?.license).toBeDefined();

        const hubbleMedia = getSatelliteMedia(20580);
        expect(hubbleMedia).not.toBeNull();
        expect(hubbleMedia?.noradId).toBe(20580);
        expect(hubbleMedia?.src).toBe("/textures/satellites/hubble.webp");
    });

    it("resolves flagship & generic smallsat photorealistic sprites cleanly", () => {
        expect(resolveSatelliteSpritePath({ noradId: 25544 })).toBe("/textures/satellites/iss.webp");
        expect(resolveSatelliteSpritePath({ name: "TIANGONG (CSS)" })).toBe("/textures/satellites/tiangong.webp");
        expect(resolveSatelliteSpritePath({ name: "STARLINK-31920" })).toBe("/textures/satellites/starlink.webp");
        expect(resolveSatelliteSpritePath({ name: "NOAA-20" })).toBe("/textures/satellites/noaa.webp");
        expect(resolveSatelliteSpritePath({ noradId: 999999, name: "CUBESAT-1" })).toBe(
            DEFAULT_SMALLSAT_SPRITE,
        );
    });

    it("returns null for non-registered satellite IDs without error", () => {
        expect(getSatelliteMedia(999999)).toBeNull();
        expect(getSatelliteMedia(-1)).toBeNull();
        expect(getSatelliteMedia(null)).toBeNull();
        expect(getSatelliteMedia(undefined)).toBeNull();
    });
});
