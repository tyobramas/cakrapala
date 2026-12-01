/**
 * 3D Camera-Space Live Gyroscope Target Finder Guide Engine.
 *
 * Computes exact great-circle angular separation and screen-plane pointing direction
 * from the active 3D Three.js camera quaternion (`qCam`) to any celestial target
 * `(azimuthDeg, altitudeDeg)` on the SkyDome interior sphere.
 *
 * Why camera-local 3D quaternion space instead of naive 2D (dAz, dAlt)?
 * - Zero gimbal lock near Zenith (+90°) or Nadir (-90°)
 * - Automatically respects phone tilt/roll in portrait & landscape
 * - Smooth, continuous pointing even when the target is 180° behind the observer
 */

import {
  normalizeQuat,
  rotateVecByQuat,
  type UnitQuaternion,
  type Vec3,
} from "./deviceOrientation";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export type GyroGuideLockState = "seeking" | "approaching" | "locked";

export interface GyroTargetGuideSolution {
  /** Exact great-circle angular distance from camera center to target [0°, 180°] */
  angularDistanceDeg: number;
  /** Screen-space pointing angle in radians (Canvas 2D convention: 0 = Right, +π/2 = Down, -π/2 = Up) */
  screenAngleRad: number;
  /** Unit 2D screen direction vector (x: +Right, y: +Down) */
  screenDirX: number;
  screenDirY: number;
  /** Target is in front hemisphere of the camera (angularDistanceDeg < 90°) */
  isInFront: boolean;
  /** Acquisition state for reticle & haptic lock feedback */
  lockState: GyroGuideLockState;
  /** Target vector in camera-local frame (+x right, +y up, -z forward) */
  cameraLocalDir: Vec3;
}

/**
 * Unit conjugate (inverse) of a unit quaternion.
 */
export function conjugateQuat(q: UnitQuaternion): UnitQuaternion {
  const n = normalizeQuat(q);
  return { x: -n.x, y: -n.y, z: -n.z, w: n.w };
}

/**
 * SkyDome interior unit direction vector matching `SkyDomeView.tsx` (`azAltToVec3`):
 *   North (Az=0°)   = +Z
 *   East  (Az=90°)  = -X
 *   South (Az=180°) = -Z
 *   West  (Az=270°) = +X
 *   Zenith (Alt=90°)= +Y
 */
export function azAltToSkyDomeUnit(azimuthDeg: number, altitudeDeg: number): Vec3 {
  const az = azimuthDeg * DEG2RAD;
  const alt = altitudeDeg * DEG2RAD;
  const cosAlt = Math.cos(alt);
  return {
    x: -cosAlt * Math.sin(az),
    y: Math.sin(alt),
    z: cosAlt * Math.cos(az),
  };
}

/**
 * Computes exact screen-space guidance arrow direction and great-circle angular separation
 * from a camera quaternion `cameraQuaternion` to a celestial target `(targetAzDeg, targetAltDeg)`.
 */
export function computeGyroTargetGuide(
  cameraQuaternion: UnitQuaternion,
  targetAzDeg: number,
  targetAltDeg: number,
  options?: {
    lockThresholdDeg?: number;
    approachThresholdDeg?: number;
  },
): GyroTargetGuideSolution {
  const lockDeg = options?.lockThresholdDeg ?? 3.5;
  const approachDeg = options?.approachThresholdDeg ?? 11.0;

  const worldTarget = azAltToSkyDomeUnit(targetAzDeg, targetAltDeg);
  const qInv = conjugateQuat(cameraQuaternion);
  // Camera-local coordinates: +x = Right, +y = Up, -z = Forward (boresight)
  const local = rotateVecByQuat(worldTarget, qInv);

  const forwardDot = Math.max(-1, Math.min(1, -local.z));
  const angularDistanceDeg = Math.acos(forwardDot) * RAD2DEG;
  const isInFront = forwardDot > 0;

  // Convert camera-local (+x Right, +y Up) to Canvas 2D (+x Right, +y Down)
  const sx = local.x;
  const sy = -local.y;
  const planarLen = Math.hypot(sx, sy);

  let screenDirX: number;
  let screenDirY: number;
  let screenAngleRad: number;

  if (planarLen > 1e-5) {
    screenDirX = sx / planarLen;
    screenDirY = sy / planarLen;
    screenAngleRad = Math.atan2(screenDirY, screenDirX);
  } else {
    // Exact center (0°) or exact antipode behind observer (180°): deterministic horizontal direction
    screenDirX = 1;
    screenDirY = 0;
    screenAngleRad = 0;
  }

  let lockState: GyroGuideLockState;
  if (angularDistanceDeg <= lockDeg) {
    lockState = "locked";
  } else if (angularDistanceDeg <= approachDeg) {
    lockState = "approaching";
  } else {
    lockState = "seeking";
  }

  return {
    angularDistanceDeg,
    screenAngleRad,
    screenDirX,
    screenDirY,
    isInFront,
    lockState,
    cameraLocalDir: local,
  };
}
