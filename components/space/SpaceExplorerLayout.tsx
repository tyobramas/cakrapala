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

import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import SceneToolbar from "./SceneToolbar";
import PlanetInfoPanel from "./PlanetInfoPanel";
import SolarChronoAndDistanceModal from "./SolarChronoAndDistanceModal";
import SkyHudFrame from "@/components/sky/SkyHudFrame";
import mobileStyles from "@/components/sky/SkyMobileControls.module.css";
import { SkyRasterIcon } from "@/components/sky/SkyRasterIcon";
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
import {
  getNaturalSatelliteById,
  solvePlanetocentricMoonState,
} from "@/lib/astronomy/planetaryMoonCatalog";
import type { CometOrbitalElements } from "@/lib/astronomy/topocentricComets";
import {
  TelemetryBackIcon,
  FlightGuideIcon,
  ReticleCloseIcon,
  EpochResetIcon,
  VisorShowHudIcon,
} from "@/components/mobile/BumantaraSpaceIcons";
import { CometOrbitIcon } from "@/components/sky/SkyPremiumIcons";
import ObservatoryLoader from "@/components/ui/ObservatoryLoader";
import { isCapacitorNative } from "@/lib/mobile/runtime";
import { triggerLightHaptic } from "@/lib/mobile/nativeBridge";
import { useProEntitlement } from "@/components/subscription/ProEntitlementProvider";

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

type SolarMobilePopover = null | "menu" | "layers" | "time" | "bodies" | "controls";

function formatSimDate(d: Date): string {
  const iso = d.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

export default function SpaceExplorerLayout() {
  const isMobileHud = IS_MOBILE_BUILD || isCapacitorNative();
  const { isMobileGated, requirePro } = useProEntitlement();

  const [simDate, setSimDate] = useState<Date>(() => new Date());
  const [simDateStr, setSimDateStr] = useState<string>("");
  const [liveTelemetry, setLiveTelemetry] = useState<
    Record<string, LivePlanetTelemetry>
  >({});
  const [showControlsHint, setShowControlsHint] = useState(false);
  const [mobilePopover, setMobilePopover] = useState<SolarMobilePopover>(null);
  const [bodyQuery, setBodyQuery] = useState("");
  const [viewMode, setViewMode] = useState(false);
  const [hasUsedImmersiveMode, setHasUsedImmersiveMode] = useState(false);
  const [showRestoreHint, setShowRestoreHint] = useState(false);
  const [chronoModal, setChronoModal] = useState<{
    open: boolean;
    tab: "chrono" | "distance";
  }>({ open: false, tab: "chrono" });

  const [isPaused, setIsPaused] = useState(false);
  const [timePresetId, setTimePresetId] = useState<SolarTimePresetId>("live");
  const overviewPresetRef = useRef<SolarTimePresetId>("live");
  const [showOrbits, setShowOrbits] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showComets, setShowComets] = useState(true);
  const [cometCatalog, setCometCatalog] = useState<CometOrbitalElements[]>(
    () => readCachedCometCatalog()?.comets ?? [],
  );
  // Keep the body chooser, hit targets and rendered orbits on one catalog subset.
  const visibleComets = useMemo(() => cometCatalog.slice(0, 10), [cometCatalog]);
  const [selectedCometId, setSelectedCometId] = useState<string | null>(null);
  const [selectedMoonId, setSelectedMoonId] = useState<string | null>(null);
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
    setSelectedCometId(null);
    setCometCatalog(cached?.comets ?? []);
    const snap = await fetchOfficialCometCatalog(targetDate, false);
    if (snap && snap.comets.length > 0 && cometEpochYearRef.current === year) {
      setCometCatalog(snap.comets);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchOfficialCometCatalog(new Date(), false).then((snap) => {
      if (active && snap && snap.comets.length > 0 && cometEpochYearRef.current === snap.epochYear) {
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

  const effectiveShowComets = isMobileGated ? false : showComets;

  const handleToggleComets = useCallback(() => {
    if (isMobileGated) {
      requirePro("comets_fireballs");
      return;
    }
    setShowComets((prev) => !prev);
  }, [isMobileGated, requirePro]);

  const handleToggleOrbits = useCallback(() => {
    setShowOrbits((prev) => !prev);
  }, []);

  const handleToggleLabels = useCallback(() => {
    setShowLabels((prev) => !prev);
  }, []);

  const handleResetCamera = useCallback(() => {
    setSelectedPlanetId(null);
    setSelectedCometId(null);
    setSelectedMoonId(null);
    setTimePresetId(overviewPresetRef.current);
    sceneRef.current?.resetCamera();
  }, []);

  const handleCometSelected = useCallback((cometId: string | null) => {
    if (cometId && isMobileGated) {
      requirePro("comets_fireballs");
      return;
    }
    setMobilePopover(null);
    setSelectedPlanetId(null);
    setSelectedMoonId(null);
    setSelectedCometId(cometId);
    if (cometId) {
      setShowComets(true);
      sceneRef.current?.focusComet(cometId);
    } else {
      sceneRef.current?.deselectPlanet();
    }
  }, [isMobileGated, requirePro]);

  const handleMoonSelected = useCallback((moonId: string | null) => {
    if (moonId && moonId !== "moon" && isMobileGated) {
      requirePro("planetary_moons");
      return;
    }
    setMobilePopover(null);
    setSelectedCometId(null);
    setSelectedPlanetId(null);
    setSelectedMoonId(moonId);
    if (moonId) {
      setTimePresetId((cur) => {
        overviewPresetRef.current = cur;
        return cur === "live" ? "live" : "1h";
      });
      sceneRef.current?.focusMoon(moonId);
    } else {
      sceneRef.current?.deselectPlanet();
    }
  }, [isMobileGated, requirePro]);

  const handlePlanetSelected = useCallback((planetId: PlanetId | null) => {
    setMobilePopover(null);
    setSelectedCometId(null);
    setSelectedMoonId(null);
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
    setSelectedCometId(null);
    setSelectedMoonId(null);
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
    if (!showRestoreHint) return;
    const t = window.setTimeout(() => setShowRestoreHint(false), 3200);
    return () => window.clearTimeout(t);
  }, [showRestoreHint]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === "Escape") {
        if (chronoModal.open) {
          setChronoModal((prev) => ({ ...prev, open: false }));
          return;
        }
        if (viewMode) {
          setViewMode(false);
          return;
        }
        if (mobilePopover !== null) {
          setMobilePopover(null);
          return;
        }
        setShowControlsHint(false);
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
    chronoModal.open,
    viewMode,
    mobilePopover,
    handleDeselectPlanet,
    handleTogglePause,
    handleZoomIn,
    handleZoomOut,
    handleResetCamera,
  ]);

  useEffect(() => {
    const onNativeBack = (e: Event) => {
      if (chronoModal.open) {
        e.preventDefault();
        setChronoModal((prev) => ({ ...prev, open: false }));
        return;
      }
      if (viewMode) {
        e.preventDefault();
        setViewMode(false);
        return;
      }
      if (mobilePopover !== null) {
        e.preventDefault();
        setMobilePopover(null);
        return;
      }
      if (showControlsHint) {
        e.preventDefault();
        setShowControlsHint(false);
        return;
      }
      if (selectedPlanetId || selectedCometId || selectedMoonId) {
        e.preventDefault();
        handleDeselectPlanet();
      }
    };
    window.addEventListener("cakrapala:back", onNativeBack);
    return () => window.removeEventListener("cakrapala:back", onNativeBack);
  }, [
    chronoModal.open,
    viewMode,
    mobilePopover,
    showControlsHint,
    selectedPlanetId,
    selectedCometId,
    selectedMoonId,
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
  const selectedMoon = selectedMoonId ? getNaturalSatelliteById(selectedMoonId) : null;
  const selectedMoonState = selectedMoon
    ? solvePlanetocentricMoonState(selectedMoon, simDate)
    : null;
  const selectedCometSunDist = selectedComet
    ? computeInterBodyDistance("sun", `comet:${selectedComet.id}`, simDate, cometCatalog)
    : null;
  const selectedCometEarthDist = selectedComet
    ? computeInterBodyDistance("earth", `comet:${selectedComet.id}`, simDate, cometCatalog)
    : null;

  const normalizedBodyQuery = bodyQuery.trim().toLowerCase();
  const showSunRow =
    !normalizedBodyQuery ||
    "sun".includes(normalizedBodyQuery) ||
    "star".includes(normalizedBodyQuery);
  const filteredPlanets = useMemo(
    () =>
      normalizedBodyQuery
        ? PLANET_DATA.filter((p) =>
            p.name.toLowerCase().includes(normalizedBodyQuery),
          )
        : PLANET_DATA,
    [normalizedBodyQuery],
  );
  const filteredComets = useMemo(
    () =>
      normalizedBodyQuery
        ? visibleComets.filter((c) =>
            c.name.toLowerCase().includes(normalizedBodyQuery),
          )
        : visibleComets,
    [normalizedBodyQuery, visibleComets],
  );
  const activeLayersCount =
    (showOrbits ? 1 : 0) + (showLabels ? 1 : 0) + (showComets ? 1 : 0);
  const isLiveRunning = timePresetId === "live" && !isPaused;

  return (
    <div
      className={`${isMobileHud ? mobileStyles.viewport : ""} relative flex h-[100dvh] w-screen flex-col justify-between overflow-hidden bg-[#01030a] font-sans text-slate-100 select-none`}
    >
      {/* ── 1. Top Header Bar (Mobile Unified Sky-Map HUD vs Desktop Luxury Bar) ── */}
      {!viewMode && isMobileHud && (
        <header className={mobileStyles.header}>
          <Link
            href="/"
            onClick={() => void triggerLightHaptic()}
            aria-label="Back to Home"
            title="Back to Home"
            className={mobileStyles.control}
          >
            <SkyRasterIcon name="back" />
          </Link>
          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              setMobilePopover((prev) => (prev === "bodies" ? null : "bodies"));
            }}
            aria-expanded={mobilePopover === "bodies"}
            title="Select Sun, Planet, or Comet"
            className={`${mobileStyles.control} ${mobileStyles.location} min-w-0 text-sm`}
          >
            {selectedMoon ? (
              <span className="h-4.5 w-4.5 shrink-0 overflow-hidden rounded-full border border-[#e8c682]/45">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={selectedMoon.texturePath}
                  alt={selectedMoon.name}
                  className="h-full w-full object-cover"
                />
              </span>
            ) : selectedPlanetId ? (
              <span className="h-4.5 w-4.5 shrink-0 overflow-hidden rounded-full border border-[#e8c682]/45">
                <img
                  src={`/textures/planets/${selectedPlanetId}.jpg`}
                  alt={selectedPlanetId}
                  className="h-full w-full object-cover"
                />
              </span>
            ) : null}
            <span className="truncate">
              {selectedMoon
                ? selectedMoon.name
                : selectedComet
                  ? selectedComet.name
                  : detailedPlanet
                    ? detailedPlanet.name
                    : "Solar System"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              setMobilePopover(null);
              setChronoModal({ open: true, tab: "chrono" });
            }}
            aria-label={`Open Epoch Date & Time: ${simDateStr || "Live UTC"}`}
            title="Open Custom Epoch Date & Distance Calculator"
            className={`${mobileStyles.control} shrink-0 font-mono text-xs whitespace-nowrap tabular-nums`}
          >
            <span className={mobileStyles.status} data-live={isLiveRunning} />
            <span>{simDateStr || "Syncing UTC…"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              setMobilePopover(null);
              handleResetCamera();
            }}
            aria-label="Reset camera to heliocentric overview"
            title="Reset Camera Overview"
            className={mobileStyles.control}
          >
            <EpochResetIcon className="h-[19px] w-[19px]" />
          </button>
        </header>
      )}

      {!viewMode && !isMobileHud && (
        <header className="pointer-events-none fixed inset-x-0 top-0 z-40 px-2.5 pt-2 px-safe pt-safe sm:px-3 sm:pt-2.5">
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

          {/* Desktop Controls Guide Popover */}
          {showControlsHint && (
            <div className="pointer-events-auto absolute top-13 right-3 z-50 w-72">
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
          showComets={effectiveShowComets}
          comets={isMobileGated ? [] : visibleComets}
          selectedCometId={selectedCometId}
          selectedPlanetId={selectedPlanetId}
          selectedMoonId={selectedMoonId}
          onPlanetSelected={handlePlanetSelected}
          onCometSelected={handleCometSelected}
          onMoonSelected={handleMoonSelected}
          onEphemerisUpdate={handleEphemerisUpdate}
        />
      </div>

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
                    JPL Comets ({visibleComets.length})
                  </div>
                  {visibleComets.map((c) => (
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
          onSelectMoon={handleMoonSelected}
        />
      )}

      {/* Selected 3D Planetary Moon Telemetry Inspector */}
      {!viewMode && selectedMoon && selectedMoonState && !selectedPlanetId && !selectedComet && (
        isMobileHud ? (
          <aside
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className={`${mobileStyles.targetPanel} pointer-events-auto inset-x-3 z-40 flex`}
          >
            <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[22px] border border-white/[0.14] bg-[#030710]/88 text-slate-100 shadow-[0_24px_56px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-2xl">
              <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.08] px-4 pt-3.5 pb-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={selectedMoon.texturePath}
                    alt={selectedMoon.name}
                    className="h-9 w-9 shrink-0 rounded-full border border-[#e8c682]/40 object-cover"
                  />
                  <div className="min-w-0">
                    <span className="block font-mono text-[9px] font-medium tracking-[0.18em] text-[#e8c682] uppercase">
                      {selectedMoon.parentId} Moon · JPL {selectedMoon.jplId}
                    </span>
                    <h3 className="mt-0.5 truncate font-[family-name:var(--font-orbitron)] text-[14px] tracking-[0.10em] text-white uppercase">
                      {selectedMoon.name}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close moon details"
                  onClick={() => {
                    void triggerLightHaptic();
                    handleDeselectPlanet();
                  }}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/14 bg-white/[0.05] text-slate-300 hover:text-white active:scale-90"
                >
                  <SkyRasterIcon name="close" />
                </button>
              </div>
              <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
                <p className="text-[11.5px] leading-relaxed text-slate-300">{selectedMoon.summary}</p>
                <div className="grid grid-cols-2 gap-2 font-mono text-[10.5px]">
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2">
                    <span className="block text-[8.5px] tracking-[0.14em] text-slate-400 uppercase">Planet Distance</span>
                    <strong className="mt-0.5 block text-white tabular-nums">
                      {Math.round(selectedMoonState.distanceKm).toLocaleString()} km
                    </strong>
                  </div>
                  <div className="rounded-xl border border-[#e8c682]/22 bg-[#e8c682]/[0.05] px-3 py-2">
                    <span className="block text-[8.5px] tracking-[0.14em] text-[#e8c682]/85 uppercase">Orbital Speed</span>
                    <strong className="mt-0.5 block text-[#f6e4bc] tabular-nums">
                      {selectedMoonState.orbitalSpeedKmS.toFixed(2)} km/s
                    </strong>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2">
                    <span className="block text-[8.5px] tracking-[0.14em] text-slate-400 uppercase">Orbital Period</span>
                    <strong className="mt-0.5 block text-white tabular-nums">
                      {selectedMoon.orbitalPeriodDays < 1
                        ? `${(selectedMoon.orbitalPeriodDays * 24).toFixed(2)} hrs`
                        : `${selectedMoon.orbitalPeriodDays.toFixed(3)} days`}
                    </strong>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2">
                    <span className="block text-[8.5px] tracking-[0.14em] text-slate-400 uppercase">Mean Radius</span>
                    <strong className="mt-0.5 block text-white tabular-nums">
                      {selectedMoon.meanRadiusKm.toLocaleString()} km
                    </strong>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-1.5 font-mono text-[9px] text-slate-400">
                  <span>{selectedMoon.ephemerisEngine}</span>
                  <span className={selectedMoon.retrograde ? "text-sky-300" : "text-slate-300"}>
                    i = {selectedMoon.inclinationDeg.toFixed(2)}°{selectedMoon.retrograde ? " (Retrograde)" : ""}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightHaptic();
                    handlePlanetSelected(selectedMoon.parentId);
                  }}
                  className="flex min-h-9 w-full cursor-pointer items-center justify-center rounded-xl border border-[#e8c682]/40 bg-[#e8c682]/14 px-3 py-2 font-mono text-[10px] font-semibold tracking-[0.14em] text-[#f6e4bc] uppercase hover:bg-[#e8c682]/24 active:scale-[0.98]"
                >
                  Back to {selectedMoon.parentId}
                </button>
              </div>
            </div>
          </aside>
        ) : (
          <aside className="pointer-events-auto fixed right-3 bottom-16 z-35 w-[min(92vw,320px)] sm:right-5 sm:bottom-20">
            <SkyHudFrame chamferPx={12} tone="cyan" density="frosted" accentNotches>
              <div className="p-3.5 text-slate-100">
                <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={selectedMoon.texturePath}
                      alt={selectedMoon.name}
                      className="h-9 w-9 shrink-0 rounded-full border border-sky-300/35 object-cover"
                    />
                    <div className="min-w-0">
                      <span className="block font-mono text-[9px] tracking-[0.18em] text-cyan-300 uppercase">
                        {selectedMoon.parentId} Natural Satellite · JPL {selectedMoon.jplId}
                      </span>
                      <h3 className="truncate text-sm font-semibold text-white">{selectedMoon.name}</h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Close moon details"
                    onClick={handleDeselectPlanet}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center border border-white/12 bg-white/[0.05] text-slate-300 hover:text-white"
                  >
                    <ReticleCloseIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-300">{selectedMoon.summary}</p>
                <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono text-[10.5px]">
                  <div className="border border-white/[0.08] bg-black/30 px-2.5 py-1.5">
                    <span className="block text-[8.5px] text-slate-400 uppercase">Planet Distance</span>
                    <strong className="text-white tabular-nums">
                      {Math.round(selectedMoonState.distanceKm).toLocaleString()} km
                    </strong>
                  </div>
                  <div className="border border-white/[0.08] bg-black/30 px-2.5 py-1.5">
                    <span className="block text-[8.5px] text-slate-400 uppercase">Orbital Speed</span>
                    <strong className="text-cyan-200 tabular-nums">
                      {selectedMoonState.orbitalSpeedKmS.toFixed(2)} km/s
                    </strong>
                  </div>
                  <div className="border border-white/[0.08] bg-black/30 px-2.5 py-1.5">
                    <span className="block text-[8.5px] text-slate-400 uppercase">Period</span>
                    <strong className="text-white tabular-nums">
                      {selectedMoon.orbitalPeriodDays < 1
                        ? `${(selectedMoon.orbitalPeriodDays * 24).toFixed(2)} hrs`
                        : `${selectedMoon.orbitalPeriodDays.toFixed(3)} d`}
                    </strong>
                  </div>
                  <div className="border border-white/[0.08] bg-black/30 px-2.5 py-1.5">
                    <span className="block text-[8.5px] text-slate-400 uppercase">Mean Radius</span>
                    <strong className="text-amber-200 tabular-nums">
                      {selectedMoon.meanRadiusKm.toLocaleString()} km
                    </strong>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between font-mono text-[8.5px] text-slate-400">
                  <span>{selectedMoon.ephemerisEngine}</span>
                  <span>i = {selectedMoon.inclinationDeg.toFixed(2)}°{selectedMoon.retrograde ? " · Retro" : ""}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handlePlanetSelected(selectedMoon.parentId)}
                  className="mt-2.5 flex w-full cursor-pointer items-center justify-center border border-cyan-300/30 bg-cyan-400/[0.08] px-3 py-1.5 font-mono text-[9.5px] font-semibold tracking-[0.14em] text-cyan-100 uppercase transition-colors hover:border-cyan-300/55 hover:bg-cyan-400/18"
                >
                  Back to {selectedMoon.parentId}
                </button>
              </div>
            </SkyHudFrame>
          </aside>
        )
      )}

      {/* Selected 3D Comet Telemetry Inspector */}
      {!viewMode && selectedComet && !selectedPlanetId && (
        isMobileHud ? (
          <aside
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className={`${mobileStyles.targetPanel} pointer-events-auto inset-x-3 z-40 flex`}
          >
            <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[22px] border border-white/[0.14] bg-[#030710]/88 text-slate-100 shadow-[0_24px_56px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-2xl">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-6 h-[1.5px] w-16 bg-gradient-to-r from-[#e8c682] to-transparent opacity-90"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-6 bottom-0 h-[1.5px] w-16 bg-gradient-to-l from-[#e8c682]/75 to-transparent opacity-90"
              />
              <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.08] px-4 pt-3.5 pb-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <CometOrbitIcon className="h-5 w-5 shrink-0 text-[#e8c682]" />
                  <div className="min-w-0">
                    <span className="block font-mono text-[9.5px] font-medium tracking-[0.18em] text-[#e8c682] uppercase">
                      NASA/JPL Comet · {selectedComet.orbitClass}
                    </span>
                    <h3 className="mt-0.5 break-words font-[family-name:var(--font-orbitron)] text-[14px] leading-snug font-normal tracking-[0.10em] text-white uppercase">
                      {selectedComet.name}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close comet details"
                  onClick={() => {
                    void triggerLightHaptic();
                    handleCometSelected(null);
                  }}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/14 bg-white/[0.05] text-slate-300 transition-colors hover:border-[#e8c682]/45 hover:text-white active:scale-90"
                >
                  <SkyRasterIcon name="close" />
                </button>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                <div className="grid grid-cols-2 gap-2 font-mono text-[10.5px]">
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2">
                    <span className="block text-[8.5px] tracking-[0.14em] text-slate-400 uppercase">
                      Sun Distance
                    </span>
                    <strong className="mt-0.5 block text-white tabular-nums">
                      {selectedCometSunDist ? `${selectedCometSunDist.distanceAu.toFixed(3)} AU` : "—"}
                    </strong>
                  </div>
                  <div className="rounded-xl border border-[#e8c682]/22 bg-[#e8c682]/[0.05] px-3 py-2">
                    <span className="block text-[8.5px] tracking-[0.14em] text-[#e8c682]/85 uppercase">
                      Earth Range
                    </span>
                    <strong className="mt-0.5 block text-[#f6e4bc] tabular-nums">
                      {selectedCometEarthDist
                        ? `${selectedCometEarthDist.distanceAu.toFixed(3)} AU`
                        : "—"}
                    </strong>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2">
                    <span className="block text-[8.5px] tracking-[0.14em] text-slate-400 uppercase">
                      Perihelion (q)
                    </span>
                    <strong className="mt-0.5 block text-white tabular-nums">
                      {selectedComet.q.toFixed(3)} AU
                    </strong>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2">
                    <span className="block text-[8.5px] tracking-[0.14em] text-slate-400 uppercase">
                      1-Way Light Time
                    </span>
                    <strong className="mt-0.5 block text-[#f6e4bc] tabular-nums">
                      {selectedCometEarthDist ? selectedCometEarthDist.lightTimeFormatted : "—"}
                    </strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightHaptic();
                    const tpDate = new Date((selectedComet.tpJd - 2440587.5) * 86_400_000);
                    if (!Number.isFinite(tpDate.getTime())) return;
                    void handleApplyEpochDate(tpDate).then(() => {
                      setSelectedCometId(selectedComet.id);
                      sceneRef.current?.focusComet(selectedComet.id);
                    });
                  }}
                  className="flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#e8c682]/42 bg-[#e8c682]/16 px-3 py-2 font-mono text-[10px] font-semibold tracking-[0.12em] text-[#f6e4bc] uppercase transition-colors hover:bg-[#e8c682]/26 active:scale-[0.98]"
                >
                  Jump to Perihelion ({new Date((selectedComet.tpJd - 2440587.5) * 86_400_000).toISOString().slice(0, 10)})
                </button>
              </div>
            </div>
          </aside>
        ) : (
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
                    aria-label="Close comet details"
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
                <button
                  type="button"
                  onClick={() => {
                    const tpDate = new Date((selectedComet.tpJd - 2440587.5) * 86_400_000);
                    if (!Number.isFinite(tpDate.getTime())) return;
                    void handleApplyEpochDate(tpDate).then(() => {
                      setSelectedCometId(selectedComet.id);
                      sceneRef.current?.focusComet(selectedComet.id);
                    });
                  }}
                  className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 border border-cyan-300/30 bg-cyan-400/[0.08] px-3 py-1.5 font-mono text-[9.5px] font-semibold tracking-[0.14em] text-cyan-100 uppercase transition-colors hover:border-cyan-300/55 hover:bg-cyan-400/18 active:scale-[0.99]"
                >
                  Jump to Perihelion ({new Date((selectedComet.tpJd - 2440587.5) * 86_400_000).toISOString().slice(0, 10)})
                </button>
              </div>
            </SkyHudFrame>
          </aside>
        )
      )}

      {/* ── 5A. Mobile Unified Sky-Map Popovers & Bottom Floating Dock ────── */}
      {isMobileHud && !viewMode && (
        <>
          {mobilePopover !== null && (
            <div
              onClick={() => setMobilePopover(null)}
              className="fixed inset-0 z-40"
              aria-hidden="true"
            />
          )}

          {mobilePopover === "menu" && (
            <section
              id="solar-controls-menu"
              aria-labelledby="solar-controls-title"
              className={mobileStyles.panel}
            >
              <div className={mobileStyles.panelHeading}>
                <h2 id="solar-controls-title" className="flex-1 text-sm font-semibold">
                  Controls
                </h2>
                <button
                  type="button"
                  onClick={() => setMobilePopover(null)}
                  aria-label="Close menu"
                  className={mobileStyles.control}
                >
                  <SkyRasterIcon name="close" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setMobilePopover("layers");
                }}
                className={mobileStyles.row}
              >
                <SkyRasterIcon name="layers" />
                <span className="flex-1">Layers</span>
                <span className="text-xs text-[#ecd4a4] tabular-nums">
                  {activeLayersCount}/3
                </span>
                <SkyRasterIcon name="next" />
              </button>
              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setMobilePopover("time");
                }}
                className={mobileStyles.row}
              >
                <SkyRasterIcon name="time" />
                <span className="flex-1">Time &amp; Speed</span>
                <span className="text-xs text-[#ecd4a4] tabular-nums">
                  {isPaused ? "Paused" : activePreset.label}
                </span>
                <SkyRasterIcon name="next" />
              </button>
              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setMobilePopover(null);
                  setChronoModal({ open: true, tab: "distance" });
                }}
                className={mobileStyles.row}
              >
                <SkyRasterIcon name="azimuth" />
                <span className="flex-1">Distance &amp; Light-Time</span>
                <SkyRasterIcon name="next" />
              </button>
              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setMobilePopover(null);
                  setChronoModal({ open: true, tab: "chrono" });
                }}
                className={mobileStyles.row}
              >
                <SkyRasterIcon name="calendar" />
                <span className="flex-1">Pick Epoch Date</span>
                <SkyRasterIcon name="next" />
              </button>
              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setMobilePopover(null);
                  handleResetCamera();
                }}
                className={mobileStyles.row}
              >
                <EpochResetIcon className="h-5 w-5 shrink-0" />
                <span className="flex-1">Reset Overview</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setMobilePopover("controls");
                }}
                className={mobileStyles.row}
              >
                <SkyRasterIcon name="gyro" />
                <span className="flex-1">Gesture Guide</span>
                <SkyRasterIcon name="next" />
              </button>
            </section>
          )}

          {mobilePopover === "layers" && (
            <section
              id="solar-controls-layers"
              aria-labelledby="solar-controls-title-layers"
              className={`${mobileStyles.panel} ${mobileStyles.timePanel}`}
            >
              <div className={mobileStyles.panelHeading}>
                <button
                  type="button"
                  onClick={() => setMobilePopover("menu")}
                  aria-label="Back to menu"
                  className={mobileStyles.control}
                >
                  <SkyRasterIcon name="back" />
                </button>
                <h2
                  id="solar-controls-title-layers"
                  className="min-w-0 flex-1 text-sm font-semibold"
                >
                  Layers
                </h2>
                <button
                  type="button"
                  onClick={() => setMobilePopover(null)}
                  aria-label="Close menu"
                  className={mobileStyles.control}
                >
                  <SkyRasterIcon name="close" />
                </button>
              </div>
              <div className="p-2.5">
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    {
                      label: "Orbits",
                      active: showOrbits,
                      toggle: handleToggleOrbits,
                      icon: <SkyRasterIcon name="equator" />,
                    },
                    {
                      label: "Labels",
                      active: showLabels,
                      toggle: handleToggleLabels,
                      icon: <SkyRasterIcon name="names" />,
                    },
                    {
                      label: `Comets${!isMobileGated && visibleComets.length > 0 ? ` (${visibleComets.length})` : ""}`,
                      active: effectiveShowComets,
                      toggle: handleToggleComets,
                      icon: <SkyRasterIcon name="comet" />,
                    },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        void triggerLightHaptic();
                        item.toggle();
                      }}
                      aria-pressed={item.active}
                      className={`relative flex min-h-14 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-[11px] font-medium transition-all active:scale-95 ${
                        item.active
                          ? "border-[#e8c682]/45 bg-[#e8c682]/16 text-[#f6e4bc] shadow-[inset_0_1px_0_rgba(232,198,130,0.25)]"
                          : "border-white/[0.08] bg-white/[0.03] text-slate-300/85 hover:bg-white/[0.07]"
                      }`}
                    >
                      {item.icon}
                      <span className="text-center leading-tight">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {mobilePopover === "time" && (
            <section
              id="solar-controls-time"
              aria-labelledby="solar-controls-title-time"
              className={`${mobileStyles.panel} ${mobileStyles.timePanel}`}
            >
              <div className={mobileStyles.panelHeading}>
                <button
                  type="button"
                  onClick={() => setMobilePopover("menu")}
                  aria-label="Back to menu"
                  className={mobileStyles.control}
                >
                  <SkyRasterIcon name="back" />
                </button>
                <h2
                  id="solar-controls-title-time"
                  className="min-w-0 flex-1 text-sm font-semibold"
                >
                  Time &amp; Speed
                </h2>
                <button
                  type="button"
                  onClick={() => setMobilePopover(null)}
                  aria-label="Close menu"
                  className={mobileStyles.control}
                >
                  <SkyRasterIcon name="close" />
                </button>
              </div>
              <div className="p-2.5">
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/[0.08] px-0.5 pb-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        isLiveRunning ? "bg-emerald-400" : "bg-[#e8c682]"
                      }`}
                    />
                    <span className="truncate font-mono text-xs text-white tabular-nums">
                      {simDateStr || "VSOP87 · J2000"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      setMobilePopover(null);
                      setChronoModal({ open: true, tab: "chrono" });
                    }}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 border border-[#e8c682]/42 bg-[#e8c682]/16 px-3 font-mono text-[10.5px] font-medium text-[#f6e4bc] transition-colors hover:bg-[#e8c682]/26 active:scale-95"
                  >
                    <SkyRasterIcon name="calendar" />
                    <span>Pick date</span>
                  </button>
                </div>

                <div className="mb-2.5 grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      handleTogglePause();
                    }}
                    className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 border py-2 font-semibold transition-all active:scale-95 ${
                      isPaused
                        ? "border-[#e8c682] bg-[#e8c682] text-[#050811]"
                        : "border-white/[0.14] bg-white/[0.07] text-white hover:bg-white/[0.12]"
                    }`}
                  >
                    <SkyRasterIcon name={isPaused ? "play" : "pause"} />
                    <span>{isPaused ? "Resume" : "Pause"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      handleSyncToNow();
                    }}
                    className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 border py-2 font-medium transition-colors active:scale-95 ${
                      isLiveRunning
                        ? "border-emerald-400/42 bg-emerald-400/15 text-emerald-200"
                        : "border-white/[0.1] bg-white/[0.04] text-slate-200 hover:bg-white/[0.09]"
                    }`}
                  >
                    <SkyRasterIcon name="live" />
                    <span>Live Now</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
                  {SOLAR_TIME_PRESETS.map((preset) => {
                    const isAct = preset.id === timePresetId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          void triggerLightHaptic();
                          handleTimePresetChange(preset.id);
                        }}
                        aria-pressed={isAct}
                        className={`flex min-h-10 cursor-pointer items-center justify-center border px-2 py-1.5 font-medium tabular-nums transition-all active:scale-95 ${
                          isAct
                            ? "border-[#e8c682]/55 bg-[#e8c682]/18 text-[#f6e4bc]"
                            : "border-white/[0.09] bg-white/[0.04] text-slate-300 hover:bg-white/[0.09]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {mobilePopover === "bodies" && (
            <section
              id="solar-controls-bodies"
              aria-labelledby="solar-controls-title-bodies"
              className={mobileStyles.panel}
            >
              <div className={mobileStyles.panelHeading}>
                <h2
                  id="solar-controls-title-bodies"
                  className="min-w-0 flex-1 text-sm font-semibold"
                >
                  Celestial Bodies
                </h2>
                {(selectedPlanetId || selectedCometId) && (
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      handleDeselectPlanet();
                      setMobilePopover(null);
                    }}
                    className="mr-1 cursor-pointer rounded-lg border border-[#e8c682]/40 bg-[#e8c682]/14 px-2.5 py-1 font-mono text-[10px] font-medium tracking-[0.12em] text-[#f6e4bc] uppercase active:scale-95"
                  >
                    Overview
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobilePopover(null)}
                  aria-label="Close bodies list"
                  className={mobileStyles.control}
                >
                  <SkyRasterIcon name="close" />
                </button>
              </div>
              <div className="border-b border-white/[0.08] p-2">
                <input
                  type="search"
                  value={bodyQuery}
                  onChange={(e) => setBodyQuery(e.target.value)}
                  placeholder="Filter sun, planets, comets…"
                  className="h-9 w-full rounded-xl border border-white/14 bg-black/35 px-3 text-xs text-white placeholder:text-slate-400 outline-none focus:border-[#e8c682]/60"
                />
              </div>
              <div className="space-y-0.5 py-1.5">
                {showSunRow && (
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      handlePlanetSelected("sun");
                    }}
                    aria-pressed={selectedPlanetId === "sun"}
                    className={mobileStyles.row}
                  >
                    <span className="h-5 w-5 shrink-0 overflow-hidden rounded-full border border-[#e8c682]/55">
                      <img
                        src="/textures/planets/sun.jpg"
                        alt="Sun"
                        className="h-full w-full object-cover"
                      />
                    </span>
                    <span className="flex-1 text-sm">Sun</span>
                    <span className="font-mono text-[10px] text-[#ecd4a4] uppercase">
                      G2V
                    </span>
                  </button>
                )}

                {filteredPlanets.map((planet) => {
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
                      aria-pressed={active}
                      className={mobileStyles.row}
                    >
                      <span className="h-5 w-5 shrink-0 overflow-hidden rounded-full border border-white/25">
                        <img
                          src={`/textures/planets/${planet.id}.jpg`}
                          alt={planet.name}
                          className="h-full w-full object-cover"
                        />
                      </span>
                      <span
                        className={`flex-1 text-sm ${
                          active ? "font-semibold text-[#f6e4bc]" : ""
                        }`}
                      >
                        {planet.name}
                      </span>
                      <span className="font-mono text-[10.5px] text-white/70 tabular-nums">
                        {displayAu >= 10
                          ? displayAu.toFixed(1)
                          : displayAu.toFixed(2)}{" "}
                        AU
                      </span>
                    </button>
                  );
                })}

                {filteredComets.length > 0 && (
                  <>
                    <div className="mt-1.5 border-t border-white/[0.08] px-3 pt-2 pb-1 font-mono text-[9.5px] tracking-[0.18em] text-[#ecd4a4]/85 uppercase">
                      NASA/JPL Comets ({filteredComets.length})
                    </div>
                    {filteredComets.map((c) => {
                      const active = selectedCometId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            void triggerLightHaptic();
                            handleCometSelected(c.id);
                          }}
                          aria-pressed={active}
                          className={mobileStyles.row}
                        >
                          <SkyRasterIcon name="comet" />
                          <span
                            className={`min-w-0 flex-1 truncate text-xs ${
                              active ? "font-semibold text-[#f6e4bc]" : ""
                            }`}
                          >
                            {c.name}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-[#ecd4a4]/80 tabular-nums">
                            q {c.q.toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                  </>
                )}

                {!showSunRow &&
                  filteredPlanets.length === 0 &&
                  filteredComets.length === 0 && (
                    <p className="px-4 py-4 text-center text-xs text-slate-400">
                      No matching celestial bodies.
                    </p>
                  )}
              </div>
            </section>
          )}

          {mobilePopover === "controls" && (
            <section
              id="solar-controls-guide"
              aria-labelledby="solar-controls-title-guide"
              className={mobileStyles.panel}
            >
              <div className={mobileStyles.panelHeading}>
                <button
                  type="button"
                  onClick={() => setMobilePopover("menu")}
                  aria-label="Back to menu"
                  className={mobileStyles.control}
                >
                  <SkyRasterIcon name="back" />
                </button>
                <h2
                  id="solar-controls-title-guide"
                  className="min-w-0 flex-1 text-sm font-semibold"
                >
                  Gesture Guide
                </h2>
                <button
                  type="button"
                  onClick={() => setMobilePopover(null)}
                  aria-label="Close guide"
                  className={mobileStyles.control}
                >
                  <SkyRasterIcon name="close" />
                </button>
              </div>
              <ul className="space-y-2 p-3 text-xs text-slate-200">
                <li className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                  <span className="text-slate-400">Orbit / Rotate</span>
                  <span className="font-mono text-[#f6e4bc]">1 Finger Drag</span>
                </li>
                <li className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                  <span className="text-slate-400">Zoom</span>
                  <span className="font-mono text-[#f6e4bc]">Pinch In / Out</span>
                </li>
                <li className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                  <span className="text-slate-400">Pan / Move</span>
                  <span className="font-mono text-[#f6e4bc]">2 Finger Drag</span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Inspect World</span>
                  <span className="font-mono text-[#f6e4bc]">Tap Planet / Bodies</span>
                </li>
              </ul>
            </section>
          )}

          <nav aria-label="Solar system controls" className={mobileStyles.dock}>
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                setMobilePopover((panel) =>
                  panel && panel !== "bodies" ? null : "menu",
                );
              }}
              aria-expanded={mobilePopover !== null && mobilePopover !== "bodies"}
              aria-controls={
                mobilePopover && mobilePopover !== "bodies"
                  ? `solar-controls-${mobilePopover}`
                  : undefined
              }
              className={`${mobileStyles.control} ${mobileStyles.menuTrigger}`}
            >
              <SkyRasterIcon name="menu" />
              <span>Menu</span>
              {!isLiveRunning && (
                <span
                  className={mobileStyles.status}
                  data-live={false}
                  title={isPaused ? "Simulation paused" : `Time warp: ${activePreset.label}`}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                setMobilePopover((panel) => (panel === "bodies" ? null : "bodies"));
              }}
              aria-expanded={mobilePopover === "bodies"}
              aria-controls={
                mobilePopover === "bodies" ? "solar-controls-bodies" : undefined
              }
              title="Browse Sun, Planets, and JPL Comets"
              className={`${mobileStyles.control} ${mobileStyles.searchTrigger}`}
            >
              <SkyRasterIcon name="planets" />
              <span>Bodies</span>
            </button>
            <div className={mobileStyles.coordinates}>
              <span title="Simulation rate">
                <SkyRasterIcon name="time" />
                {isPaused ? "Paused" : activePreset.label}
              </span>
              {selectedComet && selectedCometSunDist ? (
                <span title="Heliocentric distance">
                  <SkyRasterIcon name="comet" />
                  {selectedCometSunDist.distanceAu.toFixed(2)} AU
                </span>
              ) : detailedPlanet && activeTelemetry ? (
                <span title="Heliocentric distance & orbital velocity">
                  <SkyRasterIcon name="azimuth" />
                  {activeTelemetry.distanceAU.toFixed(2)} AU ·{" "}
                  {activeTelemetry.velocityKmS.toFixed(1)} km/s
                </span>
              ) : (
                <span title="Ephemeris reference">VSOP87 · J2000</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                handleZoomOut();
              }}
              aria-label="Zoom out"
              title="Zoom Out"
              className={mobileStyles.control}
            >
              <SkyRasterIcon name="minus" />
            </button>
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                handleZoomIn();
              }}
              aria-label="Zoom in"
              title="Zoom In"
              className={mobileStyles.control}
            >
              <SkyRasterIcon name="plus" />
            </button>
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                setMobilePopover(null);
                setShowControlsHint(false);
                setViewMode(true);
                if (!hasUsedImmersiveMode) {
                  setHasUsedImmersiveMode(true);
                  setShowRestoreHint(true);
                }
              }}
              aria-label="Hide controls"
              title="Hide controls"
              className={`${mobileStyles.control} ${mobileStyles.dockEnd}`}
            >
              <SkyRasterIcon name="hide" />
            </button>
          </nav>
        </>
      )}

      {/* ── 5B. Desktop Web Minimal Simulation & Camera Dock (Zero Regression) ── */}
      {!isMobileHud && !viewMode && (
        <footer className="pointer-events-none fixed inset-x-0 bottom-2 z-30 flex items-center justify-center px-safe pb-safe sm:bottom-3.5 lg:bottom-5">
          <div className="pointer-events-auto">
            <SceneToolbar
              isPaused={isPaused}
              timePresetId={timePresetId}
              showOrbits={showOrbits}
              showLabels={showLabels}
              showComets={effectiveShowComets}
              compact={false}
              onTogglePause={handleTogglePause}
              onTimePresetChange={handleTimePresetChange}
              onToggleOrbits={handleToggleOrbits}
              onToggleLabels={handleToggleLabels}
              onToggleComets={handleToggleComets}
              onOpenChronoModal={(tab) => setChronoModal({ open: true, tab })}
              onResetCamera={handleResetCamera}
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
            />
          </div>
        </footer>
      )}

      {/* ── 6. Immersive View Mode Restore Button (Sole Control Visible) ─── */}
      {viewMode && (
        isMobileHud ? (
          <>
            {showRestoreHint && (
              <p role="status" className={mobileStyles.restoreHint}>
                Tap show button to restore controls
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                setShowRestoreHint(false);
                setViewMode(false);
              }}
              aria-label="Show controls"
              title="Show controls"
              className={`${mobileStyles.restore} ${mobileStyles.control}`}
            >
              <SkyRasterIcon name="show" />
            </button>
          </>
        ) : (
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
        )
      )}

      {/* ── 7. Custom Epoch Chrono (1900-2150) & Inter-Body Distance Calculator ── */}
      <SolarChronoAndDistanceModal
        key={chronoModal.open ? `open-${chronoModal.tab}` : "closed"}
        isOpen={chronoModal.open}
        initialTab={chronoModal.tab}
        prestigeMobile={isMobileHud}
        onClose={() => setChronoModal((prev) => ({ ...prev, open: false }))}
        simDate={simDate}
        comets={cometCatalog}
        onApplyEpoch={handleApplyEpochDate}
        onSyncNow={handleSyncToNow}
      />
    </div>
  );
}
