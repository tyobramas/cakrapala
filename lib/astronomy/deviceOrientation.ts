/**
 * Gimbal-Lock-Free Quaternion Device Orientation Engine for Live Sky Map.
 *
 * Supports BOTH:
 *  1. Direct native ENU unit quaternions (Phase 3 Capacitor Swift CMMotionManager
 *     xTrueNorthZVertical / Android TYPE_ROTATION_VECTOR + GeomagneticField)
 *  2. W3C DeviceOrientationEvent Euler angles (alpha, beta, gamma + iOS webkitCompassHeading)
 *
 * Coordinate Frames (all strictly right-handed, det = +1):
 *  - Device frame:
 *      +x_dev = screen right, +y_dev = screen top, +z_dev = out of screen toward user
 *      Rear camera / stargazing line of sight = -z_dev = (0, 0, -1)
 *  - Earth ENU frame:
 *      +X_ENU = East, +Y_ENU = True North, +Z_ENU = Up (Zenith)
 *  - Three.js SkyDome interior celestial sphere (matches SkyDomeView.tsx azAltToVec3):
 *      +X_3D = West (Az 270°), +Y_3D = Zenith (Alt +90°), +Z_3D = North (Az 0°)
 *      -X_3D = East (Az 90°),  -Z_3D = South (Az 180°)
 *    Mapping ENU (E, N, U) -> SkyDome (-E, U, N) is a proper rotation (det = +1)
 *    represented by unit quaternion q_3D_from_ENU = (0, √2/2, √2/2, 0).
 */

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const SQRT1_2 = Math.SQRT1_2;

export interface UnitQuaternion {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface DeviceEulerInput {
  alpha: number;
  beta: number;
  gamma: number;
  absolute?: boolean;
  /** iOS Safari compass heading in degrees clockwise from magnetic/true North */
  webkitCompassHeading?: number | null;
  /** iOS Safari reported compass accuracy in degrees (negative = invalid) */
  webkitCompassAccuracy?: number | null;
}

export interface SkyCameraPoseOptions {
  /** Current display rotation angle in degrees (0, 90, 180, 270 / -90) from screen.orientation.angle */
  screenOrientationDeg?: number;
  /** User fine-tuning azimuth calibration offset in degrees (clockwise from Zenith) */
  azimuthOffsetDeg?: number;
  /** User boresight elevation/pitch calibration trim in degrees (positive = tilt higher toward Zenith) */
  altitudeOffsetDeg?: number;
  /** Magnetic declination in degrees (East-positive) if sensor reports Magnetic North */
  magneticDeclinationDeg?: number;
}

export interface SkyCameraPose {
  /** Direct Three.js PerspectiveCamera quaternion (zero gimbal lock at Zenith/Nadir) */
  cameraQuaternion: UnitQuaternion;
  /** Camera boresight azimuth in degrees [0, 360), 0=N, 90=E, 180=S, 270=W */
  azimuthDeg: number;
  /** Camera boresight altitude in degrees [-90, +90] */
  altitudeDeg: number;
  /** Camera horizon roll in degrees [-180, +180], 0 = level with local horizon */
  rollDeg: number;
  /** Unit boresight look vector in SkyDome 3D space */
  lookVector3D: Vec3;
  /** Unit camera up vector in SkyDome 3D space */
  upVector3D: Vec3;
}

/**
 * Exact proper rotation quaternion mapping Earth ENU (E, N, U) -> SkyDome (-E, U, N).
 * Rotation of 180° about axis (0, √2/2, √2/2).
 */
export const Q_SKYDOME_FROM_ENU: UnitQuaternion = {
  x: 0,
  y: SQRT1_2,
  z: SQRT1_2,
  w: 0,
};

/**
 * Converts an iOS CoreMotion `CMAttitudeReferenceFrame.xTrueNorthZVertical`
 * (or `.xMagneticNorthZVertical`) quaternion from Apple's NWU frame (+X=N, +Y=W, +Z=U)
 * into Earth ENU (+X=E, +Y=N, +Z=U) via exact left-multiplication by q_z(+90°).
 * Mirrors the exact algebra implemented natively in `SkyOrientationPlugin.swift`.
 */
export function convertCoreMotionNwuToEnuQuat(qNwu: UnitQuaternion): UnitQuaternion {
  return normalizeQuat({
    x: SQRT1_2 * (qNwu.x - qNwu.y),
    y: SQRT1_2 * (qNwu.y + qNwu.x),
    z: SQRT1_2 * (qNwu.z + qNwu.w),
    w: SQRT1_2 * (qNwu.w - qNwu.z),
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// PURE QUATERNION ALGEBRA
// ═══════════════════════════════════════════════════════════════════════════════

export function normalizeQuat(q: UnitQuaternion): UnitQuaternion {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  if (len < 1e-12) return { x: 0, y: 0, z: 0, w: 1 };
  const inv = 1 / len;
  return { x: q.x * inv, y: q.y * inv, z: q.z * inv, w: q.w * inv };
}

export function multiplyQuat(a: UnitQuaternion, b: UnitQuaternion): UnitQuaternion {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function quatFromAxisAngle(axis: Vec3, angleRad: number): UnitQuaternion {
  const half = angleRad * 0.5;
  const s = Math.sin(half);
  const len = Math.hypot(axis.x, axis.y, axis.z) || 1;
  return {
    x: (axis.x / len) * s,
    y: (axis.y / len) * s,
    z: (axis.z / len) * s,
    w: Math.cos(half),
  };
}

export function rotateVecByQuat(v: Vec3, q: UnitQuaternion): Vec3 {
  // v' = v + 2 * q_vec × (q_vec × v + w * v)
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  };
}

/**
 * Shortest-arc angular distance in degrees between two unit quaternions [0, 180].
 */
export function quatAngleDeg(a: UnitQuaternion, b: UnitQuaternion): number {
  const dot = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
  return 2 * Math.acos(Math.min(1, dot)) * RAD2DEG;
}

/**
 * Shortest-arc Spherical Linear Interpolation (SLERP) between two unit quaternions.
 * Handles double-cover antipodal sign flip (q === -q) safely.
 */
export function slerpQuat(a: UnitQuaternion, b: UnitQuaternion, t: number): UnitQuaternion {
  const clampedT = Math.max(0, Math.min(1, t));
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;

  let dot = a.x * bx + a.y * by + a.z * bz + a.w * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }

  if (dot > 0.9995) {
    return normalizeQuat({
      x: a.x + (bx - a.x) * clampedT,
      y: a.y + (by - a.y) * clampedT,
      z: a.z + (bz - a.z) * clampedT,
      w: a.w + (bw - a.w) * clampedT,
    });
  }

  const theta0 = Math.acos(Math.min(1, dot));
  const sinTheta0 = Math.sin(theta0);
  const theta = theta0 * clampedT;
  const s0 = Math.sin(theta0 - theta) / sinTheta0;
  const s1 = Math.sin(theta) / sinTheta0;

  return normalizeQuat({
    x: a.x * s0 + bx * s1,
    y: a.y * s0 + by * s1,
    z: a.z * s0 + bz * s1,
    w: a.w * s0 + bw * s1,
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// W3C EULER -> ENU QUATERNION & SKYDOME CAMERA POSE
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Converts W3C DeviceOrientation Euler angles (intrinsic Z-X'-Y'': R_z(α) R_x(β) R_y(γ))
 * into the exact unit quaternion q_{ENU ← dev}.
 */
export function w3cEulerToEnuQuat(
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
): UnitQuaternion {
  const qz = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, alphaDeg * DEG2RAD);
  const qx = quatFromAxisAngle({ x: 1, y: 0, z: 0 }, betaDeg * DEG2RAD);
  const qy = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, gammaDeg * DEG2RAD);
  return normalizeQuat(multiplyQuat(multiplyQuat(qz, qx), qy));
}

/**
 * Resolves the effective True/Compass alpha angle from a DeviceOrientation sample.
 * - On Android `deviceorientationabsolute` (`absolute === true`), uses `alpha` directly.
 * - On iOS Safari (`webkitCompassHeading` present & valid), maps clockwise heading -> CCW W3C alpha.
 * - Otherwise falls back to raw `alpha`.
 */
export function resolveEffectiveAlphaDeg(input: DeviceEulerInput): {
  alphaDeg: number;
  headingSource: "absolute" | "webkit-compass" | "relative";
} {
  if (input.absolute === true) {
    return {
      alphaDeg: ((input.alpha % 360) + 360) % 360,
      headingSource: "absolute",
    };
  }
  if (
    typeof input.webkitCompassHeading === "number" &&
    Number.isFinite(input.webkitCompassHeading) &&
    (input.webkitCompassAccuracy == null || input.webkitCompassAccuracy >= 0)
  ) {
    // webkitCompassHeading is clockwise from North; W3C alpha is counter-clockwise around +Z_ENU
    const alphaDeg = ((360 - input.webkitCompassHeading) % 360 + 360) % 360;
    return { alphaDeg, headingSource: "webkit-compass" };
  }
  return {
    alphaDeg: ((input.alpha % 360) + 360) % 360,
    headingSource: "relative",
  };
}

/**
 * Converts a canonical device-to-ENU unit quaternion into a Three.js SkyDome camera pose.
 *
 * Works identically for:
 *  - Native Swift / Kotlin sensor fusion quaternions (Phase 3 Capacitor plugin)
 *  - Web W3C DeviceOrientation quaternions from `w3cEulerToEnuQuat`
 */
export function enuQuatToSkyCameraPose(
  qEnuFromDev: UnitQuaternion,
  options: SkyCameraPoseOptions = {},
): SkyCameraPose {
  const screenDeg = options.screenOrientationDeg ?? 0;
  const totalAzShiftDeg =
    (options.azimuthOffsetDeg ?? 0) + (options.magneticDeclinationDeg ?? 0);

  // 1. Compensate for screen rotation (portrait/landscape) around device +z_dev axis
  const qScreen = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, -screenDeg * DEG2RAD);
  let qEnu = multiplyQuat(normalizeQuat(qEnuFromDev), qScreen);

  // 2. Apply azimuth calibration & magnetic declination around Earth vertical (+Z_ENU)
  // Clockwise azimuth increase = negative right-handed rotation around +Z_ENU
  if (Math.abs(totalAzShiftDeg) > 1e-6) {
    const qAz = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, -totalAzShiftDeg * DEG2RAD);
    qEnu = multiplyQuat(qAz, qEnu);
  }

  // 3. Transform from Earth ENU (E, N, U) into SkyDome 3D (-E, U, N)
  let qCam = normalizeQuat(multiplyQuat(Q_SKYDOME_FROM_ENU, qEnu));

  // 3B. Optional elevation/pitch trim around local horizontal right axis (prevents pole flip)
  const altOffsetDeg = options.altitudeOffsetDeg ?? 0;
  if (Math.abs(altOffsetDeg) > 1e-6) {
    const rawLook = rotateVecByQuat({ x: 0, y: 0, z: -1 }, qCam);
    const rawHoriz = Math.hypot(rawLook.x, rawLook.z);
    if (rawHoriz > 1e-4) {
      const rawAltDeg = Math.asin(Math.max(-1, Math.min(1, rawLook.y))) * RAD2DEG;
      const clampedTargetAlt = Math.max(-89.5, Math.min(89.5, rawAltDeg + altOffsetDeg));
      const appliedShiftDeg = clampedTargetAlt - rawAltDeg;
      // Right-hand axis = normalize(look_horiz × worldUp) = (-look.z, 0, look.x) / rawHoriz
      const horizRight: Vec3 = {
        x: -rawLook.z / rawHoriz,
        y: 0,
        z: rawLook.x / rawHoriz,
      };
      const qPitch = quatFromAxisAngle(horizRight, appliedShiftDeg * DEG2RAD);
      qCam = normalizeQuat(multiplyQuat(qPitch, qCam));
    }
  }

  // 4. Extract camera boresight (-Z_cam) and up (+Y_cam) vectors in SkyDome 3D
  const look = rotateVecByQuat({ x: 0, y: 0, z: -1 }, qCam);
  const up = rotateVecByQuat({ x: 0, y: 1, z: 0 }, qCam);

  // SkyDome convention: North = +Z, East = -X, Zenith = +Y
  const altitudeDeg = Math.asin(Math.max(-1, Math.min(1, look.y))) * RAD2DEG;
  const horizLen = Math.hypot(look.x, look.z);
  let azimuthDeg: number;
  if (horizLen > 1e-4) {
    azimuthDeg = (((Math.atan2(-look.x, look.z) * RAD2DEG) % 360) + 360) % 360;
  } else {
    // At exact Zenith/Nadir, derive heading smoothly from the camera's vertical up/down projection
    const refX = look.y >= 0 ? -up.x : up.x;
    const refZ = look.y >= 0 ? -up.z : up.z;
    azimuthDeg = (((Math.atan2(-refX, refZ) * RAD2DEG) % 360) + 360) % 360;
  }

  // Horizon roll: angle between camera up and local vertical projection perpendicular to look
  const right = rotateVecByQuat({ x: 1, y: 0, z: 0 }, qCam);
  const worldUp = { x: 0, y: 1, z: 0 };
  const rollRad = Math.atan2(
    right.x * worldUp.x + right.y * worldUp.y + right.z * worldUp.z,
    up.x * worldUp.x + up.y * worldUp.y + up.z * worldUp.z,
  );
  const rollDeg = rollRad * RAD2DEG;

  return {
    cameraQuaternion: qCam,
    azimuthDeg,
    altitudeDeg,
    rollDeg,
    lookVector3D: look,
    upVector3D: up,
  };
}

/**
 * Convenience helper: W3C DeviceOrientation event -> SkyDome camera pose.
 */
export function deviceEulerToSkyCameraPose(
  input: DeviceEulerInput,
  options: SkyCameraPoseOptions = {},
): SkyCameraPose & { headingSource: "absolute" | "webkit-compass" | "relative" } {
  const { alphaDeg, headingSource } = resolveEffectiveAlphaDeg(input);
  const qEnu = w3cEulerToEnuQuat(alphaDeg, input.beta, input.gamma);
  const pose = enuQuatToSkyCameraPose(qEnu, options);
  return { ...pose, headingSource };
}

// ═══════════════════════════════════════════════════════════════════════════════
// ADAPTIVE QUATERNION SLERP FILTER (SILKY HANDHELD STABILITY + FAST SWEEP RESPONSE)
// ═══════════════════════════════════════════════════════════════════════════════

export class AdaptiveOrientationFilter {
  private current: UnitQuaternion | null = null;
  private minAlpha: number;
  private readonly maxAlpha: number;
  private readonly fastMotionDeg: number;

  /**
   * @param minAlpha       Smoothing factor when holding steady (lower = steadier stars, default 0.12)
   * @param maxAlpha       Smoothing factor during rapid phone sweeps (higher = lower lag, default 0.65)
   * @param fastMotionDeg  Angular jump (deg) at which smoothing reaches maxAlpha (default 8°)
   */
  constructor(minAlpha = 0.12, maxAlpha = 0.65, fastMotionDeg = 8) {
    this.minAlpha = minAlpha;
    this.maxAlpha = maxAlpha;
    this.fastMotionDeg = fastMotionDeg;
  }

  setMinAlpha(nextMinAlpha: number): void {
    if (Number.isFinite(nextMinAlpha)) {
      this.minAlpha = Math.max(0.05, Math.min(0.45, nextMinAlpha));
    }
  }

  reset(): void {
    this.current = null;
  }

  update(target: UnitQuaternion): UnitQuaternion {
    const normTarget = normalizeQuat(target);
    if (!this.current) {
      this.current = normTarget;
      return normTarget;
    }

    const deltaDeg = quatAngleDeg(this.current, normTarget);
    // Adaptive gain: heavily damp micro-jitter (< 0.4°), track brisk turns immediately
    const motionRatio = Math.min(1, Math.max(0, (deltaDeg - 0.15) / this.fastMotionDeg));
    const gain = this.minAlpha + (this.maxAlpha - this.minAlpha) * motionRatio * motionRatio;

    this.current = slerpQuat(this.current, normTarget, gain);
    return this.current;
  }

  getValue(): UnitQuaternion | null {
    return this.current;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// BROWSER CAPABILITY & PERMISSION HELPERS (WEB + CAPACITOR WEBVIEW SAFE)
// ═══════════════════════════════════════════════════════════════════════════════

export type GyroPermissionStatus = "granted" | "denied" | "unavailable";

export function readScreenOrientationDeg(): number {
  if (typeof window === "undefined") return 0;
  const angle = window.screen?.orientation?.angle;
  if (typeof angle === "number" && Number.isFinite(angle)) return angle;
  // Legacy iOS Safari fallback
  const legacy = (window as unknown as { orientation?: number }).orientation;
  if (typeof legacy === "number" && Number.isFinite(legacy)) return legacy;
  return 0;
}

/**
 * True when running on a mobile/touch device or Capacitor native shell that can expose
 * physical motion sensors (strictly false on desktop mouse browsers unless forced).
 */
export function isGyroCapableEnvironment(): boolean {
  if (typeof window === "undefined") return false;
  const hasOrientationApi = "DeviceOrientationEvent" in window;
  if (!hasOrientationApi) return false;
  const isNativeCapacitor = Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
      .Capacitor?.isNativePlatform?.(),
  );
  if (isNativeCapacitor) return true;
  const coarsePointer = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  const touchPoints = typeof navigator !== "undefined" && navigator.maxTouchPoints > 0;
  return coarsePointer || touchPoints;
}

/**
 * Requests iOS 13+ DeviceOrientationEvent permission when required (must be invoked from a click/tap gesture).
 */
export async function requestGyroPermission(): Promise<GyroPermissionStatus> {
  if (typeof window === "undefined" || !("DeviceOrientationEvent" in window)) {
    return "unavailable";
  }
  const ctor = window.DeviceOrientationEvent as unknown as {
    requestPermission?: () => Promise<"granted" | "denied">;
  };
  if (typeof ctor.requestPermission === "function") {
    try {
      const result = await ctor.requestPermission();
      return result === "granted" ? "granted" : "denied";
    } catch {
      return "denied";
    }
  }
  return "granted";
}
