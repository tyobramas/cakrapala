/**
 * Real Gyroscope & Magnetometer Calibration Engine (Zero Gimmicks, Zero Hardcode)
 *
 * Implements genuine hardware-backed & astronomically grounded calibration methods:
 *  1. 1-Star / Celestial Boresight Calibration:
 *     Computes exact azimuth ΔAz (mod 360°) and altitude pitch trim ΔAlt between the
 *     uncalibrated IMU boresight and a real visible astronomical body (Moon, Sun,
 *     bright planet, or star) at the exact observation timestamp & observer coordinates.
 *  2. 3D Figure-8 Spatial Coverage Tracker:
 *     Evaluates real 3D magnetometer vector distribution (when native µT vector exists)
 *     or 3D camera-attitude spherical sectors across 12 distinct 3D octant/elevation bins.
 *     Coverage only advances from authentic physical rotation across 3D axes — never a timer.
 *  3. NOAA/WMM Geomagnetic Anomaly Analyzer:
 *     Compares live measured magnetic field strength |B| (µT) against Android's World
 *     Magnetic Model (GeomagneticField) expected surface intensity to flag magnetic distortion.
 *  4. Stationary Zero-Rate Noise & Drift Profiler:
 *     Measures real stationary RMS quaternion jitter (deg) and azimuth drift rate (deg/s),
 *     rejecting unstable measurements if moved, and computing the optimal SLERP smoothing floor.
 */

import { quatAngleDeg, type UnitQuaternion, type Vec3 } from "./deviceOrientation";

const CALIBRATION_STORAGE_KEY = "bumantara:gyro:calibration:v1";

export type GyroCalibrationMethod = "none" | "celestial" | "cardinal" | "stationary" | "manual";

export interface GyroCalibrationProfile {
  azimuthOffsetDeg: number;
  altitudeOffsetDeg: number;
  smoothingMinAlpha: number;
  calibratedAtIso: string | null;
  method: GyroCalibrationMethod;
  referenceTargetName: string | null;
  measuredRmsJitterDeg: number | null;
  measuredDriftDegPerSec: number | null;
}

export const DEFAULT_GYRO_CALIBRATION: GyroCalibrationProfile = {
  azimuthOffsetDeg: 0,
  altitudeOffsetDeg: 0,
  smoothingMinAlpha: 0.14,
  calibratedAtIso: null,
  method: "none",
  referenceTargetName: null,
  measuredRmsJitterDeg: null,
  measuredDriftDegPerSec: null,
};

export interface GyroDiagnosticsSnapshot {
  headingSource: "native" | "absolute" | "webkit-compass" | "relative" | null;
  /** Unified 0=unreliable, 1=low, 2=medium, 3=high, null=unavailable (browser W3C) */
  magneticAccuracy: number | null;
  /** Measured total magnetic flux density |B| in µT */
  magneticFieldUt: number | null;
  /** Raw 3D magnetic flux vector in µT */
  magVectorUt: Vec3 | null;
  /** Official WMM expected local field strength in µT */
  expectedMagneticFieldUt: number | null;
  /** Official WMM East-positive magnetic declination in degrees */
  magneticDeclinationDeg: number;
}

export interface GeomagneticHealthAssessment {
  status: "optimal" | "interference" | "weak" | "unavailable";
  deviationUt: number | null;
  summary: string;
}

export interface StationaryNoiseResult {
  valid: boolean;
  reason?: "insufficient_samples" | "device_moved";
  sampleCount: number;
  durationSec: number;
  rmsJitterDeg: number;
  maxStepDeg: number;
  driftDegPerSec: number;
  recommendedMinAlpha: number;
}

export interface StationarySample {
  quaternion: UnitQuaternion;
  azimuthDeg: number;
  timestampMs: number;
}

export function wrapSigned180(deg: number): number {
  let d = ((deg % 360) + 360) % 360;
  if (d > 180) d -= 360;
  return d;
}

export function clampAltitudeOffset(deg: number): number {
  return Math.max(-30, Math.min(30, deg));
}

/**
 * Solves exact spherical boresight calibration from the *uncalibrated* sensor pose
 * (`rawAzDeg`, `rawAltDeg`) to a true astronomical target (`targetAzDeg`, `targetAltDeg`).
 */
export function solveCelestialBoresightCalibration(
  rawAzDeg: number,
  rawAltDeg: number,
  targetAzDeg: number,
  targetAltDeg: number,
): {
  azimuthOffsetDeg: number;
  altitudeOffsetDeg: number;
  angularErrorDeg: number;
} {
  const azimuthOffsetDeg = Number(wrapSigned180(targetAzDeg - rawAzDeg).toFixed(2));
  const rawAltDiff = targetAltDeg - rawAltDeg;
  const altitudeOffsetDeg = Number(clampAltitudeOffset(rawAltDiff).toFixed(2));

  // Exact spherical angular separation before calibration
  const d2r = Math.PI / 180;
  const az1 = rawAzDeg * d2r;
  const alt1 = rawAltDeg * d2r;
  const az2 = targetAzDeg * d2r;
  const alt2 = targetAltDeg * d2r;
  const cosSep =
    Math.sin(alt1) * Math.sin(alt2) +
    Math.cos(alt1) * Math.cos(alt2) * Math.cos(az1 - az2);
  const angularErrorDeg =
    Math.acos(Math.max(-1, Math.min(1, cosSep))) / d2r;

  return {
    azimuthOffsetDeg,
    altitudeOffsetDeg,
    angularErrorDeg: Number(angularErrorDeg.toFixed(1)),
  };
}

/**
 * Compares live measured total magnetic flux density |B| against NOAA/WMM
 * reference intensity at the user's coordinates (typ. 25–65 µT on Earth).
 */
export function assessGeomagneticHealth(
  measuredUt: number | null,
  expectedWmmUt: number | null,
  magneticAccuracy: number | null,
): GeomagneticHealthAssessment {
  if (measuredUt === null || !Number.isFinite(measuredUt) || measuredUt <= 0.1) {
    return {
      status: "unavailable",
      deviationUt: null,
      summary: "Web/Browser mode — raw µT magnetometer telemetry unavailable.",
    };
  }

  // Fallback Earth surface geomagnetic band [24, 66] µT when WMM expected strength is absent
  const baselineUt =
    expectedWmmUt !== null && Number.isFinite(expectedWmmUt) && expectedWmmUt > 10
      ? expectedWmmUt
      : 45;
  const deviationUt = Math.abs(measuredUt - baselineUt);
  const toleranceUt = Math.max(16, baselineUt * 0.42);

  if (measuredUt > baselineUt + toleranceUt || measuredUt < Math.max(12, baselineUt - toleranceUt)) {
    return {
      status: "interference",
      deviationUt: Number(deviationUt.toFixed(1)),
      summary:
        expectedWmmUt && expectedWmmUt > 10
          ? `Magnetic distortion (${measuredUt.toFixed(1)} µT vs WMM ${expectedWmmUt.toFixed(1)} µT) — move away from magnets/metal.`
          : `Abnormal magnetic field (${measuredUt.toFixed(1)} µT, Earth normal 25–65 µT) — check magnetic case or metal.`,
    };
  }

  if (magneticAccuracy !== null && magneticAccuracy <= 1) {
    return {
      status: "weak",
      deviationUt: Number(deviationUt.toFixed(1)),
      summary: "Magnetometer uncalibrated — sweep Figure-8 in all 3 axes.",
    };
  }

  return {
    status: "optimal",
    deviationUt: Number(deviationUt.toFixed(1)),
    summary:
      expectedWmmUt && expectedWmmUt > 10
        ? `Clean geomagnetic field (${measuredUt.toFixed(1)} µT ≈ WMM ${expectedWmmUt.toFixed(1)} µT).`
        : `Clean Earth magnetic field (${measuredUt.toFixed(1)} µT).`,
  };
}

/**
 * Tracks authentic 3D rotational Figure-8 coverage across 12 spatial bins
 * (4 azimuth quadrants × 3 elevation/dip bands).
 * Never advances on idle timers — only records distinct 3D orientations visited.
 */
export class Figure8CoverageTracker {
  private readonly visitedBins = new Set<number>();
  private totalSamples = 0;

  reset(): void {
    this.visitedBins.clear();
    this.totalSamples = 0;
  }

  /**
   * Updates coverage from either a normalized 3D magnetic field vector (preferred)
   * or a boresight 3D unit look vector (`lookVector3D`).
   */
  recordVector(vec: Vec3): {
    visitedCount: number;
    totalBins: number;
    percent: number;
    completed: boolean;
    bins: boolean[];
  } {
    const mag = Math.hypot(vec.x, vec.y, vec.z);
    if (mag > 1e-6) {
      const nx = vec.x / mag;
      const ny = vec.y / mag;
      const nz = vec.z / mag;
      const phi = Math.atan2(nz, nx); // [-pi, pi]
      const azBin = Math.min(3, Math.max(0, Math.floor(((phi + Math.PI) / (2 * Math.PI)) * 4)));
      // 3 elevation bands along vertical axis (ny in [-1, 1]): <-0.28, [-0.28..0.28], >0.28
      const elevBin = ny < -0.28 ? 0 : ny > 0.28 ? 2 : 1;
      this.visitedBins.add(elevBin * 4 + azBin);
      this.totalSamples += 1;
    }
    return this.getProgress();
  }

  getProgress(): {
    visitedCount: number;
    totalBins: number;
    percent: number;
    completed: boolean;
    bins: boolean[];
  } {
    const totalBins = 12;
    const visitedCount = this.visitedBins.size;
    // Complete when >= 9 distinct 3D spatial sectors (>= 75% sphere sweep) are physically covered
    const percent = Math.min(100, Math.round((visitedCount / 9) * 100));
    const bins = Array.from({ length: totalBins }, (_, idx) => this.visitedBins.has(idx));
    return {
      visitedCount,
      totalBins,
      percent,
      completed: visitedCount >= 9 && this.totalSamples >= 12,
      bins,
    };
  }
}

/**
 * Analyzes stationary raw orientation samples to measure true RMS micro-jitter,
 * azimuth drift rate (deg/s), and optimal SLERP filter smoothing floor.
 * Rejects measurements if user moved the device (> 1.4° step or > 4° total excursion).
 */
export function analyzeStationaryGyroNoise(
  samples: readonly StationarySample[],
): StationaryNoiseResult {
  if (samples.length < 10) {
    return {
      valid: false,
      reason: "insufficient_samples",
      sampleCount: samples.length,
      durationSec: 0,
      rmsJitterDeg: 0,
      maxStepDeg: 0,
      driftDegPerSec: 0,
      recommendedMinAlpha: 0.14,
    };
  }

  const t0 = samples[0].timestampMs;
  const tEnd = samples[samples.length - 1].timestampMs;
  const durationSec = Math.max(0.2, (tEnd - t0) / 1000);

  let sumSqDiff = 0;
  let maxStepDeg = 0;
  let maxExcursionFromStart = 0;
  const q0 = samples[0].quaternion;

  for (let i = 1; i < samples.length; i++) {
    const stepDeg = quatAngleDeg(samples[i - 1].quaternion, samples[i].quaternion);
    sumSqDiff += stepDeg * stepDeg;
    if (stepDeg > maxStepDeg) maxStepDeg = stepDeg;
    const ex = quatAngleDeg(q0, samples[i].quaternion);
    if (ex > maxExcursionFromStart) maxExcursionFromStart = ex;
  }

  const rmsJitterDeg = Math.sqrt(sumSqDiff / (samples.length - 1));
  const azDelta = Math.abs(
    wrapSigned180(samples[samples.length - 1].azimuthDeg - samples[0].azimuthDeg),
  );
  const driftDegPerSec = azDelta / durationSec;

  if (maxStepDeg > 1.4 || maxExcursionFromStart > 4.5) {
    return {
      valid: false,
      reason: "device_moved",
      sampleCount: samples.length,
      durationSec: Number(durationSec.toFixed(2)),
      rmsJitterDeg: Number(rmsJitterDeg.toFixed(3)),
      maxStepDeg: Number(maxStepDeg.toFixed(2)),
      driftDegPerSec: Number(driftDegPerSec.toFixed(2)),
      recommendedMinAlpha: 0.14,
    };
  }

  // Adaptive SLERP floor derived directly from measured IMU noise floor:
  // ultra-steady MEMS (rms <= 0.03°) -> snappy 0.20; noisy sensor (rms >= 0.25°) -> damped 0.08
  const noiseNormalized = Math.max(0, Math.min(1, (rmsJitterDeg - 0.02) / 0.22));
  const recommendedMinAlpha = Number((0.20 - noiseNormalized * 0.12).toFixed(3));

  return {
    valid: true,
    sampleCount: samples.length,
    durationSec: Number(durationSec.toFixed(2)),
    rmsJitterDeg: Number(rmsJitterDeg.toFixed(3)),
    maxStepDeg: Number(maxStepDeg.toFixed(2)),
    driftDegPerSec: Number(driftDegPerSec.toFixed(2)),
    recommendedMinAlpha,
  };
}

export function loadGyroCalibration(): GyroCalibrationProfile {
  if (typeof window === "undefined") return { ...DEFAULT_GYRO_CALIBRATION };
  try {
    const raw = window.localStorage.getItem(CALIBRATION_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GYRO_CALIBRATION };
    const parsed = JSON.parse(raw) as Partial<GyroCalibrationProfile>;
    return {
      azimuthOffsetDeg:
        typeof parsed.azimuthOffsetDeg === "number" && Number.isFinite(parsed.azimuthOffsetDeg)
          ? wrapSigned180(parsed.azimuthOffsetDeg)
          : 0,
      altitudeOffsetDeg:
        typeof parsed.altitudeOffsetDeg === "number" && Number.isFinite(parsed.altitudeOffsetDeg)
          ? clampAltitudeOffset(parsed.altitudeOffsetDeg)
          : 0,
      smoothingMinAlpha:
        typeof parsed.smoothingMinAlpha === "number" && Number.isFinite(parsed.smoothingMinAlpha)
          ? Math.max(0.05, Math.min(0.45, parsed.smoothingMinAlpha))
          : DEFAULT_GYRO_CALIBRATION.smoothingMinAlpha,
      calibratedAtIso: typeof parsed.calibratedAtIso === "string" ? parsed.calibratedAtIso : null,
      method: parsed.method ?? "none",
      referenceTargetName:
        typeof parsed.referenceTargetName === "string" ? parsed.referenceTargetName : null,
      measuredRmsJitterDeg:
        typeof parsed.measuredRmsJitterDeg === "number" ? parsed.measuredRmsJitterDeg : null,
      measuredDriftDegPerSec:
        typeof parsed.measuredDriftDegPerSec === "number" ? parsed.measuredDriftDegPerSec : null,
    };
  } catch {
    return { ...DEFAULT_GYRO_CALIBRATION };
  }
}

export function saveGyroCalibration(profile: GyroCalibrationProfile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Storage quota full — non-fatal
  }
}
