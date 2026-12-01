import { describe, it, expect } from "vitest";
import {
  analyzeStationaryGyroNoise,
  assessGeomagneticHealth,
  Figure8CoverageTracker,
  solveCelestialBoresightCalibration,
} from "@/lib/astronomy/gyroCalibration";
import { enuQuatToSkyCameraPose, w3cEulerToEnuQuat } from "@/lib/astronomy/deviceOrientation";

describe("Real Gyroscope & Magnetometer Calibration Engine", () => {
  it("solves exact celestial boresight Az/Alt correction and zeros residual pointing error", () => {
    // Raw IMU points to Az=352°, Alt=+38°, while Moon is at Az=8°, Alt=+43°
    const qRaw = w3cEulerToEnuQuat(8, 128, 0); // alpha=8° CCW -> Az=352°, beta=128° -> Alt=+38°
    const rawPose = enuQuatToSkyCameraPose(qRaw);
    expect(rawPose.azimuthDeg).toBeCloseTo(352, 3);
    expect(rawPose.altitudeDeg).toBeCloseTo(38, 3);

    const sol = solveCelestialBoresightCalibration(rawPose.azimuthDeg, rawPose.altitudeDeg, 8, 43);
    expect(sol.azimuthOffsetDeg).toBeCloseTo(16, 1);
    expect(sol.altitudeOffsetDeg).toBeCloseTo(5, 1);

    const calibrated = enuQuatToSkyCameraPose(qRaw, {
      azimuthOffsetDeg: sol.azimuthOffsetDeg,
      altitudeOffsetDeg: sol.altitudeOffsetDeg,
    });
    expect(calibrated.azimuthDeg).toBeCloseTo(8, 1);
    expect(calibrated.altitudeDeg).toBeCloseTo(43, 1);
  });

  it("detects geomagnetic distortion vs clean NOAA WMM baseline", () => {
    const clean = assessGeomagneticHealth(42.4, 41.8, 3);
    expect(clean.status).toBe("optimal");

    const weak = assessGeomagneticHealth(42.4, 41.8, 1);
    expect(weak.status).toBe("weak");

    const distorted = assessGeomagneticHealth(128.0, 41.8, 3);
    expect(distorted.status).toBe("interference");
    expect(distorted.deviationUt).toBeGreaterThan(80);
  });

  it("tracks real 3D spatial Figure-8 sectors without advancing on repeated idle samples", () => {
    const tracker = new Figure8CoverageTracker();
    // 20 identical idle samples only fill 1 bin -> never falsely reaches 100%!
    for (let i = 0; i < 20; i++) {
      tracker.recordVector({ x: 1, y: 0, z: 0 });
    }
    expect(tracker.getProgress().visitedCount).toBe(1);
    expect(tracker.getProgress().completed).toBe(false);

    // Real 3D Figure-8 sweep across all 4 quadrants × 3 elevation bands completes cleanly
    for (const y of [-0.6, 0, 0.6]) {
      for (const [x, z] of [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ]) {
        tracker.recordVector({ x, y, z });
      }
    }
    expect(tracker.getProgress().visitedCount).toBe(12);
    expect(tracker.getProgress().percent).toBe(100);
    expect(tracker.getProgress().completed).toBe(true);
  });

  it("measures stationary zero-rate jitter accurately and rejects moved samples", () => {
    // Stable MEMS device with ~0.04° jitter -> valid, snappy minAlpha
    const steadySamples = Array.from({ length: 24 }, (_, i) => {
      const jitterBeta = 90 + (i % 2 === 0 ? 0.02 : -0.02);
      const q = w3cEulerToEnuQuat(0, jitterBeta, 0);
      return { quaternion: q, azimuthDeg: 0, timestampMs: 1000 + i * 80 };
    });
    const steadyRes = analyzeStationaryGyroNoise(steadySamples);
    expect(steadyRes.valid).toBe(true);
    expect(steadyRes.rmsJitterDeg).toBeLessThan(0.1);
    expect(steadyRes.recommendedMinAlpha).toBeGreaterThanOrEqual(0.16);

    // Moved device during calibration test -> rejected honestly
    const movedSamples = steadySamples.map((s, i) => ({
      quaternion: w3cEulerToEnuQuat(i * 2, 90, 0),
      azimuthDeg: (360 - i * 2) % 360,
      timestampMs: s.timestampMs,
    }));
    const movedRes = analyzeStationaryGyroNoise(movedSamples);
    expect(movedRes.valid).toBe(false);
    expect(movedRes.reason).toBe("device_moved");
  });
});
