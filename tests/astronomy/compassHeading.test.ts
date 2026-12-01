import { describe, expect, it } from "vitest";
import {
  buildCompassTapeTicks,
  computeCompassTapeTranslateX,
  computeElevationMarkerPct,
  formatCompassCardinal16,
  formatCompassHeading,
  formatElevationShort,
  normalizeAzimuthDeg,
} from "@/lib/astronomy/compassHeading";

describe("compassHeading", () => {
  it("normalizes arbitrary azimuth angles cleanly into [0, 360)", () => {
    expect(normalizeAzimuthDeg(0)).toBe(0);
    expect(normalizeAzimuthDeg(360)).toBe(0);
    expect(normalizeAzimuthDeg(-90)).toBe(270);
    expect(normalizeAzimuthDeg(495)).toBe(135);
    expect(normalizeAzimuthDeg(Number.NaN)).toBe(0);
  });

  it("maps azimuth degrees to exact 16-point compass cardinals", () => {
    expect(formatCompassCardinal16(0)).toBe("N");
    expect(formatCompassCardinal16(355)).toBe("N");
    expect(formatCompassCardinal16(22.5)).toBe("NNE");
    expect(formatCompassCardinal16(90)).toBe("E");
    expect(formatCompassCardinal16(135)).toBe("SE");
    expect(formatCompassCardinal16(180)).toBe("S");
    expect(formatCompassCardinal16(270)).toBe("W");
    expect(formatCompassCardinal16(315)).toBe("NW");
  });

  it("formats zero-padded azimuth and signed elevation readouts without ever showing 360°", () => {
    const north = formatCompassHeading(359.8, 45.2);
    expect(north.azRounded).toBe(0);
    expect(north.azText).toBe("000° N");
    expect(north.altText).toBe("EL +45°");
    expect(north.isNearZenith).toBe(false);

    const belowHorizon = formatCompassHeading(135.4, -12.3);
    expect(belowHorizon.azText).toBe("135° SE");
    expect(belowHorizon.altText).toBe("EL −12°");

    const zenith = formatCompassHeading(180, 88.6);
    expect(zenith.isNearZenith).toBe(true);
    expect(zenith.altText).toBe("EL +89°");
  });

  it("maps elevation angles cleanly onto the [+90°..-30°] aerospace pitch ladder", () => {
    expect(computeElevationMarkerPct(90)).toBe(0);
    expect(computeElevationMarkerPct(30)).toBe(50);
    expect(computeElevationMarkerPct(0)).toBe(75);
    expect(computeElevationMarkerPct(-30)).toBe(100);
    expect(computeElevationMarkerPct(-65)).toBe(100);
    expect(formatElevationShort(26.4)).toBe("+26°");
    expect(formatElevationShort(0)).toBe("0°");
    expect(formatElevationShort(-12.2)).toBe("−12°");
  });

  it("builds a continuous 720° compass tape and centers North identically across wrap", () => {
    const ticks = buildCompassTapeTicks();
    expect(ticks.length).toBe(145);
    const northTicks = ticks.filter((t) => t.isNorth);
    expect(northTicks.map((t) => t.stripDeg)).toEqual([0, 360]);

    // At 0° North with 220px viewport & 3px/deg: center = 110 - (0 - (-180))*3 = -430
    expect(computeCompassTapeTranslateX(0, 220, 3)).toBe(-430);
    expect(computeCompassTapeTranslateX(360, 220, 3)).toBe(-430);
    expect(computeCompassTapeTranslateX(90, 220, 3)).toBe(-700);
  });
});
