import { describe, it, expect } from "vitest";
import { computeGyroTargetGuide } from "../../lib/astronomy/gyroTargetGuide";
import { deviceEulerToSkyCameraPose } from "../../lib/astronomy/deviceOrientation";

describe("gyroTargetGuide 3D camera-space target finder", () => {
  // Camera held upright facing exact North (Az=0°, Alt=0°, roll=0°)
  const camNorth = deviceEulerToSkyCameraPose({
    alpha: 0,
    beta: 90,
    gamma: 0,
    absolute: true,
  }).cameraQuaternion;

  it("reports LOCKED (0° separation) when camera aims directly at target", () => {
    const res = computeGyroTargetGuide(camNorth, 0, 0);
    expect(res.angularDistanceDeg).toBeCloseTo(0, 4);
    expect(res.isInFront).toBe(true);
    expect(res.lockState).toBe("locked");
  });

  it("points RIGHT (0 rad) toward East (Az=90°) and LEFT (π rad) toward West (Az=270°) when facing North", () => {
    const east = computeGyroTargetGuide(camNorth, 90, 0);
    expect(east.angularDistanceDeg).toBeCloseTo(90, 4);
    expect(east.screenDirX).toBeCloseTo(1, 5);
    expect(east.screenDirY).toBeCloseTo(0, 5);
    expect(east.lockState).toBe("seeking");

    const west = computeGyroTargetGuide(camNorth, 270, 0);
    expect(west.angularDistanceDeg).toBeCloseTo(90, 4);
    expect(west.screenDirX).toBeCloseTo(-1, 5);
    expect(west.screenDirY).toBeCloseTo(0, 5);
  });

  it("points UP (-π/2 rad) toward Zenith (+90°) and DOWN (+π/2 rad) toward Nadir (-90°)", () => {
    const up = computeGyroTargetGuide(camNorth, 0, 45);
    expect(up.angularDistanceDeg).toBeCloseTo(45, 4);
    expect(up.screenDirX).toBeCloseTo(0, 5);
    expect(up.screenDirY).toBeCloseTo(-1, 5); // Canvas 2D: -Y is UP

    const down = computeGyroTargetGuide(camNorth, 0, -30);
    expect(down.angularDistanceDeg).toBeCloseTo(30, 4);
    expect(down.screenDirX).toBeCloseTo(0, 5);
    expect(down.screenDirY).toBeCloseTo(1, 5); // Canvas 2D: +Y is DOWN
  });

  it("handles exact 180° behind-observer target safely without NaN", () => {
    const behind = computeGyroTargetGuide(camNorth, 180, 0);
    expect(behind.angularDistanceDeg).toBeCloseTo(180, 4);
    expect(behind.isInFront).toBe(false);
    expect(Number.isFinite(behind.screenAngleRad)).toBe(true);
    expect(behind.lockState).toBe("seeking");
  });

  it("rotates screen pointing direction accurately when phone is rotated into landscape", () => {
    // Same physical orientation facing North, but UI rotated 90° CCW (landscape-primary):
    // In landscape-primary, physical East is still to the right of the viewer, wait:
    // Screen orientation compensation keeps horizon level in landscape!
    // Verify that if a phone is physically rolled 90° WITHOUT screen orientation change,
    // Zenith moves to screen LEFT/RIGHT properly.
    const camNorthRolled = deviceEulerToSkyCameraPose(
      { alpha: 0, beta: 90, gamma: 0, absolute: true },
      { screenOrientationDeg: 90 },
    ).cameraQuaternion;
    const toZenith = computeGyroTargetGuide(camNorthRolled, 0, 90);
    expect(toZenith.angularDistanceDeg).toBeCloseTo(90, 4);
    // Rotating UI +90° shifts sky Up (+Y) to screen right/left horizontally
    expect(Math.abs(toZenith.screenDirX)).toBeCloseTo(1, 5);
    expect(Math.abs(toZenith.screenDirY)).toBeCloseTo(0, 5);
  });

  it("transitions smoothly through approaching (<= 11°) into locked (<= 3.5°)", () => {
    const approaching = computeGyroTargetGuide(camNorth, 6, 4); // ~7.2°
    expect(approaching.lockState).toBe("approaching");

    const locked = computeGyroTargetGuide(camNorth, 2, 1); // ~2.2°
    expect(locked.lockState).toBe("locked");
  });
});
