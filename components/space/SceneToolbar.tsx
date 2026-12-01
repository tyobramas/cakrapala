"use client";

/**
 * SceneToolbar — Floating Physical-Time Simulation & Camera Control Dock.
 *
 * - Compact Mobile mode (`compact`): single-row non-wrap NASA chamfered `SkyHudFrame`
 *   with a collapsible Time-Speed selector popover so narrow/landscape phones stay airy.
 * - Desktop Web mode: full inline horizontal presets dock (zero regression).
 */

import { useState } from "react";
import {
  AvionicsSlidersIcon,
  ChronoPlayIcon,
  ChronoPauseIcon,
  CelestialTagIcon,
  EpochCalendarIcon,
  EpochResetIcon,
  OrbitTrajectoryIcon,
  OpticalZoomInIcon,
  OpticalZoomOutIcon,
  VisorHideHudIcon,
} from "@/components/mobile/BumantaraSpaceIcons";
import { CometOrbitIcon } from "@/components/sky/SkyPremiumIcons";
import SkyHudFrame from "@/components/sky/SkyHudFrame";
import {
  SOLAR_TIME_PRESETS,
  type SolarTimePresetId,
} from "@/lib/astronomy/solarSystemPhysics";
import { triggerLightHaptic } from "@/lib/mobile/nativeBridge";

type Props = {
  isPaused: boolean;
  timePresetId: SolarTimePresetId;
  showOrbits: boolean;
  showLabels: boolean;
  showComets?: boolean;
  compact?: boolean;
  onTogglePause: () => void;
  onTimePresetChange: (presetId: SolarTimePresetId) => void;
  onToggleOrbits: () => void;
  onToggleLabels: () => void;
  onToggleComets?: () => void;
  onOpenChronoModal?: (tab: "chrono" | "distance") => void;
  onResetCamera: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onEnterViewMode?: () => void;
};

export default function SceneToolbar({
  isPaused,
  timePresetId,
  showOrbits,
  showLabels,
  showComets = true,
  compact = false,
  onTogglePause,
  onTimePresetChange,
  onToggleOrbits,
  onToggleLabels,
  onToggleComets,
  onOpenChronoModal,
  onResetCamera,
  onZoomIn,
  onZoomOut,
  onEnterViewMode,
}: Props) {
  const [speedOpen, setSpeedOpen] = useState(false);

  const activePreset =
    SOLAR_TIME_PRESETS.find((p) => p.id === timePresetId) ??
    SOLAR_TIME_PRESETS[2];

  if (compact) {
    return (
      <div className="relative flex flex-col items-center">
        {/* Compact Speed Preset Popover */}
        {speedOpen && (
          <>
            <div
              onClick={() => setSpeedOpen(false)}
              className="fixed inset-0 z-20"
              aria-hidden="true"
            />
            <div className="relative z-30 mb-2">
              <SkyHudFrame chamferPx={10} tone="cyan" density="frosted" accentNotches>
                <div className="flex items-center gap-1 px-2 py-1.5 font-mono text-[10px]">
                  <span className="px-1.5 text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                    RATE
                  </span>
                  {SOLAR_TIME_PRESETS.map((preset) => {
                    const isAct = preset.id === timePresetId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          void triggerLightHaptic();
                          onTimePresetChange(preset.id);
                          setSpeedOpen(false);
                        }}
                        className={`cursor-pointer border px-2.5 py-1 font-medium whitespace-nowrap transition-all active:scale-95 ${
                          isAct
                            ? "border-sky-300/65 bg-sky-400/22 text-white"
                            : "border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </SkyHudFrame>
            </div>
          </>
        )}

        {/* Single-Row Non-Wrap Chamfered Flight Dock */}
        <SkyHudFrame chamferPx={10} tone="cyan" accentNotches className="h-10">
          <div
            className="flex h-full flex-nowrap items-center gap-0.5 px-1.5 font-mono text-[10px]"
            role="toolbar"
            aria-label="3D Solar System Simulation Controls"
          >
            {/* Play / Pause */}
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                onTogglePause();
              }}
              aria-label={isPaused ? "Resume Simulation" : "Pause Simulation"}
              title={isPaused ? "Resume Simulation" : "Pause Simulation"}
              className={`flex h-8 cursor-pointer items-center gap-1.5 px-2.5 font-semibold tracking-[0.12em] uppercase transition-all active:scale-95 ${
                isPaused
                  ? "bg-amber-400/22 text-amber-200"
                  : "bg-sky-400/18 text-white"
              }`}
            >
              {isPaused ? (
                <ChronoPlayIcon className="h-3.5 w-3.5" />
              ) : (
                <ChronoPauseIcon className="h-3.5 w-3.5" />
              )}
              <span className="hidden xs:inline sm:inline">
                {isPaused ? "Play" : "Pause"}
              </span>
            </button>

            <span className="mx-0.5 h-4 w-px bg-sky-200/18" />

            {/* Compact Speed Selector Trigger */}
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                setSpeedOpen((prev) => !prev);
              }}
              aria-expanded={speedOpen}
              title="Simulation Time Rate"
              className={`flex h-8 cursor-pointer items-center gap-1 px-2.5 font-medium whitespace-nowrap transition-colors active:scale-95 ${
                speedOpen || timePresetId === "live"
                  ? "bg-sky-400/16 text-sky-200"
                  : "text-slate-200 hover:bg-white/[0.07] hover:text-white"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  timePresetId === "live" ? "bg-emerald-400" : "bg-sky-300"
                }`}
              />
              <span className="tabular-nums">{activePreset.label}</span>
              <span className="text-[8px] opacity-65">{speedOpen ? "▴" : "▾"}</span>
            </button>

            <span className="mx-0.5 h-4 w-px bg-sky-200/18" />

            {/* Toggle Orbits */}
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                onToggleOrbits();
              }}
              aria-label="Toggle Orbits"
              title="Toggle Elliptical VSOP87 Orbits"
              className={`flex h-8 cursor-pointer items-center gap-1 px-2 uppercase transition-colors active:scale-95 ${
                showOrbits
                  ? "bg-sky-400/16 text-sky-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <OrbitTrajectoryIcon className="h-4 w-4" />
              <span className="hidden sm:inline text-[9.5px] tracking-[0.12em]">Orbits</span>
            </button>

            {/* Toggle Labels */}
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                onToggleLabels();
              }}
              aria-label="Toggle Labels"
              title="Toggle Planet Labels"
              className={`flex h-8 cursor-pointer items-center gap-1 px-2 uppercase transition-colors active:scale-95 ${
                showLabels
                  ? "bg-sky-400/16 text-sky-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <CelestialTagIcon className="h-4 w-4" />
              <span className="hidden sm:inline text-[9.5px] tracking-[0.12em]">Labels</span>
            </button>

            {onToggleComets && (
              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  onToggleComets();
                }}
                aria-label="Toggle 3D Comets"
                title="Toggle NASA/JPL 3D Comets"
                className={`flex h-8 cursor-pointer items-center gap-1 px-2 uppercase transition-colors active:scale-95 ${
                  showComets
                    ? "bg-sky-400/16 text-sky-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <CometOrbitIcon className="h-4 w-4" />
                <span className="hidden sm:inline text-[9.5px] tracking-[0.12em]">Comets</span>
              </button>
            )}

            {onOpenChronoModal && (
              <>
                <span className="mx-0.5 h-4 w-px bg-sky-200/18" />
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightHaptic();
                    onOpenChronoModal("chrono");
                  }}
                  aria-label="Custom Epoch Date"
                  title="Jump to Custom Date (1900-2150)"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center text-sky-200 transition-colors hover:bg-sky-400/12 hover:text-white active:scale-90"
                >
                  <EpochCalendarIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightHaptic();
                    onOpenChronoModal("distance");
                  }}
                  aria-label="Inter-Body Distance & Light-Time"
                  title="Measure Distance & Radio Light-Time"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center text-amber-200 transition-colors hover:bg-sky-400/12 hover:text-white active:scale-90"
                >
                  <AvionicsSlidersIcon className="h-4 w-4" />
                </button>
              </>
            )}

            {/* Smooth Zoom Out / In */}
            {(onZoomIn || onZoomOut) && (
              <>
                <span className="mx-0.5 h-4 w-px bg-sky-200/18" />
                {onZoomOut && (
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      onZoomOut();
                    }}
                    aria-label="Zoom out"
                    title="Zoom Out"
                    className="flex h-8 w-8 cursor-pointer items-center justify-center text-slate-200 transition-colors hover:bg-sky-400/12 hover:text-white active:scale-90"
                  >
                    <OpticalZoomOutIcon className="h-4 w-4" />
                  </button>
                )}
                {onZoomIn && (
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      onZoomIn();
                    }}
                    aria-label="Zoom in"
                    title="Zoom In"
                    className="flex h-8 w-8 cursor-pointer items-center justify-center text-slate-200 transition-colors hover:bg-sky-400/12 hover:text-white active:scale-90"
                  >
                    <OpticalZoomInIcon className="h-4 w-4" />
                  </button>
                )}
              </>
            )}

            <span className="mx-0.5 h-4 w-px bg-sky-200/18" />

            {/* Reset Camera */}
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                onResetCamera();
              }}
              aria-label="Reset Camera"
              title="Reset Camera to Heliocentric Overview"
              className="flex h-8 w-8 cursor-pointer items-center justify-center text-slate-200 transition-colors hover:bg-sky-400/12 hover:text-white active:scale-90"
            >
              <EpochResetIcon className="h-4 w-4" />
            </button>

            {/* Immersive Clean View Mode */}
            {onEnterViewMode && (
              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setSpeedOpen(false);
                  onEnterViewMode();
                }}
                aria-label="Hide HUD Controls"
                title="View Mode — Hide HUD"
                className="flex h-8 w-8 cursor-pointer items-center justify-center text-slate-300 transition-colors hover:bg-sky-400/12 hover:text-white active:scale-90"
              >
                <VisorHideHudIcon className="h-4 w-4" />
              </button>
            )}
          </div>
        </SkyHudFrame>
      </div>
    );
  }

  // ── Desktop Web Cakrapala Full Horizontal Toolbar (Zero Regression) ──
  return (
    <div
      className="flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-white/[0.11] bg-[#030714]/58 p-1.5 font-mono text-[11px] backdrop-blur-2xl shadow-[0_14px_44px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.1)]"
      role="toolbar"
      aria-label="3D Solar System Simulation Controls"
    >
      {/* Play / Pause */}
      <button
        type="button"
        onClick={onTogglePause}
        className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[10px] font-semibold tracking-[0.14em] uppercase transition-all ${
          isPaused
            ? "bg-amber-400/90 text-slate-950 hover:bg-amber-300"
            : "bg-white/92 text-slate-950 hover:bg-white"
        }`}
        title={isPaused ? "Resume Simulation (Space)" : "Pause Simulation (Space)"}
      >
        {isPaused ? (
          <ChronoPlayIcon className="h-3.5 w-3.5" />
        ) : (
          <ChronoPauseIcon className="h-3.5 w-3.5" />
        )}
        <span className="hidden sm:inline">{isPaused ? "Play" : "Pause"}</span>
      </button>

      {/* Physical Ephemeris Time Rate Presets */}
      <div className="flex items-center gap-0.5 rounded-full border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5">
        {SOLAR_TIME_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onTimePresetChange(preset.id)}
            className={`cursor-pointer rounded-full px-2 py-1 text-[10px] font-medium whitespace-nowrap transition-all ${
              timePresetId === preset.id
                ? "bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                : "text-slate-400 hover:text-white"
            }`}
            title={`Simulate at ${preset.label}`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="hidden h-4 w-px bg-white/10 sm:block" />

      {/* Toggle Orbits */}
      <button
        type="button"
        onClick={onToggleOrbits}
        className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-medium tracking-[0.12em] uppercase transition-all ${
          showOrbits
            ? "bg-white/12 text-white"
            : "text-slate-400 hover:bg-white/[0.06] hover:text-slate-200"
        }`}
        title="Toggle Elliptical VSOP87 Orbits"
      >
        <OrbitTrajectoryIcon className="h-3.5 w-3.5" />
        <span className="hidden md:inline">Orbits</span>
      </button>

      {/* Toggle Labels */}
      <button
        type="button"
        onClick={onToggleLabels}
        className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-medium tracking-[0.12em] uppercase transition-all ${
          showLabels
            ? "bg-white/12 text-white"
            : "text-slate-400 hover:bg-white/[0.06] hover:text-slate-200"
        }`}
        title="Toggle Planet Labels"
      >
        <CelestialTagIcon className="h-3.5 w-3.5" />
        <span className="hidden md:inline">Labels</span>
      </button>

      {onToggleComets && (
        <button
          type="button"
          onClick={onToggleComets}
          className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-medium tracking-[0.12em] uppercase transition-all ${
            showComets
              ? "bg-white/12 text-white"
              : "text-slate-400 hover:bg-white/[0.06] hover:text-slate-200"
          }`}
          title="Toggle Live NASA/JPL 3D Comets"
        >
          <CometOrbitIcon className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Comets</span>
        </button>
      )}

      {onOpenChronoModal && (
        <>
          <button
            type="button"
            onClick={() => onOpenChronoModal("chrono")}
            className="flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-medium tracking-[0.12em] text-sky-200 uppercase transition-all hover:bg-white/10 hover:text-white"
            title="Jump to Custom Date (1900-2150)"
          >
            <EpochCalendarIcon className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Date</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenChronoModal("distance")}
            className="flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-medium tracking-[0.12em] text-amber-200 uppercase transition-all hover:bg-white/10 hover:text-white"
            title="Inter-Body Distance & Radio Light-Time Calculator"
          >
            <AvionicsSlidersIcon className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Distance</span>
          </button>
        </>
      )}

      {/* Smooth Zoom Out / In */}
      {(onZoomIn || onZoomOut) && (
        <>
          <div className="hidden h-4 w-px bg-white/10 sm:block" />
          <div className="flex items-center gap-0.5">
            {onZoomOut && (
              <button
                type="button"
                onClick={onZoomOut}
                aria-label="Zoom out"
                title="Zoom Out (-)"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <OpticalZoomOutIcon className="h-3.5 w-3.5" />
              </button>
            )}
            {onZoomIn && (
              <button
                type="button"
                onClick={onZoomIn}
                aria-label="Zoom in"
                title="Zoom In (+)"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <OpticalZoomInIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </>
      )}

      {/* Reset Camera */}
      <button
        type="button"
        onClick={onResetCamera}
        className="flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-medium tracking-[0.12em] text-slate-300 uppercase transition-all hover:bg-white/10 hover:text-white"
        title="Reset Camera to Heliocentric Overview (R)"
      >
        <EpochResetIcon className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Reset</span>
      </button>
    </div>
  );
}
