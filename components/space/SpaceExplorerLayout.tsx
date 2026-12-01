"use client";

/**
 * SpaceExplorerLayout — Luxury Minimalist VSOP87 3D Solar System Orrery Workspace.
 *
 * - Mobile / Capacitor (`Bumantara`): Unified NASA Flight-Deck chamfered HUD (`SkyHudFrame`),
 *   100% bespoke space icons (0% native icons), collapsible left `Bodies` drawer so the 3D
 *   canvas stays completely unobstructed, single-row non-wrap compact bottom flight dock,
 *   and immersive HUD hide/restore View Mode.
 * - Desktop Web (`Cakrapala`): Preserves the classic full desktop layout with zero regression.
 */

import { useState, useRef, useCallback, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import SceneToolbar from "./SceneToolbar";
import PlanetInfoPanel from "./PlanetInfoPanel";
import SolarChronoAndDistanceModal from "./SolarChronoAndDistanceModal";
import SkyHudFrame from "@/components/sky/SkyHudFrame";
import type {
  SolarSystemSceneHandle,
  EphemerisSnapshot,
} from "./SolarSystemScene";
import type { PlanetId } from "@/lib/astronomy/types";
import { PLANET_DATA } from "@/lib/astronomy/planetData";
import { DETAILED_PLANET_DATA } from "@/lib/astronomy/planetDetailedData";
import {
  SOLAR_TIME_PRESETS,
  computeInterBodyDistance,
  type SolarTimePresetId,
  type LivePlanetTelemetry,
} from "@/lib/astronomy/solarSystemPhysics";
import {
  fetchOfficialCometCatalog,
  readCachedCometCatalog,
} from "@/lib/astronomy/cometCatalogClient";
import type { CometOrbitalElements } from "@/lib/astronomy/topocentricComets";
import {
  TelemetryBackIcon,
  FlightGuideIcon,
  ReticleCloseIcon,
  CelestialBodiesIcon,
  VisorShowHudIcon,
} from "@/components/mobile/BumantaraSpaceIcons";
import { CometOrbitIcon } from "@/components/sky/SkyPremiumIcons";
import ObservatoryLoader from "@/components/ui/ObservatoryLoader";
import { isCapacitorNative } from "@/lib/mobile/runtime";
import { triggerLightHaptic } from "@/lib/mobile/nativeBridge";

const IS_MOBILE_BUILD = process.env.NEXT_PUBLIC_BUILD_TARGET === "mobile";

const SolarSystemScene = dynamic(() => import("./SolarSystemScene"), {
  ssr: false,
  loading: () => (
    <ObservatoryLoader
      variant="container"
      title={IS_MOBILE_BUILD ? "BUMANTARA" : "CAKRAPALA"}
      subtitle="Initializing VSOP87 planetary orrery"
      className="h-full w-full"
    />
  ),
});

function formatSimDate(d: Date): string {
  const iso = d.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

export default function SpaceExplorerLayout() {
  const isMobileHud = IS_MOBILE_BUILD || isCapacitorNative();

  const [simDate, setSimDate] = useState<Date>(() => new Date());
  const [simDateStr, setSimDateStr] = useState<string>("");
  const [liveTelemetry, setLiveTelemetry] = useState<
    Record<string, LivePlanetTelemetry>
  >({});
  const [showControlsHint, setShowControlsHint] = useState(false);
  const [isBodiesDrawerOpen, setIsBodiesDrawerOpen] = useState(false);
  const [viewMode, setViewMode] = useState(false);
  const [chronoModal, setChronoModal] = useState<{
    open: boolean;
    tab: "chrono" | "distance";
  }>({ open: false, tab: "chrono" });

  const [isPaused, setIsPaused] = useState(false);
  const [timePresetId, setTimePresetId] = useState<SolarTimePresetId>("3d");
  const overviewPresetRef = useRef<SolarTimePresetId>("3d");
  const [showOrbits, setShowOrbits] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showComets, setShowComets] = useState(true);
  const [cometCatalog, setCometCatalog] = useState<CometOrbitalElements[]>(
    () => readCachedCometCatalog()?.comets ?? [],
  );
  const [selectedCometId, setSelectedCometId] = useState<string | null>(null);
  const cometEpochYearRef = useRef<number>(new Date().getUTCFullYear());

  const [selectedPlanetId, setSelectedPlanetId] = useState<PlanetId | null>(
    null
  );
  const sceneRef = useRef<SolarSystemSceneHandle | null>(null);

  const activePreset =
    SOLAR_TIME_PRESETS.find((p) => p.id === timePresetId) ??
    SOLAR_TIME_PRESETS[2];

  const syncCometsForDate = useCallback(async (targetDate: Date) => {
    const year = targetDate.getUTCFullYear();
    cometEpochYearRef.current = year;
    const cached = readCachedCometCatalog(targetDate);
    if (cached && cached.comets.length > 0) {
      setCometCatalog(cached.comets);
    }
    const snap = await fetchOfficialCometCatalog(targetDate, false);
    if (snap && snap.comets.length > 0 && cometEpochYearRef.current === year) {
      setCometCatalog(snap.comets);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchOfficialCometCatalog(new Date(), false).then((snap) => {
      if (active && snap && snap.comets.length > 0) {
        setCometCatalog(snap.comets);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleEphemerisUpdate = useCallback((snapshot: EphemerisSnapshot) => {
    setSimDate(snapshot.simDate);
    setSimDateStr(formatSimDate(snapshot.simDate));
    setLiveTelemetry(snapshot.telemetry);
  }, []);

  const handleTogglePause = useCallback(() => {
    setIsPaused((prev) => !prev);
  }, []);

  const handleTimePresetChange = useCallback(
    (presetId: SolarTimePresetId) => {
      setTimePresetId(presetId);
      if (!selectedPlanetId) {
        overviewPresetRef.current = presetId;
      }
      if (presetId === "live") {
        sceneRef.current?.syncToNow();
        setIsPaused(false);
      }
    },
    [selectedPlanetId]
  );

  const handleSyncToNow = useCallback(() => {
    const now = new Date();
    setTimePresetId("live");
    overviewPresetRef.current = "live";
    setIsPaused(false);
    sceneRef.current?.syncToNow();
    if (cometEpochYearRef.current !== now.getUTCFullYear()) {
      void syncCometsForDate(now);
    }
  }, [syncCometsForDate]);

  const handleApplyEpochDate = useCallback(
    async (targetDate: Date) => {
      setIsPaused(true);
      setTimePresetId("1h");
      overviewPresetRef.current = "1h";
      sceneRef.current?.setEpochDate(targetDate);
      if (cometEpochYearRef.current !== targetDate.getUTCFullYear()) {
        await syncCometsForDate(targetDate);
      }
    },
    [syncCometsForDate],
  );

  const handleToggleComets = useCallback(() => {
    setShowComets((prev) => !prev);
  }, []);

  const handleToggleOrbits = useCallback(() => {
    setShowOrbits((prev) => !prev);
  }, []);

  const handleToggleLabels = useCallback(() => {
    setShowLabels((prev) => !prev);
  }, []);

  const handleResetCamera = useCallback(() => {
    setSelectedPlanetId(null);
    setSelectedCometId(null);
    setTimePresetId(overviewPresetRef.current);
    sceneRef.current?.resetCamera();
  }, []);

  const handleCometSelected = useCallback((cometId: string | null) => {
    setIsBodiesDrawerOpen(false);
    setSelectedPlanetId(null);
    setSelectedCometId(cometId);
    if (cometId) {
      setShowComets(true);
      sceneRef.current?.focusComet(cometId);
    } else {
      sceneRef.current?.deselectPlanet();
    }
  }, []);

  const handlePlanetSelected = useCallback((planetId: PlanetId | null) => {
    setIsBodiesDrawerOpen(false);
    setSelectedCometId(null);
    setSelectedPlanetId((prev) => {
      if (planetId && !prev) {
        // Automatically slow down to calm 1 H/s when focusing a planet for inspection
        // (Earth spins 1 rev / 24s — 100% physically exact at 1 H/s!)
        setTimePresetId((cur) => {
          overviewPresetRef.current = cur;
          return cur === "live" ? "live" : "1h";
        });
      } else if (!planetId && prev) {
        setTimePresetId(overviewPresetRef.current);
      }
      return planetId;
    });
  }, []);

  const handleDeselectPlanet = useCallback(() => {
    setSelectedPlanetId(null);
    setTimePresetId(overviewPresetRef.current);
    sceneRef.current?.deselectPlanet();
  }, []);

  const handleZoomIn = useCallback(() => {
    sceneRef.current?.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    sceneRef.current?.zoomOut();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === "Escape") {
        if (viewMode) {
          setViewMode(false);
          return;
        }
        setShowControlsHint(false);
        setIsBodiesDrawerOpen(false);
        handleDeselectPlanet();
      } else if (e.code === "Space") {
        e.preventDefault();
        handleTogglePause();
      } else if (e.key === "+" || e.key === "=") {
        handleZoomIn();
      } else if (e.key === "-" || e.key === "_") {
        handleZoomOut();
      } else if (e.key === "r" || e.key === "R") {
        handleResetCamera();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    viewMode,
    handleDeselectPlanet,
    handleTogglePause,
    handleZoomIn,
    handleZoomOut,
    handleResetCamera,
  ]);

  useEffect(() => {
    const onNativeBack = (e: Event) => {
      if (viewMode) {
        e.preventDefault();
        setViewMode(false);
        return;
      }
      if (isBodiesDrawerOpen) {
        e.preventDefault();
        setIsBodiesDrawerOpen(false);
        return;
      }
      if (showControlsHint) {
        e.preventDefault();
        setShowControlsHint(false);
        return;
      }
      if (selectedPlanetId) {
        e.preventDefault();
        handleDeselectPlanet();
      }
    };
    window.addEventListener("cakrapala:back", onNativeBack);
    return () => window.removeEventListener("cakrapala:back", onNativeBack);
  }, [
    viewMode,
    isBodiesDrawerOpen,
    showControlsHint,
    selectedPlanetId,
    handleDeselectPlanet,
  ]);

  const detailedPlanet = selectedPlanetId
    ? DETAILED_PLANET_DATA[selectedPlanetId]
    : null;
  const activeTelemetry = selectedPlanetId
    ? liveTelemetry[selectedPlanetId] ?? null
    : null;
  const selectedComet = selectedCometId
    ? cometCatalog.find((c) => c.id === selectedCometId) ?? null
    : null;
  const selectedCometSunDist = selectedComet
    ? computeInterBodyDistance("sun", `comet:${selectedComet.id}`, simDate, cometCatalog)
    : null;
  const selectedCometEarthDist = selectedComet
    ? computeInterBodyDistance("earth", `comet:${selectedComet.id}`, simDate, cometCatalog)
    : null;

  return (
    <div className="relative flex h-[100dvh] w-screen flex-col justify-between overflow-hidden bg-[#01030a] font-sans text-slate-100 select-none">
      {/* ── 1. Top Header Bar (Mobile Chamfered Flight-Deck vs Desktop Luxury Bar) ── */}
      {!viewMode && (
        <header className="pointer-events-none fixed inset-x-0 top-0 z-40 px-2.5 pt-2 px-safe pt-safe sm:px-3 sm:pt-2.5">
          {isMobileHud ? (
            <div className="pointer-events-auto flex w-full items-center justify-between gap-2">
              {/* Top-Left: Chamfered Back + Brand Capsule */}
              <SkyHudFrame chamferPx={9} className="h-9 shrink-0">
                <div className="flex h-full items-center pr-3 pl-1">
                  <Link
                    href="/"
                    onClick={() => void triggerLightHaptic()}
                    aria-label="Back to Home"
                    title="Back to Home"
                    className="group inline-flex h-7 w-7 items-center justify-center text-slate-100 transition-colors hover:bg-sky-400/14 hover:text-white active:scale-90"
                  >
                    <TelemetryBackIcon className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
                  </Link>
                  <span className="mx-1 h-3.5 w-px bg-sky-200/20" />
                  <div className="flex items-center gap-1.5 pl-0.5">
                    <Image
                      src="/bumantara-icon.jpg"
                      alt="Bumantara"
                      width={20}
                      height={20}
                      className="h-5 w-5 rounded-full object-cover ring-1 ring-sky-300/45"
                    />
                    <span className="font-[family-name:var(--font-orbitron)] text-[10px] font-medium tracking-[0.18em] text-white/95">
                      SOLAR SYSTEM
                    </span>
                  </div>
                </div>
              </SkyHudFrame>

              {/* Center: Single Slim Telemetry & Epoch Bar */}
              <SkyHudFrame
                chamferPx={9}
                tone="cyan"
                accentNotches
                className="h-9 min-w-0"
              >
                <div className="flex h-full items-center gap-2 px-3 font-mono text-[9.5px]">
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      detailedPlanet
                        ? "bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.85)]"
                        : timePresetId === "live"
                          ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                          : "bg-sky-300/85"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      setChronoModal({ open: true, tab: "chrono" });
                    }}
                    className="flex cursor-pointer items-center gap-1.5 text-left hover:opacity-90 active:scale-95"
                    title="Open Custom Date & Distance Calculator"
                  >
                    <span className="truncate font-medium tracking-[0.16em] text-white uppercase">
                      {selectedComet
                        ? selectedComet.name
                        : detailedPlanet
                          ? detailedPlanet.name
                          : "Heliocentric"}
                    </span>
                    <span className="hidden text-white/20 sm:inline">·</span>
                    <span className="hidden truncate text-slate-300 tabular-nums sm:inline">
                      {selectedComet && selectedCometSunDist
                        ? `${selectedCometSunDist.distanceAu.toFixed(2)} AU`
                        : detailedPlanet && activeTelemetry
                          ? `${activeTelemetry.distanceAU.toFixed(3)} AU · ${activeTelemetry.velocityKmS.toFixed(1)} km/s`
                          : simDateStr || "VSOP87 · J2000"}
                    </span>
                  </button>
                  {timePresetId !== "live" && (
                    <button
                      type="button"
                      onClick={() => {
                        void triggerLightHaptic();
                        handleSyncToNow();
                      }}
                      className="ml-0.5 shrink-0 cursor-pointer border border-sky-300/35 bg-sky-400/16 px-2 py-0.5 text-[8.5px] font-semibold tracking-[0.14em] text-sky-100 uppercase transition-colors hover:bg-sky-400/28 active:scale-95"
                      title="Sync to real-time UTC"
                    >
                      Live
                    </button>
                  )}
                </div>
              </SkyHudFrame>

              {/* Top-Right: Controls Guide Trigger */}
              <SkyHudFrame
                chamferPx={8}
                tone={showControlsHint ? "cyan" : "default"}
                className="h-9 w-9 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightHaptic();
                    setShowControlsHint((v) => !v);
                  }}
                  aria-label="Navigation Controls Guide"
                  title="Camera & Gesture Controls"
                  className="flex h-full w-full cursor-pointer items-center justify-center text-sky-200 transition-colors hover:bg-sky-400/14 hover:text-white active:scale-90"
                >
                  {showControlsHint ? (
                    <ReticleCloseIcon className="h-4 w-4" />
                  ) : (
                    <FlightGuideIcon className="h-4 w-4" />
                  )}
                </button>
              </SkyHudFrame>
            </div>
          ) : (
            <div className="pointer-events-auto flex w-full items-center justify-between gap-2">
              {/* Desktop Web Top-Left Corner */}
              <div className="flex h-10 shrink-0 items-center rounded-full border border-white/[0.12] bg-[#030714]/76 p-1 pr-3.5 backdrop-blur-2xl shadow-[0_8px_28px_rgba(0,0,0,0.45)] lg:h-8 lg:p-0.5 lg:pr-3">
                <Link
                  href="/"
                  aria-label="Back to Home"
                  title="Back to Home"
                  className="group inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/[0.10] hover:text-white active:scale-95 lg:h-7 lg:w-7"
                >
                  <TelemetryBackIcon className="h-4 w-4 transition-transform group-hover:-translate-x-0.5 lg:h-3.5 lg:w-3.5" />
                </Link>

                <span className="mx-1 h-4 w-px bg-white/[0.12] lg:h-3.5" />

                <div className="flex items-center gap-1.5 pl-1">
                  <Image
                    src="/cakrapala1.png"
                    alt="Cakrapala"
                    width={18}
                    height={18}
                    className="h-[18px] w-[18px] rounded-full object-contain opacity-95"
                  />
                  <span className="font-[family-name:var(--font-orbitron)] text-[10.5px] font-medium tracking-[0.18em] text-white/95 lg:text-[10px]">
                    SOLAR SYSTEM
                  </span>
                </div>
              </div>

              {/* Desktop Web Center: Quiet Focus Status Pill */}
              <div className="hidden h-8 items-center gap-2 rounded-full border border-white/[0.09] bg-[#030714]/55 px-3.5 backdrop-blur-2xl md:flex">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    detailedPlanet
                      ? "bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.85)]"
                      : "bg-emerald-400/90 shadow-[0_0_8px_rgba(52,211,153,0.7)]"
                  }`}
                />
                <span className="font-mono text-[10px] font-medium tracking-[0.2em] text-white/90 uppercase">
                  {detailedPlanet ? detailedPlanet.name : "Heliocentric Orrery"}
                </span>
                <span className="text-white/20">·</span>
                <span className="font-mono text-[10px] tracking-[0.12em] text-slate-400 uppercase">
                  {detailedPlanet
                    ? activeTelemetry
                      ? `${activeTelemetry.distanceAU.toFixed(3)} AU · ${activeTelemetry.velocityKmS.toFixed(2)} km/s`
                      : detailedPlanet.classification
                    : "VSOP87 · J2000"}
                </span>
              </div>

              {/* Desktop Web Right: Live Ephemeris Date Clock + Sync Now + Controls Guide */}
              <div className="flex items-center gap-1.5">
                <div className="hidden h-8 items-center gap-2 rounded-full border border-white/[0.09] bg-[#030714]/55 pr-1.5 pl-3 font-mono text-[10px] tracking-[0.08em] text-slate-300 backdrop-blur-2xl sm:flex">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      timePresetId === "live"
                        ? "bg-emerald-400"
                        : "bg-sky-300/80"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setChronoModal({ open: true, tab: "chrono" })}
                    className="cursor-pointer text-white/90 tabular-nums hover:text-sky-200"
                    title="Jump to Custom Date (1900-2150)"
                  >
                    {simDateStr || "Syncing Epoch..."}
                  </button>
                  {timePresetId !== "live" && (
                    <button
                      type="button"
                      onClick={handleSyncToNow}
                      className="ml-0.5 cursor-pointer rounded-full border border-white/15 bg-white/[0.07] px-2 py-0.5 text-[9px] tracking-[0.14em] text-sky-200 uppercase transition-colors hover:bg-white/15 hover:text-white"
                      title="Jump back to current real-time UTC"
                    >
                      Now
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowControlsHint((v) => !v)}
                  aria-label="Navigation Controls Guide"
                  title="Camera & Gesture Controls"
                  className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border backdrop-blur-2xl transition-all ${
                    showControlsHint
                      ? "border-white/35 bg-white/15 text-white"
                      : "border-white/[0.10] bg-[#030714]/60 text-slate-300 hover:border-white/25 hover:bg-white/[0.1] hover:text-white"
                  }`}
                >
                  {showControlsHint ? (
                    <ReticleCloseIcon className="h-3.5 w-3.5" />
                  ) : (
                    <FlightGuideIcon className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Controls Guide Popover */}
          {showControlsHint && (
            <div className="pointer-events-auto absolute top-13 right-3 z-50 w-72">
              {isMobileHud ? (
                <SkyHudFrame chamferPx={12} tone="cyan" density="frosted" accentNotches>
                  <div className="w-full p-3.5 text-xs">
                    <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-1.5">
                      <span className="font-mono text-[10px] font-medium tracking-[0.22em] text-sky-200 uppercase">
                        Flight Controls
                      </span>
                      <span className="font-mono text-[9px] text-slate-400">
                        TOUCH GESTURES
                      </span>
                    </div>
                    <ul className="space-y-1.5 text-[11px] text-slate-300">
                      <li className="flex justify-between gap-2">
                        <span className="text-slate-400">Orbit / Rotate</span>
                        <span className="font-mono text-white/90">1 Finger Drag</span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span className="text-slate-400">Zoom</span>
                        <span className="font-mono text-white/90">Pinch In / Out</span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span className="text-slate-400">Pan / Move</span>
                        <span className="font-mono text-white/90">2 Finger Drag</span>
                      </li>
                      <li className="flex justify-between gap-2">
                        <span className="text-slate-400">Focus World</span>
                        <span className="font-mono text-white/90">Tap Planet / Bodies</span>
                      </li>
                    </ul>
                  </div>
                </SkyHudFrame>
              ) : (
                <div className="rounded-2xl border border-white/12 bg-[#040814]/88 p-4 text-xs backdrop-blur-2xl shadow-[0_20px_60px_rgba(0,0,0,0.75)]">
                  <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
                    <span className="font-mono text-[10px] font-medium tracking-[0.22em] text-white/90 uppercase">
                      Camera Controls
                    </span>
                    <span className="font-mono text-[9px] text-slate-400">
                      MOUSE · TOUCH
                    </span>
                  </div>
                  <ul className="space-y-2 text-[11px] text-slate-300">
                    <li className="flex justify-between gap-2">
                      <span className="text-slate-400">Orbit / Rotate</span>
                      <span className="font-mono text-white/90">Left Drag · 1 Finger</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span className="text-slate-400">Zoom</span>
                      <span className="font-mono text-white/90">Scroll · Pinch</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span className="text-slate-400">Pan / Move</span>
                      <span className="font-mono text-white/90">Right Drag · 2 Fingers</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span className="text-slate-400">Focus World</span>
                      <span className="font-mono text-white/90">Click / Tap Planet</span>
                    </li>
                    <li className="flex justify-between gap-2">
                      <span className="text-slate-400">Shortcuts</span>
                      <span className="font-mono text-white/90">Space · R · Esc</span>
                    </li>
                  </ul>
                </div>
              )}
            </div>
          )}
        </header>
      )}

      {/* ── 2. Full-Viewport 3D Babylon.js Solar System Canvas ───────────── */}
      <div className="absolute inset-0 z-0">
        <SolarSystemScene
          ref={sceneRef}
          isPaused={isPaused}
          daysPerSecond={activePreset.daysPerSec}
          showOrbits={showOrbits}
          showLabels={showLabels}
          showComets={showComets}
          comets={cometCatalog}
          selectedPlanetId={selectedPlanetId}
          onPlanetSelected={handlePlanetSelected}
          onCometSelected={handleCometSelected}
          onEphemerisUpdate={handleEphemerisUpdate}
        />
      </div>

      {/* ── 3A. Mobile Collapsible Left "Bodies" Edge Drawer ─────────────── */}
      {isMobileHud && !viewMode && (
        <>
          {isBodiesDrawerOpen && (
            <div
              onClick={() => setIsBodiesDrawerOpen(false)}
              className="fixed inset-0 z-25 bg-black/25"
              aria-hidden="true"
            />
          )}

          <div className="pointer-events-none fixed top-1/2 left-2.5 z-30 -translate-y-1/2 pl-safe">
            {!isBodiesDrawerOpen ? (
              <div className="pointer-events-auto">
                <SkyHudFrame
                  chamferPx={9}
                  tone={selectedPlanetId ? "cyan" : "default"}
                  accentNotches
                >
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      setIsBodiesDrawerOpen(true);
                    }}
                    aria-label="Open Celestial Bodies Selector"
                    title="Select Sun or Planet"
                    className="flex cursor-pointer flex-col items-center gap-1.5 px-2 py-2.5 text-sky-200 transition-colors hover:bg-sky-400/12 hover:text-white active:scale-95"
                  >
                    {selectedPlanetId ? (
                      <div className="h-5 w-5 overflow-hidden rounded-full border border-sky-300/60">
                        <img
                          src={`/textures/planets/${selectedPlanetId}.jpg`}
                          alt={selectedPlanetId}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ) : (
                      <CelestialBodiesIcon className="h-4.5 w-4.5" />
                    )}
                    <span className="font-mono text-[8px] font-semibold tracking-[0.2em] uppercase [writing-mode:vertical-rl]">
                      Bodies
                    </span>
                  </button>
                </SkyHudFrame>
              </div>
            ) : (
              <div className="pointer-events-auto w-46">
                <SkyHudFrame
                  chamferPx={12}
                  tone="cyan"
                  density="frosted"
                  accentNotches
                >
                  <aside
                    aria-label="Celestial Bodies Navigation"
                    className="flex max-h-[70dvh] w-full flex-col p-2.5"
                  >
                    <div className="mb-1.5 flex items-center justify-between border-b border-white/[0.08] px-1 pb-1.5">
                      <span className="font-mono text-[9px] font-semibold tracking-[0.22em] text-sky-200 uppercase">
                        Bodies
                      </span>
                      <div className="flex items-center gap-1.5">
                        {selectedPlanetId && (
                          <button
                            type="button"
                            onClick={() => {
                              void triggerLightHaptic();
                              handleDeselectPlanet();
                              setIsBodiesDrawerOpen(false);
                            }}
                            className="cursor-pointer border border-sky-300/35 bg-sky-400/14 px-1.5 py-0.5 font-mono text-[8.5px] tracking-[0.12em] text-sky-100 uppercase active:scale-95"
                          >
                            All
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsBodiesDrawerOpen(false)}
                          aria-label="Close Bodies Drawer"
                          className="flex h-6 w-6 cursor-pointer items-center justify-center border border-white/12 bg-white/[0.04] text-slate-300 hover:text-white active:scale-90"
                        >
                          <ReticleCloseIcon className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-0.5 overflow-y-auto pr-0.5">
                      {/* Sun */}
                      <button
                        type="button"
                        onClick={() => {
                          void triggerLightHaptic();
                          handlePlanetSelected("sun");
                        }}
                        className={`flex cursor-pointer items-center justify-between px-2 py-1.5 text-left transition-all active:scale-[0.98] ${
                          selectedPlanetId === "sun"
                            ? "border border-sky-300/45 bg-sky-400/18 text-white"
                            : "border border-transparent text-slate-200 hover:bg-white/[0.06]"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <div className="h-4.5 w-4.5 shrink-0 overflow-hidden rounded-full border border-amber-300/55">
                            <img
                              src="/textures/planets/sun.jpg"
                              alt="Sun"
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <span className="text-[11px] font-medium">Sun</span>
                        </div>
                        <span className="font-mono text-[8.5px] text-amber-300/80 uppercase">
                          G2V
                        </span>
                      </button>

                      {/* 8 Planets */}
                      {PLANET_DATA.map((planet) => {
                        const active = selectedPlanetId === planet.id;
                        const liveAu = liveTelemetry[planet.id]?.distanceAU;
                        const displayAu = liveAu ?? planet.realSemiMajorAxisAU;
                        return (
                          <button
                            key={planet.id}
                            type="button"
                            onClick={() => {
                              void triggerLightHaptic();
                              handlePlanetSelected(planet.id);
                            }}
                            className={`flex cursor-pointer items-center justify-between px-2 py-1.5 text-left transition-all active:scale-[0.98] ${
                              active
                                ? "border border-sky-300/45 bg-sky-400/18 text-white"
                                : "border border-transparent text-slate-200 hover:bg-white/[0.06]"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <div className="h-4.5 w-4.5 shrink-0 overflow-hidden rounded-full border border-white/25">
                                <img
                                  src={`/textures/planets/${planet.id}.jpg`}
                                  alt={planet.name}
                                  className="h-full w-full object-cover"
                                />
                              </div>
                              <span className="text-[11px] font-medium">
                                {planet.name}
                              </span>
                            </div>
                            <span className="font-mono text-[8.5px] text-slate-400 tabular-nums">
                              {displayAu >= 10
                                ? displayAu.toFixed(1)
                                : displayAu.toFixed(2)}{" "}
                              AU
                            </span>
                          </button>
                        );
                      })}

                      {/* Active NASA/JPL 3D Comets */}
                      {cometCatalog.length > 0 && (
                        <>
                          <div className="mt-1.5 mb-0.5 border-t border-white/[0.08] px-1.5 pt-1.5 font-mono text-[8.5px] tracking-[0.18em] text-cyan-200/80 uppercase">
                            JPL Comets ({Math.min(10, cometCatalog.length)})
                          </div>
                          {cometCatalog.slice(0, 8).map((c) => {
                            const active = selectedCometId === c.id;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  void triggerLightHaptic();
                                  handleCometSelected(c.id);
                                }}
                                className={`flex cursor-pointer items-center justify-between px-2 py-1.5 text-left transition-all active:scale-[0.98] ${
                                  active
                                    ? "border border-cyan-300/45 bg-cyan-400/18 text-white"
                                    : "border border-transparent text-slate-200 hover:bg-white/[0.06]"
                                }`}
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <CometOrbitIcon className="h-4 w-4 shrink-0" />
                                  <span className="truncate text-[10.5px] font-medium">
                                    {c.name}
                                  </span>
                                </div>
                                <span className="shrink-0 font-mono text-[8.5px] text-cyan-200/80 tabular-nums">
                                  q {c.q.toFixed(2)}
                                </span>
                              </button>
                            );
                          })}
                        </>
                      )}
                    </div>
                  </aside>
                </SkyHudFrame>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── 3B. Desktop Web Responsive Planet Controls (Zero Web Regression) ── */}
      {!isMobileHud && (
        <>
          {/* Web Small-Viewport Strip (< lg) */}
          <div className="pointer-events-none fixed inset-x-0 top-12 z-30 flex px-safe lg:hidden">
            <div className="no-scrollbar pointer-events-auto flex w-full items-center gap-1.5 overflow-x-auto rounded-full border border-white/[0.08] bg-[#030714]/65 p-1 backdrop-blur-xl">
              <button
                type="button"
                onClick={() => handlePlanetSelected("sun")}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-medium tracking-wider uppercase transition-all ${
                  selectedPlanetId === "sun"
                    ? "bg-white/15 text-white"
                    : "text-slate-300"
                }`}
              >
                <img
                  src="/textures/planets/sun.jpg"
                  alt="Sun"
                  className="h-3.5 w-3.5 rounded-full object-cover"
                />
                <span>Sun</span>
              </button>
              {PLANET_DATA.map((planet) => (
                <button
                  key={planet.id}
                  type="button"
                  onClick={() => handlePlanetSelected(planet.id)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-medium tracking-wider uppercase transition-all ${
                    selectedPlanetId === planet.id
                      ? "bg-white/15 text-white"
                      : "text-slate-300"
                  }`}
                >
                  <img
                    src={`/textures/planets/${planet.id}.jpg`}
                    alt={planet.name}
                    className="h-3.5 w-3.5 rounded-full object-cover"
                  />
                  <span>{planet.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Web Desktop Left Celestial Selector Rail (lg+) */}
          <aside
            aria-label="Celestial Bodies Navigation"
            className="pointer-events-auto fixed top-20 left-5 z-30 hidden max-h-[calc(100vh-156px)] w-56 flex-col overflow-y-auto rounded-2xl border border-white/[0.08] bg-[#030714]/42 p-2.5 backdrop-blur-2xl shadow-[0_16px_48px_rgba(0,0,0,0.45)] lg:flex"
          >
            <div className="mb-1.5 flex items-center justify-between px-2.5 pt-0.5 pb-1">
              <span className="font-mono text-[9px] font-medium tracking-[0.24em] text-slate-400 uppercase">
                Celestial Bodies
              </span>
              {selectedPlanetId && (
                <button
                  type="button"
                  onClick={handleDeselectPlanet}
                  className="cursor-pointer font-mono text-[9px] tracking-[0.14em] text-sky-300/90 uppercase transition-colors hover:text-white"
                >
                  Overview
                </button>
              )}
            </div>

            <div className="flex flex-col gap-0.5">
              {/* Sun */}
              <button
                type="button"
                onClick={() => handlePlanetSelected("sun")}
                className={`group flex cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left transition-all ${
                  selectedPlanetId === "sun"
                    ? "bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                    : "text-slate-300/85 hover:bg-white/[0.05] hover:text-white"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="h-5 w-5 shrink-0 overflow-hidden rounded-full border border-amber-300/50 shadow-[0_0_10px_rgba(251,191,36,0.3)]">
                    <img
                      src="/textures/planets/sun.jpg"
                      alt="Sun"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <span className="text-[11px] font-medium tracking-[0.06em]">
                    Sun
                  </span>
                </div>
                <span className="font-mono text-[9px] tracking-wider text-amber-300/75 uppercase">
                  G2V
                </span>
              </button>

              {/* 8 Planets with live VSOP87 distance in AU */}
              {PLANET_DATA.map((planet) => {
                const active = selectedPlanetId === planet.id;
                const liveAu = liveTelemetry[planet.id]?.distanceAU;
                const displayAu = liveAu ?? planet.realSemiMajorAxisAU;
                return (
                  <button
                    key={planet.id}
                    type="button"
                    onClick={() => handlePlanetSelected(planet.id)}
                    className={`group flex cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 text-left transition-all ${
                      active
                        ? "bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                        : "text-slate-300/85 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="h-5 w-5 shrink-0 overflow-hidden rounded-full border border-white/25">
                        <img
                          src={`/textures/planets/${planet.id}.jpg`}
                          alt={planet.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <span className="text-[11px] font-medium tracking-[0.04em]">
                        {planet.name}
                      </span>
                    </div>
                    <span className="font-mono text-[9px] text-slate-400 transition-colors group-hover:text-slate-200">
                      {displayAu >= 10
                        ? displayAu.toFixed(2)
                        : displayAu.toFixed(3)}{" "}
                      AU
                    </span>
                  </button>
                );
              })}

              {cometCatalog.length > 0 && (
                <>
                  <div className="mt-2 mb-0.5 border-t border-white/[0.08] px-2 pt-2 font-mono text-[8.5px] tracking-[0.2em] text-cyan-200/80 uppercase">
                    JPL Comets ({Math.min(10, cometCatalog.length)})
                  </div>
                  {cometCatalog.slice(0, 6).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleCometSelected(c.id)}
                      className={`group flex cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 text-left transition-all ${
                        selectedCometId === c.id
                          ? "bg-cyan-400/18 text-white shadow-[inset_0_1px_0_rgba(103,232,249,0.22)]"
                          : "text-slate-300/85 hover:bg-white/[0.05] hover:text-white"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <CometOrbitIcon className="h-4 w-4 shrink-0" />
                        <span className="truncate text-[10.5px] font-medium">{c.name}</span>
                      </div>
                      <span className="shrink-0 font-mono text-[9px] text-cyan-300/80 tabular-nums">
                        {c.q.toFixed(2)}q
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
          </aside>
        </>
      )}

      {/* ── 4. Right Object Inspector with Live Vis-Viva Ephemeris ────────── */}
      {!viewMode && (
        <PlanetInfoPanel
          selectedPlanetId={selectedPlanetId}
          liveTelemetry={activeTelemetry}
          compact={isMobileHud}
          onClose={handleDeselectPlanet}
        />
      )}

      {/* Selected 3D Comet Telemetry Inspector */}
      {!viewMode && selectedComet && !selectedPlanetId && (
        <aside className="pointer-events-auto fixed right-3 bottom-16 z-35 w-[min(92vw,310px)] sm:right-5 sm:bottom-20">
          <SkyHudFrame chamferPx={12} tone="cyan" density="frosted" accentNotches>
            <div className="p-3.5 text-slate-100">
              <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-2">
                <div className="flex items-center gap-2">
                  <CometOrbitIcon className="h-5 w-5 shrink-0" />
                  <div>
                    <span className="block font-mono text-[9px] tracking-[0.18em] text-cyan-300 uppercase">
                      NASA/JPL Comet · {selectedComet.orbitClass}
                    </span>
                    <h3 className="text-sm font-semibold text-white">{selectedComet.name}</h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCometSelected(null)}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center border border-white/12 bg-white/[0.05] text-slate-300 hover:text-white"
                >
                  <ReticleCloseIcon className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono text-[10.5px]">
                <div className="border border-white/[0.08] bg-black/30 px-2.5 py-1.5">
                  <span className="block text-[8.5px] text-slate-400 uppercase">Sun Distance</span>
                  <strong className="text-white tabular-nums">
                    {selectedCometSunDist ? `${selectedCometSunDist.distanceAu.toFixed(3)} AU` : "—"}
                  </strong>
                </div>
                <div className="border border-white/[0.08] bg-black/30 px-2.5 py-1.5">
                  <span className="block text-[8.5px] text-slate-400 uppercase">Earth Range</span>
                  <strong className="text-cyan-200 tabular-nums">
                    {selectedCometEarthDist
                      ? `${selectedCometEarthDist.distanceAu.toFixed(3)} AU`
                      : "—"}
                  </strong>
                </div>
                <div className="border border-white/[0.08] bg-black/30 px-2.5 py-1.5">
                  <span className="block text-[8.5px] text-slate-400 uppercase">Perihelion (q)</span>
                  <strong className="text-white tabular-nums">{selectedComet.q.toFixed(3)} AU</strong>
                </div>
                <div className="border border-white/[0.08] bg-black/30 px-2.5 py-1.5">
                  <span className="block text-[8.5px] text-slate-400 uppercase">1-Way Light Time</span>
                  <strong className="text-amber-200 tabular-nums">
                    {selectedCometEarthDist ? selectedCometEarthDist.lightTimeFormatted : "—"}
                  </strong>
                </div>
              </div>
            </div>
          </SkyHudFrame>
        </aside>
      )}

      {/* ── 5. Bottom Minimal Simulation & Camera Dock ───────────────────── */}
      {!viewMode && (
        <footer className="pointer-events-none fixed inset-x-0 bottom-2 z-30 flex items-center justify-center px-safe pb-safe sm:bottom-3.5 lg:bottom-5">
          <div className="pointer-events-auto">
            <SceneToolbar
              isPaused={isPaused}
              timePresetId={timePresetId}
              showOrbits={showOrbits}
              showLabels={showLabels}
              showComets={showComets}
              compact={isMobileHud}
              onTogglePause={handleTogglePause}
              onTimePresetChange={handleTimePresetChange}
              onToggleOrbits={handleToggleOrbits}
              onToggleLabels={handleToggleLabels}
              onToggleComets={handleToggleComets}
              onOpenChronoModal={(tab) => setChronoModal({ open: true, tab })}
              onResetCamera={handleResetCamera}
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              onEnterViewMode={
                isMobileHud
                  ? () => {
                      setIsBodiesDrawerOpen(false);
                      setShowControlsHint(false);
                      setViewMode(true);
                    }
                  : undefined
              }
            />
          </div>
        </footer>
      )}

      {/* ── 6. Immersive View Mode Restore Button (Sole Control Visible) ─── */}
      {viewMode && (
        <div className="pointer-events-none fixed right-3 bottom-3 z-40 pr-safe pb-safe sm:right-5 sm:bottom-5">
          <div className="pointer-events-auto">
            <SkyHudFrame chamferPx={8} tone="cyan">
              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setViewMode(false);
                }}
                aria-label="Show Solar System Controls"
                title="Show Controls"
                className="flex h-11 w-11 cursor-pointer items-center justify-center text-sky-200 transition-colors hover:bg-sky-400/14 hover:text-white active:scale-90"
              >
                <VisorShowHudIcon className="h-5 w-5" />
              </button>
            </SkyHudFrame>
          </div>
        </div>
      )}

      {/* ── 7. Custom Epoch Chrono (1900-2150) & Inter-Body Distance Calculator ── */}
      <SolarChronoAndDistanceModal
        isOpen={chronoModal.open}
        initialTab={chronoModal.tab}
        onClose={() => setChronoModal((prev) => ({ ...prev, open: false }))}
        simDate={simDate}
        comets={cometCatalog}
        onApplyEpoch={handleApplyEpochDate}
        onSyncNow={handleSyncToNow}
      />
    </div>
  );
}
