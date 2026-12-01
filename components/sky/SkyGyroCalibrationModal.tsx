"use client";

/**
 * SkyGyroCalibrationModal — Genuine Hardware IMU, Magnetometer & Celestial Boresight Calibration.
 *
 * ZERO gimmicks, ZERO fake progress bars, ZERO hardcoded offsets:
 *  1. Sensor & Figure-8 Health: Live OS magnetometer µT intensity vs NOAA/WMM surface baseline,
 *     real 12-sector 3D spatial orientation coverage tracker, and real 2s stationary IMU jitter test.
 *  2. Sky Object Alignment (1-Star Sync): Computes exact ΔAz & ΔAlt from raw uncalibrated sensor pose
 *     to any visible celestial body (Moon, Venus, Jupiter, Sirius, Vega, etc.) at that exact instant.
 *  3. Manual Compass & Pitch Trim: Fine degree adjustments + 1-tap True Cardinal alignment + reset.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import {
  AvionicsSlidersIcon,
  EpochResetIcon,
  GyroImpulseIcon,
  ReticleCloseIcon as X,
  TargetReticleIcon,
  TelemetryAlertIcon,
  VerifiedTickIcon,
} from "@/components/mobile/BumantaraSpaceIcons";
import { GyroAstrolabeIcon, SolarPlanetsIcon } from "./SkyPremiumIcons";
import SkyHudFrame from "./SkyHudFrame";
import type { SkyCameraPose } from "@/lib/astronomy/deviceOrientation";
import {
  analyzeStationaryGyroNoise,
  assessGeomagneticHealth,
  clampAltitudeOffset,
  DEFAULT_GYRO_CALIBRATION,
  Figure8CoverageTracker,
  solveCelestialBoresightCalibration,
  wrapSigned180,
  type GyroCalibrationProfile,
  type GyroDiagnosticsSnapshot,
  type StationaryNoiseResult,
  type StationarySample,
} from "@/lib/astronomy/gyroCalibration";
import { triggerLightHaptic } from "@/lib/mobile/nativeBridge";

export interface CalibrationSkyTarget {
  id: string;
  name: string;
  subtitle: string;
  azDeg: number;
  altDeg: number;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  gyroEnabled: boolean;
  gyroStatus: "idle" | "active" | "denied" | "no_signal";
  onEnableGyro: () => void;
  calibration: GyroCalibrationProfile;
  onSaveCalibration: (next: GyroCalibrationProfile) => void;
  /** Latest UNCALIBRATED hardware boresight pose (before user Az/Alt offsets) */
  rawGyroPoseRef: MutableRefObject<SkyCameraPose | null>;
  /** Latest CALIBRATED camera pose applied to Sky Dome */
  calibratedGyroPoseRef: MutableRefObject<SkyCameraPose | null>;
  diagnosticsRef: MutableRefObject<GyroDiagnosticsSnapshot>;
  visibleTargets: CalibrationSkyTarget[];
}

type CalTab = "sensor" | "sky" | "trim";

function formatAccuracyLabel(acc: number | null): { text: string; tone: string } {
  switch (acc) {
    case 3:
      return { text: "HIGH", tone: "border-emerald-400/40 bg-emerald-400/15 text-emerald-200" };
    case 2:
      return { text: "MEDIUM", tone: "border-sky-400/40 bg-sky-400/15 text-sky-200" };
    case 1:
      return { text: "LOW", tone: "border-amber-400/40 bg-amber-400/15 text-amber-200" };
    case 0:
      return { text: "UNCALIBRATED", tone: "border-rose-400/45 bg-rose-500/18 text-rose-200" };
    default:
      return { text: "BROWSER", tone: "border-white/15 bg-white/[0.06] text-slate-300" };
  }
}

function compassTag(azDeg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round((((azDeg % 360) + 360) % 360) / 45) % 8];
}

export default function SkyGyroCalibrationModal({
  isOpen,
  onClose,
  gyroEnabled,
  gyroStatus,
  onEnableGyro,
  calibration,
  onSaveCalibration,
  rawGyroPoseRef,
  calibratedGyroPoseRef,
  diagnosticsRef,
  visibleTargets,
}: Props) {
  const [activeTab, setActiveTab] = useState<CalTab>("sensor");
  const [selectedTargetId, setSelectedTargetId] = useState<string>(
    () => visibleTargets[0]?.id ?? "",
  );

  // Live 10Hz telemetry snapshot pulled asynchronously inside interval while modal is open
  const [liveRawPose, setLiveRawPose] = useState<SkyCameraPose | null>(null);
  const [liveCalPose, setLiveCalPose] = useState<SkyCameraPose | null>(null);
  const [liveDiag, setLiveDiag] = useState<GyroDiagnosticsSnapshot>({
    headingSource: null,
    magneticAccuracy: null,
    magneticFieldUt: null,
    magVectorUt: null,
    expectedMagneticFieldUt: null,
    magneticDeclinationDeg: 0,
  });

  // Real 12-sector Figure-8 spatial coverage tracker
  const figure8Ref = useRef<Figure8CoverageTracker>(new Figure8CoverageTracker());
  const [coverage, setCoverage] = useState(() => ({
    visitedCount: 0,
    totalBins: 12,
    percent: 0,
    completed: false,
    bins: Array.from({ length: 12 }, () => false),
  }));

  // Real 2-second stationary IMU jitter & bias test state
  const [stabilityState, setStabilityState] = useState<{
    running: boolean;
    progressPct: number;
    result: StationaryNoiseResult | null;
  }>({ running: false, progressPct: 0, result: null });
  const stabilitySamplesRef = useRef<StationarySample[]>([]);
  const stabilityStartRef = useRef<number>(0);

  // Feedback banner
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setInterval(() => {
      const raw = rawGyroPoseRef.current;
      const cal = calibratedGyroPoseRef.current;
      const diag = diagnosticsRef.current;
      setLiveRawPose(raw);
      setLiveCalPose(cal);
      setLiveDiag({ ...diag });

      // Feed authentic 3D orientation / magnetometer vector into Figure-8 spatial coverage
      const sweepVec = diag.magVectorUt ?? raw?.lookVector3D ?? null;
      if (sweepVec) {
        const prog = figure8Ref.current.recordVector(sweepVec);
        setCoverage(prog);
      }

      // Collect stationary stability samples if test is active
      if (stabilityStartRef.current > 0 && raw) {
        const now = performance.now();
        const elapsed = now - stabilityStartRef.current;
        stabilitySamplesRef.current.push({
          quaternion: raw.cameraQuaternion,
          azimuthDeg: raw.azimuthDeg,
          timestampMs: now,
        });
        const pct = Math.min(100, Math.round((elapsed / 2000) * 100));
        if (elapsed >= 2000) {
          const result = analyzeStationaryGyroNoise(stabilitySamplesRef.current);
          stabilityStartRef.current = 0;
          setStabilityState({ running: false, progressPct: 100, result });
          if (result.valid) {
            onSaveCalibration({
              ...calibration,
              smoothingMinAlpha: result.recommendedMinAlpha,
              measuredRmsJitterDeg: result.rmsJitterDeg,
              measuredDriftDegPerSec: result.driftDegPerSec,
              calibratedAtIso: new Date().toISOString(),
              method: calibration.method === "none" ? "stationary" : calibration.method,
            });
            setFeedbackBanner(
              `IMU measured: ±${result.rmsJitterDeg.toFixed(2)}° jitter · Filter floor tuned to ${result.recommendedMinAlpha.toFixed(2)}`,
            );
          } else {
            setFeedbackBanner(
              result.reason === "device_moved"
                ? "Device moved during test — hold phone completely still and retry."
                : "Not enough sensor samples received — ensure Gyro is active.",
            );
          }
        } else {
          setStabilityState((prev) => ({ ...prev, running: true, progressPct: pct }));
        }
      }
    }, 80);

    return () => {
      window.clearInterval(timer);
      stabilityStartRef.current = 0;
    };
  }, [isOpen, rawGyroPoseRef, calibratedGyroPoseRef, diagnosticsRef, calibration, onSaveCalibration]);

  const effectiveTarget = useMemo(() => {
    return (
      visibleTargets.find((t) => t.id === selectedTargetId) ??
      visibleTargets[0] ??
      null
    );
  }, [visibleTargets, selectedTargetId]);

  const celestialPreview = useMemo(() => {
    if (!liveRawPose || !effectiveTarget) return null;
    return solveCelestialBoresightCalibration(
      liveRawPose.azimuthDeg,
      liveRawPose.altitudeDeg,
      effectiveTarget.azDeg,
      effectiveTarget.altDeg,
    );
  }, [liveRawPose, effectiveTarget]);

  const geomagHealth = useMemo(
    () =>
      assessGeomagneticHealth(
        liveDiag.magneticFieldUt,
        liveDiag.expectedMagneticFieldUt,
        liveDiag.magneticAccuracy,
      ),
    [liveDiag],
  );

  const accBadge = formatAccuracyLabel(liveDiag.magneticAccuracy);

  const startStationaryTest = useCallback(() => {
    if (!gyroEnabled) {
      onEnableGyro();
      return;
    }
    void triggerLightHaptic();
    stabilitySamplesRef.current = [];
    stabilityStartRef.current = performance.now();
    setFeedbackBanner(null);
    setStabilityState({ running: true, progressPct: 0, result: null });
  }, [gyroEnabled, onEnableGyro]);

  const handleResetFigure8 = useCallback(() => {
    void triggerLightHaptic();
    figure8Ref.current.reset();
    setCoverage(figure8Ref.current.getProgress());
  }, []);

  const handleCalibrateToSkyTarget = useCallback(() => {
    if (!liveRawPose || !effectiveTarget) return;
    void triggerLightHaptic();
    const solved = solveCelestialBoresightCalibration(
      liveRawPose.azimuthDeg,
      liveRawPose.altitudeDeg,
      effectiveTarget.azDeg,
      effectiveTarget.altDeg,
    );
    onSaveCalibration({
      ...calibration,
      azimuthOffsetDeg: solved.azimuthOffsetDeg,
      altitudeOffsetDeg: solved.altitudeOffsetDeg,
      calibratedAtIso: new Date().toISOString(),
      method: "celestial",
      referenceTargetName: effectiveTarget.name,
    });
    setFeedbackBanner(
      `Locked to ${effectiveTarget.name}: ΔAz ${solved.azimuthOffsetDeg > 0 ? "+" : ""}${solved.azimuthOffsetDeg.toFixed(1)}°, ΔAlt ${solved.altitudeOffsetDeg > 0 ? "+" : ""}${solved.altitudeOffsetDeg.toFixed(1)}°`,
    );
  }, [liveRawPose, effectiveTarget, calibration, onSaveCalibration]);

  const handleAlignCardinal = useCallback(
    (cardinalAz: number, label: string) => {
      if (!liveRawPose) return;
      void triggerLightHaptic();
      const deltaAz = Number(wrapSigned180(cardinalAz - liveRawPose.azimuthDeg).toFixed(2));
      onSaveCalibration({
        ...calibration,
        azimuthOffsetDeg: deltaAz,
        calibratedAtIso: new Date().toISOString(),
        method: "cardinal",
        referenceTargetName: label,
      });
      setFeedbackBanner(
        `Aligned to True ${label} (${cardinalAz}°): ΔAz ${deltaAz > 0 ? "+" : ""}${deltaAz.toFixed(1)}°`,
      );
    },
    [liveRawPose, calibration, onSaveCalibration],
  );

  const adjustTrim = useCallback(
    (dAz: number, dAlt: number) => {
      void triggerLightHaptic();
      onSaveCalibration({
        ...calibration,
        azimuthOffsetDeg: Number(wrapSigned180(calibration.azimuthOffsetDeg + dAz).toFixed(2)),
        altitudeOffsetDeg: Number(clampAltitudeOffset(calibration.altitudeOffsetDeg + dAlt).toFixed(2)),
        calibratedAtIso: new Date().toISOString(),
        method: "manual",
        referenceTargetName: "Manual Trim",
      });
    },
    [calibration, onSaveCalibration],
  );

  const handleResetAll = useCallback(() => {
    void triggerLightHaptic();
    onSaveCalibration({ ...DEFAULT_GYRO_CALIBRATION });
    setFeedbackBanner("Calibration offsets reset to factory sensor fusion (0.0°).");
  }, [onSaveCalibration]);

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/74 p-2.5 backdrop-blur-md px-safe pt-safe pb-safe sm:p-4"
    >
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[820px]">
        <SkyHudFrame
          chamferPx={14}
          tone={geomagHealth.status === "interference" ? "default" : "cyan"}
          density="frosted"
          accentNotches
          className="h-[min(88dvh,680px)] w-full sm:h-[min(93dvh,435px)]"
        >
          <div className="flex h-full w-full flex-col overflow-hidden text-slate-100">
            {/* Compact Header + Tabs */}
            <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] px-3.5 sm:px-4">
              <div className="flex min-w-0 items-center gap-2">
                <GyroAstrolabeIcon className="h-4.5 w-4.5 shrink-0 text-sky-300" />
                <div className="min-w-0">
                  <h2 className="truncate font-[family-name:var(--font-orbitron)] text-[11px] font-semibold tracking-[0.14em] text-white uppercase">
                    Gyro &amp; Compass Calibration
                  </h2>
                  <p className="hidden truncate font-mono text-[9.5px] text-slate-400 sm:block">
                    Real IMU Telemetry · WMM Geomagnetic Baseline · Celestial Boresight Sync
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className={`border px-2 py-0.5 font-mono text-[9px] font-semibold ${accBadge.tone}`}>
                  {accBadge.text}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close calibration dialog"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center border border-white/12 bg-white/[0.04] text-slate-300 transition-colors hover:border-sky-300/45 hover:bg-sky-400/14 hover:text-white active:scale-90"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Sub-Nav Bar + Live Status Strip */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-white/[0.02] px-3.5 py-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "sensor", label: "Sensor & Fig-8", icon: <GyroImpulseIcon className="h-3.5 w-3.5" /> },
                    { id: "sky", label: "Sky Align", icon: <TargetReticleIcon className="h-3.5 w-3.5" /> },
                    { id: "trim", label: "Compass Trim", icon: <AvionicsSlidersIcon className="h-3.5 w-3.5" /> },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex h-8 cursor-pointer items-center gap-1.5 border px-2.5 font-mono text-[10px] font-semibold transition-colors active:scale-95 ${
                      activeTab === t.id
                        ? "border-sky-300/60 bg-sky-400/20 text-white"
                        : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>

              {/* Active Offsets & Sensor Connection Pill */}
              <div className="flex items-center gap-2 font-mono text-[10px]">
                {!gyroEnabled ? (
                  <button
                    type="button"
                    onClick={onEnableGyro}
                    className="cursor-pointer border border-emerald-400/50 bg-emerald-400/20 px-2.5 py-1 font-semibold text-emerald-100 hover:bg-emerald-400/30 active:scale-95"
                  >
                    Activate Live Gyro
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-slate-300 tabular-nums">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        gyroStatus === "active" ? "bg-emerald-400" : "bg-amber-400"
                      }`}
                    />
                    Cal:{" "}
                    <strong className="text-sky-200">
                      {liveCalPose ? `${Math.round(liveCalPose.azimuthDeg)}° ${compassTag(liveCalPose.azimuthDeg)}` : "—"}
                    </strong>
                    <span className="text-white/25">|</span>
                    Offset{" "}
                    <strong className="text-amber-200">
                      {calibration.azimuthOffsetDeg >= 0 ? "+" : ""}
                      {calibration.azimuthOffsetDeg.toFixed(1)}°
                    </strong>
                  </span>
                )}
              </div>
            </div>

            {feedbackBanner && (
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-sky-400/25 bg-sky-400/12 px-4 py-1.5 font-mono text-[10px] text-sky-100">
                <span className="inline-flex items-center gap-1.5">
                  <VerifiedTickIcon className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                  {feedbackBanner}
                </span>
                <button
                  type="button"
                  onClick={() => setFeedbackBanner(null)}
                  className="cursor-pointer text-slate-300 hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Main Scrollable Content */}
            <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-4">
              {activeTab === "sensor" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* Left: Live Magnetometer + WMM Comparison */}
                  <div className="space-y-2.5 border border-white/10 bg-white/[0.025] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-semibold tracking-wider text-sky-200 uppercase">
                        Hardware Telemetry
                      </span>
                      <span className="font-mono text-[9.5px] text-slate-400">
                        {liveDiag.headingSource === "native"
                          ? "Native Sensor Fusion"
                          : liveDiag.headingSource === "absolute"
                            ? "W3C Absolute"
                            : liveDiag.headingSource === "webkit-compass"
                              ? "iOS Compass"
                              : liveDiag.headingSource === "relative"
                                ? "Relative IMU"
                                : "Standby"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 font-mono">
                      <div className="border border-white/[0.08] bg-black/30 px-2.5 py-2">
                        <span className="block text-[8.5px] text-slate-400 uppercase">Magnetic Field</span>
                        <span className="text-xs font-semibold text-white tabular-nums">
                          {liveDiag.magneticFieldUt !== null && liveDiag.magneticFieldUt > 0.1
                            ? `${liveDiag.magneticFieldUt.toFixed(1)} µT`
                            : "W3C (n/a)"}
                        </span>
                      </div>
                      <div className="border border-white/[0.08] bg-black/30 px-2.5 py-2">
                        <span className="block text-[8.5px] text-slate-400 uppercase">NOAA WMM Base</span>
                        <span className="text-xs font-semibold text-sky-200 tabular-nums">
                          {liveDiag.expectedMagneticFieldUt !== null && liveDiag.expectedMagneticFieldUt > 1
                            ? `${liveDiag.expectedMagneticFieldUt.toFixed(1)} µT`
                            : "25–65 µT"}
                        </span>
                      </div>
                      <div className="border border-white/[0.08] bg-black/30 px-2.5 py-2">
                        <span className="block text-[8.5px] text-slate-400 uppercase">WMM Declination</span>
                        <span className="text-xs font-semibold text-white tabular-nums">
                          {liveDiag.magneticDeclinationDeg >= 0 ? "+" : ""}
                          {liveDiag.magneticDeclinationDeg.toFixed(2)}°
                        </span>
                      </div>
                      <div className="border border-white/[0.08] bg-black/30 px-2.5 py-2">
                        <span className="block text-[8.5px] text-slate-400 uppercase">Raw Pointing</span>
                        <span className="text-xs font-semibold text-white tabular-nums">
                          {liveRawPose
                            ? `${Math.round(liveRawPose.azimuthDeg)}° / ${liveRawPose.altitudeDeg >= 0 ? "+" : ""}${Math.round(liveRawPose.altitudeDeg)}°`
                            : "—"}
                        </span>
                      </div>
                    </div>

                    <div
                      className={`flex items-start gap-2 border px-2.5 py-2 font-mono text-[10px] ${
                        geomagHealth.status === "interference"
                          ? "border-rose-400/45 bg-rose-500/14 text-rose-100"
                          : geomagHealth.status === "weak"
                            ? "border-amber-400/45 bg-amber-400/12 text-amber-100"
                            : geomagHealth.status === "optimal"
                              ? "border-emerald-400/40 bg-emerald-400/12 text-emerald-100"
                              : "border-white/10 bg-white/[0.04] text-slate-300"
                      }`}
                    >
                      {geomagHealth.status === "interference" ? (
                        <TelemetryAlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
                      ) : (
                        <VerifiedTickIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
                      )}
                      <span>{geomagHealth.summary}</span>
                    </div>
                  </div>

                  {/* Right: Real 12-Sector Figure-8 Tracker + 2s Stationary Bias Measurement */}
                  <div className="space-y-2.5 border border-white/10 bg-white/[0.025] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-semibold tracking-wider text-sky-200 uppercase">
                        Figure-8 3D Sweep ({coverage.visitedCount}/12 Sectors)
                      </span>
                      <button
                        type="button"
                        onClick={handleResetFigure8}
                        className="cursor-pointer border border-white/12 bg-white/[0.04] px-2 py-0.5 font-mono text-[9px] text-slate-300 hover:text-white"
                      >
                        Reset Sweep
                      </button>
                    </div>

                    <p className="text-[11px] leading-relaxed text-slate-300">
                      Rotate your phone slowly in a <strong>3D Figure-8 motion</strong> away from laptops, magnets, or metal so the magnetometer samples all 3 axes.
                    </p>

                    {/* Real 12-Sector Spherical Coverage Grid (4 Azimuth × 3 Pitch Bands) */}
                    <div className="grid grid-cols-4 gap-1">
                      {coverage.bins.map((hit, idx) => (
                        <div
                          key={idx}
                          className={`h-2.5 border transition-colors ${
                            hit
                              ? "border-emerald-300/70 bg-emerald-400/65 shadow-[0_0_8px_rgba(52,211,153,0.45)]"
                              : "border-white/10 bg-white/[0.04]"
                          }`}
                        />
                      ))}
                    </div>

                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className={coverage.completed ? "text-emerald-300" : "text-slate-400"}>
                        {coverage.completed
                          ? "3D Figure-8 Sweep Complete ✓"
                          : `Physical Coverage: ${coverage.percent}%`}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        Filter α={calibration.smoothingMinAlpha.toFixed(2)}
                      </span>
                    </div>

                    {/* Stationary Zero-Rate Jitter & Drift Profiler */}
                    <div className="border-t border-white/10 pt-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="block font-mono text-[10px] font-semibold text-white">
                            Zero-Rate Noise Calibration (2s)
                          </span>
                          <span className="block truncate font-mono text-[9.5px] text-slate-400">
                            {stabilityState.running
                              ? `Sampling real IMU stillness… ${stabilityState.progressPct}%`
                              : stabilityState.result?.valid
                                ? `Jitter ±${stabilityState.result.rmsJitterDeg}° · Drift ${stabilityState.result.driftDegPerSec}°/s`
                                : calibration.measuredRmsJitterDeg !== null
                                  ? `Last RMS ±${calibration.measuredRmsJitterDeg.toFixed(2)}°`
                                  : "Hold phone completely still on a table & measure"}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={stabilityState.running}
                          onClick={startStationaryTest}
                          className="shrink-0 cursor-pointer border border-sky-300/45 bg-sky-400/18 px-3 py-1.5 font-mono text-[10px] font-semibold text-sky-100 hover:bg-sky-400/28 active:scale-95 disabled:opacity-50"
                        >
                          {stabilityState.running ? `${stabilityState.progressPct}%` : "Measure IMU"}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "sky" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.15fr_1fr]">
                  {/* Visible Real Celestial Target Picker */}
                  <div className="space-y-2 border border-white/10 bg-white/[0.025] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-semibold tracking-wider text-sky-200 uppercase">
                        1. Pick Visible Target Above Horizon
                      </span>
                      <span className="font-mono text-[9.5px] text-slate-400">
                        {visibleTargets.length} visible
                      </span>
                    </div>

                    <div className="max-h-[210px] space-y-1.5 overflow-y-auto pr-1">
                      {visibleTargets.length === 0 ? (
                        <p className="py-6 text-center font-mono text-[10.5px] text-slate-400">
                          No bright reference body above horizon right now. Use Trim or Sensor tab.
                        </p>
                      ) : (
                        visibleTargets.map((t) => {
                          const selected = effectiveTarget?.id === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setSelectedTargetId(t.id)}
                              className={`flex w-full cursor-pointer items-center justify-between gap-2 border px-2.5 py-2 text-left transition-colors ${
                                selected
                                  ? "border-sky-300/65 bg-sky-400/18 text-white"
                                  : "border-white/[0.08] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07]"
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <SolarPlanetsIcon className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                                <div className="min-w-0">
                                  <span className="block truncate text-xs font-semibold">{t.name}</span>
                                  <span className="block truncate font-mono text-[9.5px] text-slate-400">
                                    {t.subtitle}
                                  </span>
                                </div>
                              </div>
                              <div className="shrink-0 text-right font-mono text-[10px] tabular-nums">
                                <span className="block text-emerald-300">
                                  Alt +{t.altDeg.toFixed(1)}°
                                </span>
                                <span className="block text-slate-400">
                                  Az {Math.round(t.azDeg)}° {compassTag(t.azDeg)}
                                </span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Live Boresight Comparison & Calibration Action */}
                  <div className="flex flex-col justify-between gap-2.5 border border-white/10 bg-white/[0.025] p-3">
                    <div className="space-y-2">
                      <span className="block font-mono text-[10px] font-semibold tracking-wider text-sky-200 uppercase">
                        2. Aim Phone Screen Center At It
                      </span>
                      <p className="text-[11px] leading-relaxed text-slate-300">
                        Aim your device directly at the real{" "}
                        <strong className="text-white">{effectiveTarget?.name ?? "object"}</strong> in
                        the sky, then press Calibrate to solve exact boresight offset.
                      </p>

                      <div className="grid grid-cols-2 gap-1.5 font-mono">
                        <div className="border border-white/[0.08] bg-black/30 px-2.5 py-2">
                          <span className="block text-[8.5px] text-slate-400 uppercase">Phone Raw IMU</span>
                          <span className="text-xs font-semibold text-white tabular-nums">
                            {liveRawPose
                              ? `${liveRawPose.azimuthDeg.toFixed(1)}° / ${liveRawPose.altitudeDeg >= 0 ? "+" : ""}${liveRawPose.altitudeDeg.toFixed(1)}°`
                              : "Gyro Off"}
                          </span>
                        </div>
                        <div className="border border-white/[0.08] bg-black/30 px-2.5 py-2">
                          <span className="block text-[8.5px] text-slate-400 uppercase">Target True Sky</span>
                          <span className="text-xs font-semibold text-sky-200 tabular-nums">
                            {effectiveTarget
                              ? `${effectiveTarget.azDeg.toFixed(1)}° / +${effectiveTarget.altDeg.toFixed(1)}°`
                              : "—"}
                          </span>
                        </div>
                      </div>

                      {celestialPreview && (
                        <div className="border border-sky-400/25 bg-sky-400/[0.07] px-2.5 py-2 font-mono text-[10px] text-sky-100 tabular-nums">
                          Solved Shift: ΔAz{" "}
                          <strong>
                            {celestialPreview.azimuthOffsetDeg >= 0 ? "+" : ""}
                            {celestialPreview.azimuthOffsetDeg.toFixed(1)}°
                          </strong>{" "}
                          · ΔAlt{" "}
                          <strong>
                            {celestialPreview.altitudeOffsetDeg >= 0 ? "+" : ""}
                            {celestialPreview.altitudeOffsetDeg.toFixed(1)}°
                          </strong>{" "}
                          <span className="text-slate-400">
                            ({celestialPreview.angularErrorDeg.toFixed(1)}° total)
                          </span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!gyroEnabled || !liveRawPose || !effectiveTarget}
                      onClick={handleCalibrateToSkyTarget}
                      className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 border border-emerald-400/55 bg-emerald-400/20 font-mono text-xs font-semibold text-emerald-100 transition-colors hover:bg-emerald-400/30 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <TargetReticleIcon className="h-4 w-4" />
                      <span>
                        {gyroEnabled
                          ? `Lock & Calibrate to ${effectiveTarget?.name ?? "Target"}`
                          : "Activate Gyro First"}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {activeTab === "trim" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* Fine Azimuth & Pitch Steppers */}
                  <div className="space-y-3 border border-white/10 bg-white/[0.025] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-semibold tracking-wider text-sky-200 uppercase">
                        Boresight Offset Trim
                      </span>
                      <button
                        type="button"
                        onClick={handleResetAll}
                        className="inline-flex cursor-pointer items-center gap-1 border border-white/12 bg-white/[0.04] px-2 py-0.5 font-mono text-[9.5px] text-slate-300 hover:text-white"
                      >
                        <EpochResetIcon className="h-3 w-3" />
                        Reset 0°
                      </button>
                    </div>

                    {/* Azimuth Trim */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between font-mono text-xs">
                        <span className="text-slate-300">Azimuth (Heading)</span>
                        <strong className="text-sky-200 tabular-nums">
                          {calibration.azimuthOffsetDeg >= 0 ? "+" : ""}
                          {calibration.azimuthOffsetDeg.toFixed(1)}°
                        </strong>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 font-mono text-xs">
                        {[
                          { label: "-5°", d: -5 },
                          { label: "-1°", d: -1 },
                          { label: "+1°", d: 1 },
                          { label: "+5°", d: 5 },
                        ].map((b) => (
                          <button
                            key={b.label}
                            type="button"
                            onClick={() => adjustTrim(b.d, 0)}
                            className="h-9 cursor-pointer border border-white/12 bg-white/[0.05] text-white hover:bg-sky-400/18 active:scale-95"
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Altitude Pitch Trim */}
                    <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
                      <div className="flex items-center justify-between font-mono text-xs">
                        <span className="text-slate-300">Altitude (Pitch Trim)</span>
                        <strong className="text-sky-200 tabular-nums">
                          {calibration.altitudeOffsetDeg >= 0 ? "+" : ""}
                          {calibration.altitudeOffsetDeg.toFixed(1)}°
                        </strong>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 font-mono text-xs">
                        {[
                          { label: "-1°", d: -1 },
                          { label: "-0.2°", d: -0.2 },
                          { label: "+0.2°", d: 0.2 },
                          { label: "+1°", d: 1 },
                        ].map((b) => (
                          <button
                            key={b.label}
                            type="button"
                            onClick={() => adjustTrim(0, b.d)}
                            className="h-9 cursor-pointer border border-white/12 bg-white/[0.05] text-white hover:bg-sky-400/18 active:scale-95"
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Quick Cardinal Lock + Active Profile Info */}
                  <div className="flex flex-col justify-between gap-2.5 border border-white/10 bg-white/[0.025] p-3">
                    <div className="space-y-2">
                      <span className="block font-mono text-[10px] font-semibold tracking-wider text-sky-200 uppercase">
                        True Cardinal Alignment
                      </span>
                      <p className="text-[11px] leading-relaxed text-slate-300">
                        Aim your phone toward a known true compass bearing (using a physical compass or landmark) and tap to lock heading immediately:
                      </p>
                      <div className="grid grid-cols-4 gap-1.5 font-mono text-xs">
                        {[
                          { label: "N 0°", az: 0 },
                          { label: "E 90°", az: 90 },
                          { label: "S 180°", az: 180 },
                          { label: "W 270°", az: 270 },
                        ].map((c) => (
                          <button
                            key={c.label}
                            type="button"
                            disabled={!gyroEnabled || !liveRawPose}
                            onClick={() => handleAlignCardinal(c.az, c.label)}
                            className="h-10 cursor-pointer border border-sky-300/30 bg-sky-400/12 font-semibold text-sky-100 hover:bg-sky-400/24 active:scale-95 disabled:opacity-45"
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="border border-white/[0.08] bg-black/30 px-2.5 py-2 font-mono text-[9.5px] text-slate-400">
                      <div>
                        Method: <strong className="text-slate-200 uppercase">{calibration.method}</strong>
                        {calibration.referenceTargetName ? ` (${calibration.referenceTargetName})` : ""}
                      </div>
                      <div className="mt-0.5">
                        Saved:{" "}
                        <span className="text-slate-300">
                          {calibration.calibratedAtIso
                            ? calibration.calibratedAtIso.replace("T", " ").slice(0, 16) + " UTC"
                            : "Default uncalibrated"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </SkyHudFrame>
      </div>
    </div>
  );
}
