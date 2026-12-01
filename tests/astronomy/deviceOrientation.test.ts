import { describe, it, expect } from "vitest";
import {
  AdaptiveOrientationFilter,
  convertCoreMotionNwuToEnuQuat,
  deviceEulerToSkyCameraPose,
  enuQuatToSkyCameraPose,
  multiplyQuat,
  quatAngleDeg,
  quatFromAxisAngle,
  slerpQuat,
  w3cEulerToEnuQuat,
} from "../../lib/astronomy/deviceOrientation";

describe("deviceOrientation quaternion sky-mapping engine", () => {
  it("maps flat face-up phone (0, 0, 0) to Nadir (-90°)", () => {
    const pose = deviceEulerToSkyCameraPose({
      alpha: 0,
      beta: 0,
      gamma: 0,
      absolute: true,
    });
    expect(pose.altitudeDeg).toBeCloseTo(-90, 4);
    expect(pose.lookVector3D.x).toBeCloseTo(0, 5);
    expect(pose.lookVector3D.y).toBeCloseTo(-1, 5);
    expect(pose.lookVector3D.z).toBeCloseTo(0, 5);
  });

  it("maps upright portrait phone facing North/East/South/West to exact SkyDome axes", () => {
    // North: alpha=0, beta=90, gamma=0 -> Az=0°, Alt=0°, look=(0,0,+1), up=(0,+1,0)
    const north = deviceEulerToSkyCameraPose({ alpha: 0, beta: 90, gamma: 0, absolute: true });
    expect(north.azimuthDeg).toBeCloseTo(0, 4);
    expect(north.altitudeDeg).toBeCloseTo(0, 4);
    expect(north.rollDeg).toBeCloseTo(0, 4);
    expect(north.lookVector3D.z).toBeCloseTo(1, 5);
    expect(north.upVector3D.y).toBeCloseTo(1, 5);

    // East: alpha=270 (90° CW around +Z_ENU), beta=90 -> Az=90°, look=(-1,0,0)
    const east = deviceEulerToSkyCameraPose({ alpha: 270, beta: 90, gamma: 0, absolute: true });
    expect(east.azimuthDeg).toBeCloseTo(90, 4);
    expect(east.altitudeDeg).toBeCloseTo(0, 4);
    expect(east.lookVector3D.x).toBeCloseTo(-1, 5);

    // South: alpha=180, beta=90 -> Az=180°, look=(0,0,-1)
    const south = deviceEulerToSkyCameraPose({ alpha: 180, beta: 90, gamma: 0, absolute: true });
    expect(south.azimuthDeg).toBeCloseTo(180, 4);
    expect(south.altitudeDeg).toBeCloseTo(0, 4);
    expect(south.lookVector3D.z).toBeCloseTo(-1, 5);

    // West: alpha=90, beta=90 -> Az=270°, look=(+1,0,0)
    const west = deviceEulerToSkyCameraPose({ alpha: 90, beta: 90, gamma: 0, absolute: true });
    expect(west.azimuthDeg).toBeCloseTo(270, 4);
    expect(west.altitudeDeg).toBeCloseTo(0, 4);
    expect(west.lookVector3D.x).toBeCloseTo(1, 5);
  });

  it("maps elevated sky aiming (+45° East) and exact Zenith (+90°) with zero gimbal lock", () => {
    const eastUp45 = deviceEulerToSkyCameraPose({
      alpha: 270,
      beta: 135,
      gamma: 0,
      absolute: true,
    });
    expect(eastUp45.azimuthDeg).toBeCloseTo(90, 4);
    expect(eastUp45.altitudeDeg).toBeCloseTo(45, 4);
    expect(eastUp45.lookVector3D.x).toBeCloseTo(-Math.SQRT1_2, 5);
    expect(eastUp45.lookVector3D.y).toBeCloseTo(Math.SQRT1_2, 5);

    // Aiming straight up at Zenith (beta=180°) produces finite, unit-length quaternion with no NaN
    const zenith = deviceEulerToSkyCameraPose({
      alpha: 0,
      beta: 180,
      gamma: 0,
      absolute: true,
    });
    expect(zenith.altitudeDeg).toBeCloseTo(90, 4);
    expect(zenith.lookVector3D.y).toBeCloseTo(1, 5);
    expect(Number.isFinite(zenith.azimuthDeg)).toBe(true);
    const q = zenith.cameraQuaternion;
    expect(Math.hypot(q.x, q.y, q.z, q.w)).toBeCloseTo(1, 6);
  });

  it("compensates screen orientation (landscape 90° / 270°) without shifting boresight Az/Alt", () => {
    const qEnu = w3cEulerToEnuQuat(270, 120, 0); // Aimed East, +30° up
    const portrait = enuQuatToSkyCameraPose(qEnu, { screenOrientationDeg: 0 });
    const landscapePrimary = enuQuatToSkyCameraPose(qEnu, { screenOrientationDeg: 90 });
    const landscapeSecondary = enuQuatToSkyCameraPose(qEnu, { screenOrientationDeg: 270 });

    expect(landscapePrimary.azimuthDeg).toBeCloseTo(portrait.azimuthDeg, 4);
    expect(landscapePrimary.altitudeDeg).toBeCloseTo(portrait.altitudeDeg, 4);
    expect(landscapeSecondary.azimuthDeg).toBeCloseTo(portrait.azimuthDeg, 4);
    expect(landscapeSecondary.altitudeDeg).toBeCloseTo(portrait.altitudeDeg, 4);
    expect(Math.abs(landscapePrimary.rollDeg - portrait.rollDeg)).toBeCloseTo(90, 4);
  });

  it("applies azimuth calibration offset and magnetic declination clockwise around Zenith", () => {
    const qNorth = w3cEulerToEnuQuat(0, 120, 0); // North, +30° up
    const shifted = enuQuatToSkyCameraPose(qNorth, {
      azimuthOffsetDeg: 90,
      magneticDeclinationDeg: -12.5,
    });
    expect(shifted.azimuthDeg).toBeCloseTo(77.5, 4);
    expect(shifted.altitudeDeg).toBeCloseTo(30, 4);
  });

  it("applies boresight altitude trim accurately around horizontal right axis without shifting azimuth", () => {
    const qEast = w3cEulerToEnuQuat(270, 120, 0); // Az 90° East, Alt +30°
    const trimmed = enuQuatToSkyCameraPose(qEast, {
      azimuthOffsetDeg: 15,
      altitudeOffsetDeg: 7.5,
    });
    expect(trimmed.azimuthDeg).toBeCloseTo(105, 4);
    expect(trimmed.altitudeDeg).toBeCloseTo(37.5, 4);
  });

  it("maps iOS webkitCompassHeading clockwise from North accurately", () => {
    const poseEast = deviceEulerToSkyCameraPose({
      alpha: 12.3, // ignored because iOS non-absolute alpha is arbitrary
      beta: 90,
      gamma: 0,
      absolute: false,
      webkitCompassHeading: 90,
      webkitCompassAccuracy: 10,
    });
    expect(poseEast.headingSource).toBe("webkit-compass");
    expect(poseEast.azimuthDeg).toBeCloseTo(90, 4);
    expect(poseEast.altitudeDeg).toBeCloseTo(0, 4);
  });

  it("handles SLERP antipodal double-cover (q === -q) and adaptive filter convergence", () => {
    const q = w3cEulerToEnuQuat(45, 110, 15);
    const negQ = { x: -q.x, y: -q.y, z: -q.z, w: -q.w };
    const mid = slerpQuat(q, negQ, 0.5);
    expect(quatAngleDeg(q, mid)).toBeCloseTo(0, 5);

    const filter = new AdaptiveOrientationFilter(0.15, 0.65, 8);
    const qStart = enuQuatToSkyCameraPose(w3cEulerToEnuQuat(0, 90, 0)).cameraQuaternion;
    const qTarget = enuQuatToSkyCameraPose(w3cEulerToEnuQuat(270, 120, 0)).cameraQuaternion;
    filter.update(qStart);
    let latest = qStart;
    for (let i = 0; i < 30; i++) {
      latest = filter.update(qTarget);
    }
    expect(quatAngleDeg(latest, qTarget)).toBeLessThan(0.2);
  });

  it("converts iOS CoreMotion xTrueNorthZVertical (NWU) quaternions to exact ENU SkyDome pose", () => {
    // Device upright facing True North in NWU (+X=N, +Y=W, +Z=U):
    // Start from device flat (+x=N, +y=W, +z=U -> Wait: in NWU, q_nwu = R_z(-90°) * R_x(+90°) maps
    // -z_dev -> +X_NWU (North), +y_dev -> +Z_NWU (Up), +x_dev -> -Y_NWU (East))
    const qNwuNorth = multiplyQuat(
      quatFromAxisAngle({ x: 0, y: 0, z: 1 }, -Math.PI / 2),
      quatFromAxisAngle({ x: 1, y: 0, z: 0 }, Math.PI / 2),
    );
    const qEnuNorth = convertCoreMotionNwuToEnuQuat(qNwuNorth);
    const poseNorth = enuQuatToSkyCameraPose(qEnuNorth);
    expect(poseNorth.azimuthDeg).toBeCloseTo(0, 4);
    expect(poseNorth.altitudeDeg).toBeCloseTo(0, 4);
    expect(poseNorth.rollDeg).toBeCloseTo(0, 4);

    // Rotate 90° clockwise around +Z (facing East in NWU -> -Y_NWU):
    const qNwuEast = multiplyQuat(
      quatFromAxisAngle({ x: 0, y: 0, z: 1 }, -Math.PI / 2),
      qNwuNorth,
    );
    const qEnuEast = convertCoreMotionNwuToEnuQuat(qNwuEast);
    const poseEast = enuQuatToSkyCameraPose(qEnuEast);
    expect(poseEast.azimuthDeg).toBeCloseTo(90, 4);
    expect(poseEast.altitudeDeg).toBeCloseTo(0, 4);
  });
});
