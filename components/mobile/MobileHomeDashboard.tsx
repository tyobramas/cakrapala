"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import Image from "next/image";
import { ChevronRight, Crown } from "lucide-react";
import { useProEntitlement } from "@/components/subscription/ProEntitlementProvider";
import MenuEarth from "./MenuEarth";
import MobileSettingsModal from "./MobileSettingsModal";
import SkyLocationModal from "@/components/sky/SkyLocationModal";
import {
  OrbitalSettingsIcon,
  StarCatalogVaultIcon,
} from "@/components/mobile/BumantaraSpaceIcons";
import {
  ConstellationLinesIcon,
  ObserverPinIcon,
  OrbitalSatelliteIcon,
  SolarPlanetsIcon,
} from "@/components/sky/SkyPremiumIcons";
import {
  formatObserverClock,
  type ObserverLocation,
} from "@/lib/astronomy/topocentricSky";
import { resolveInitialObserverLocation } from "@/lib/astronomy/deviceRegion";
import {
  getCurrentPositionCrossPlatform,
  triggerLightHaptic,
} from "@/lib/mobile/nativeBridge";
import {
  getBumantaraSettings,
  playSfx,
  syncAmbientAudio,
} from "@/lib/mobile/soundEngine";
import { isCapacitorNative } from "@/lib/mobile/runtime";
import {
  checkCelestialAssets,
  downloadCelestialAssets,
  formatMegabytes,
  type AssetDownloadProgress,
} from "@/lib/mobile/assetPatcher";

type LandingAssetPhase = "checking" | "downloading" | "error" | "ready";

const TITLE_ENTERED_SESSION_KEY = "bumantara_title_entered_v1";
const SKY_LOCATION_STORAGE_KEY = "cakrapala_sky_location_v3";

const EN_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const EN_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

type HeroStage = "splash" | "landing" | "menu";

interface RectCenter {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

interface BrandAnchors {
  vw: number;
  vh: number;
  landingLogo: RectCenter;
  landingTitle: RectCenter;
  headerLogo: RectCenter;
  headerTitle: RectCenter;
}

const SINGLE_LOGO_BASE_PX = 64;

function toRectCenter(el: HTMLElement | null): RectCenter | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return {
    cx: r.left + r.width / 2,
    cy: r.top + r.height / 2,
    w: r.width,
    h: r.height,
  };
}

function formatEnglishDateAndZone(
  date: Date,
  loc: ObserverLocation,
): { dateLabel: string; timeWithZone: string } {
  const clock = formatObserverClock(date, loc, false);

  let dateLabel = clock.dateStr;
  if (loc.timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: loc.timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        weekday: "short",
      }).formatToParts(date);
      const y = Number(parts.find((p) => p.type === "year")?.value ?? date.getUTCFullYear());
      const m = Number(parts.find((p) => p.type === "month")?.value ?? 1) - 1;
      const d = Number(parts.find((p) => p.type === "day")?.value ?? 1);
      const localMidday = new Date(Date.UTC(y, m, d, 12, 0, 0));
      dateLabel = `${EN_DAYS[localMidday.getUTCDay()]}, ${d} ${EN_MONTHS[m]} ${y}`;
    } catch {
      // Fall back to numeric offset below
    }
  } else {
    const shifted = new Date(date.getTime() + loc.timezoneOffsetHours * 3_600_000);
    dateLabel = `${EN_DAYS[shifted.getUTCDay()]}, ${shifted.getUTCDate()} ${EN_MONTHS[shifted.getUTCMonth()]} ${shifted.getUTCFullYear()}`;
  }

  let utcTag = clock.tzLabel.replace(/^GMT/, "UTC");
  if (utcTag === "UTC") utcTag = "UTC+0";

  let zoneShort = "";
  if (loc.timeZone) {
    try {
      const shortParts = new Intl.DateTimeFormat("en-US", {
        timeZone: loc.timeZone,
        timeZoneName: "short",
      }).formatToParts(date);
      const cand = shortParts.find((p) => p.type === "timeZoneName")?.value ?? "";
      if (cand && !cand.startsWith("GMT") && !cand.startsWith("UTC")) {
        zoneShort = cand;
      }
    } catch {
      // Ignore
    }
  }

  const timeWithZone = zoneShort
    ? `${clock.time} ${zoneShort} (${utcTag})`
    : `${clock.time} (${utcTag})`;

  return { dateLabel, timeWithZone };
}

const subscribeToHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

function shouldStartOnLanding(): boolean {
  try {
    return (
      getBumantaraSettings().showTitleOnLaunch &&
      window.sessionStorage.getItem(TITLE_ENTERED_SESSION_KEY) !== "1"
    );
  } catch {
    return true;
  }
}

export default function MobileHomeDashboard() {
  const { isEnforced, isPro, isMobileGated, openPaywall } = useProEntitlement();
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    clientSnapshot,
    serverSnapshot,
  );

  const [location, setLocation] = useState<ObserverLocation>(() =>
    resolveInitialObserverLocation(SKY_LOCATION_STORAGE_KEY),
  );
  const [clockDate, setClockDate] = useState(() => new Date());
  const nowDate = hydrated ? clockDate : null;

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isLocationOpen, setIsLocationOpen] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [initialAssetCheckDone, setInitialAssetCheckDone] = useState(false);
  const [assetPhase, setAssetPhase] = useState<LandingAssetPhase>("checking");
  const [assetProgress, setAssetProgress] = useState<AssetDownloadProgress | null>(null);
  const [assetMissingCount, setAssetMissingCount] = useState(0);
  const syncRunIdRef = useRef(0);

  // Unified 3-stage lifecycle: "splash" (centered icon) -> "landing" (upper sky) -> "menu" (top-left header)
  const [stageOverride, setStageOverride] = useState<HeroStage | null>(null);
  const stage: HeroStage =
    stageOverride ?? (!hydrated ? "splash" : shouldStartOnLanding() ? "splash" : "menu");
  const inMenu = stage === "menu";
  const inMenuRef = useRef(inMenu);
  useEffect(() => {
    inMenuRef.current = inMenu;
  }, [inMenu]);
  const isLanding = stage === "landing";
  const isNative = hydrated && isCapacitorNative();
  const effectiveAssetPhase: LandingAssetPhase = !isNative
    ? "ready"
    : !initialAssetCheckDone
      ? "checking"
      : assetPhase;
  const canEnterFromLanding = effectiveAssetPhase === "ready";

  const runAssetSync = useCallback(async () => {
    if (!isCapacitorNative()) {
      setInitialAssetCheckDone(true);
      setAssetPhase("ready");
      setAssetProgress(null);
      setAssetMissingCount(0);
      return;
    }

    if (isMobileGated) {
      const check = await checkCelestialAssets();
      setInitialAssetCheckDone(true);
      setAssetPhase("ready");
      setAssetProgress(null);
      setAssetMissingCount(check.missingFiles);
      return;
    }

    const myRun = ++syncRunIdRef.current;
    setAssetPhase("checking");
    setAssetMissingCount(0);

    const check = await checkCelestialAssets();
    if (myRun !== syncRunIdRef.current) return;
    setInitialAssetCheckDone(true);

    if (check.totalFiles === 0 || check.isComplete) {
      setAssetPhase("ready");
      setAssetProgress(null);
      setAssetMissingCount(0);
      return;
    }

    // Already inside main menu/Settings (e.g. just unlocked Pro): never yank back to landing!
    if (inMenuRef.current) {
      setAssetMissingCount(check.missingFiles);
      setAssetPhase("ready");
      setAssetProgress(null);
      return;
    }

    // Missing HD assets detected (fresh install, post-uninstall, or after Clear/Reset) ->
    // keep user on Landing and download real missing packs automatically with live byte progress.
    try {
      window.sessionStorage.removeItem(TITLE_ENTERED_SESSION_KEY);
    } catch {
      // Ignore storage failures
    }
    setStageOverride("landing");
    setAssetMissingCount(check.missingFiles);
    setAssetProgress({
      downloadedBytes: check.installedBytes,
      totalBytes: check.totalBytes,
      completedFiles: check.installedFiles,
      totalFiles: check.totalFiles,
      category: "HD Celestial Packs",
      percent:
        check.totalBytes > 0
          ? Math.min(99, Math.round((check.installedBytes / check.totalBytes) * 100))
          : 0,
    });
    setAssetPhase("downloading");

    try {
      const res = await downloadCelestialAssets((p) => {
        if (myRun !== syncRunIdRef.current) return;
        setAssetProgress(p);
      });
      if (myRun !== syncRunIdRef.current) return;

      const verified = await checkCelestialAssets();
      if (myRun !== syncRunIdRef.current) return;

      if (verified.isComplete && res.failedCount === 0) {
        setAssetProgress({
          downloadedBytes: verified.installedBytes,
          totalBytes: verified.totalBytes,
          completedFiles: verified.totalFiles,
          totalFiles: verified.totalFiles,
          category: "All packs verified",
          percent: 100,
        });
        setAssetMissingCount(0);
        window.dispatchEvent(new Event("bumantara:assets-ready"));
        // Let the user clearly observe 100% completion before revealing TAP ANYWHERE TO START
        window.setTimeout(() => {
          if (myRun !== syncRunIdRef.current) return;
          setAssetPhase("ready");
          setAssetProgress(null);
        }, 320);
      } else {
        setAssetMissingCount(Math.max(verified.missingFiles, res.failedCount));
        setAssetPhase("error");
      }
    } catch {
      if (myRun !== syncRunIdRef.current) return;
      const verified = await checkCelestialAssets();
      if (myRun !== syncRunIdRef.current) return;
      setAssetMissingCount(verified.missingFiles || check.missingFiles);
      setAssetPhase("error");
    }
  }, [isMobileGated]);

  useEffect(() => {
    if (!hydrated || !isCapacitorNative()) return;
    const id = window.setTimeout(() => {
      void runAssetSync();
    }, 0);
    return () => {
      window.clearTimeout(id);
      syncRunIdRef.current += 1;
    };
  }, [hydrated, runAssetSync]);

  // Anchor refs for true single-element shared-element continuity (ZERO duplicate logos!)
  const rootRef = useRef<HTMLDivElement>(null);
  const landingLogoSlotRef = useRef<HTMLDivElement>(null);
  const landingTitleSlotRef = useRef<HTMLSpanElement>(null);
  const headerLogoSlotRef = useRef<HTMLDivElement>(null);
  const headerTitleSlotRef = useRef<HTMLSpanElement>(null);
  const [anchors, setAnchors] = useState<BrandAnchors | null>(null);
  const [transitionsArmed, setTransitionsArmed] = useState(false);
  const gpsRequestedRef = useRef(false);

  const handleSceneReady = useCallback(() => {
    setSceneReady(true);
  }, []);

  // Measure real slot rects so the single logo & wordmark glide with sub-pixel accuracy on every screen/cutout
  const measureAnchors = useCallback(() => {
    const ll = toRectCenter(landingLogoSlotRef.current);
    const lt = toRectCenter(landingTitleSlotRef.current);
    const hl = toRectCenter(headerLogoSlotRef.current);
    const ht = toRectCenter(headerTitleSlotRef.current);
    if (!ll || !lt || !hl || !ht) return;
    setAnchors({
      vw: window.innerWidth,
      vh: window.innerHeight,
      landingLogo: ll,
      landingTitle: lt,
      headerLogo: hl,
      headerTitle: ht,
    });
  }, []);

  useLayoutEffect(() => {
    measureAnchors();
    const rafId = requestAnimationFrame(() => {
      measureAnchors();
      setTransitionsArmed(true);
    });
    const t1 = window.setTimeout(measureAnchors, 220);
    const t2 = window.setTimeout(measureAnchors, 600);

    const onResize = () => measureAnchors();
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && rootRef.current) {
      ro = new ResizeObserver(measureAnchors);
      ro.observe(rootRef.current);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      ro?.disconnect();
    };
  }, [measureAnchors]);

  // Smooth Splash -> Landing handoff right as WebGL frame 0 paints (with 950ms safety fallback)
  useEffect(() => {
    if (!hydrated || stage !== "splash") return;
    if (sceneReady) {
      const t = window.setTimeout(() => {
        setStageOverride((prev) => (prev === null || prev === "splash" ? "landing" : prev));
      }, 45);
      return () => window.clearTimeout(t);
    }
    const fallback = window.setTimeout(() => {
      setStageOverride((prev) => (prev === null || prev === "splash" ? "landing" : prev));
    }, 950);
    return () => window.clearTimeout(fallback);
  }, [hydrated, sceneReady, stage]);

  const handleSelectLocation = useCallback((loc: ObserverLocation, isManualPick = false) => {
    const nextLoc: ObserverLocation = isManualPick
      ? { ...loc, elevationSource: loc.elevationSource === "gps" ? "gps" : "manual" }
      : loc;
    setLocation(nextLoc);
    try {
      window.localStorage.setItem(SKY_LOCATION_STORAGE_KEY, JSON.stringify(nextLoc));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleEnterExploration = () => {
    if (inMenu || !canEnterFromLanding) return;
    playSfx("enter");
    syncAmbientAudio();
    void triggerLightHaptic();
    try {
      window.sessionStorage.setItem(TITLE_ENTERED_SESSION_KEY, "1");
    } catch {
      // Ignore storage failures
    }
    setStageOverride("menu");
  };

  // Hardware Back closes active modals first before double-back exit
  useEffect(() => {
    const onNativeBack = (e: Event) => {
      if (isLocationOpen) {
        e.preventDefault();
        setIsLocationOpen(false);
        return;
      }
      if (isSettingsOpen) {
        e.preventDefault();
        setIsSettingsOpen(false);
      }
    };
    window.addEventListener("cakrapala:back", onNativeBack);
    return () => window.removeEventListener("cakrapala:back", onNativeBack);
  }, [isLocationOpen, isSettingsOpen]);

  // Real-time clock refresh (every 15s + instant sync on app resume)
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setClockDate(new Date());
    };
    const id = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  // Load saved location on mount; request real OS GPS permission right on first launch
  // (after Splash -> Landing glide settles so the native permission dialog never stutters the intro)
  useEffect(() => {
    if (!hydrated || stage === "splash") return;
    let active = true;

    let savedManual = false;
    try {
      const saved = window.localStorage.getItem(SKY_LOCATION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ObserverLocation;
        if (parsed && typeof parsed.latitude === "number" && parsed.name) {
          queueMicrotask(() => {
            if (active) setLocation(parsed);
          });
          savedManual = parsed.elevationSource === "manual";
        }
      } else {
        queueMicrotask(() => {
          if (active) setLocation(resolveInitialObserverLocation(SKY_LOCATION_STORAGE_KEY));
        });
      }
    } catch {
      // Ignore storage errors
    }

    if (savedManual || gpsRequestedRef.current) {
      return () => {
        active = false;
      };
    }

    const delayMs = stage === "landing" ? 680 : 120;
    const timerId = window.setTimeout(() => {
      if (!active || gpsRequestedRef.current) return;
      gpsRequestedRef.current = true;

      void getCurrentPositionCrossPlatform({ timeoutMs: 10000, maximumAgeMs: 60000 })
        .then(async (coords) => {
          if (!active) return;
          const lat = Math.round(coords.latitude * 10000) / 10000;
          const lon = Math.round(coords.longitude * 10000) / 10000;
          const hasAlt =
            typeof coords.altitude === "number" && Number.isFinite(coords.altitude);
          const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
          const offsetHours = -new Date().getTimezoneOffset() / 60;

          let cityName = `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? "E" : "W"}`;
          let countryName = tz?.split("/")[0] || "GPS";

          try {
            const res = await fetch(
              `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&localityLanguage=en`,
            );
            if (res.ok) {
              const geo = (await res.json()) as {
                city?: string;
                locality?: string;
                principalSubdivision?: string;
                countryName?: string;
              };
              const resolvedCity = geo.city || geo.locality || geo.principalSubdivision;
              if (resolvedCity) cityName = resolvedCity;
              if (geo.countryName) countryName = geo.countryName;
            }
          } catch {
            // Keep offline GPS coordinates cleanly
          }

          if (!active) return;
          const gpsLoc: ObserverLocation = {
            name: cityName,
            country: countryName,
            latitude: lat,
            longitude: lon,
            timezoneOffsetHours: offsetHours,
            timeZone: tz,
            elevationMeters: hasAlt ? Math.round(coords.altitude as number) : 15,
            elevationSource: "gps",
          };
          handleSelectLocation(gpsLoc, false);
        })
        .catch(() => {
          // Keep IANA timezone / previously saved location cleanly if user denies permission
        });
    }, delayMs);

    return () => {
      active = false;
      window.clearTimeout(timerId);
    };
  }, [hydrated, stage, handleSelectLocation]);

  const statusClock = useMemo(
    () => (nowDate ? formatEnglishDateAndZone(nowDate, location) : null),
    [nowDate, location],
  );

  const locationDisplay =
    location.country && location.country !== location.name
      ? `${location.name}, ${location.country}`
      : location.name;

  const portalCards = useMemo(
    () => [
      {
        href: "/sky",
        title: "SKY MAP",
        image: "/mobile/portal-skymap.jpg",
        hoverBorder: "hover:border-sky-300/45 active:border-sky-300/55",
        icon: <ConstellationLinesIcon className="h-[18px] w-[18px] shrink-0 text-sky-200/90 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]" />,
      },
      {
        href: "/solar-system",
        title: "SOLAR SYSTEM",
        image: "/mobile/portal-solarsystem.jpg",
        hoverBorder: "hover:border-[#e8c682]/45 active:border-[#e8c682]/55",
        icon: <SolarPlanetsIcon className="h-[18px] w-[18px] shrink-0 text-[#f3dfb8] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]" />,
      },
      {
        href: "/satellites",
        title: "SATELLITES",
        image: "/mobile/portal-satellites.jpg",
        hoverBorder: "hover:border-sky-300/45 active:border-sky-300/55",
        icon: <OrbitalSatelliteIcon className="h-[18px] w-[18px] shrink-0 text-sky-200/90 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]" />,
      },
      {
        href: "/codex",
        title: "CODEX",
        image: "/mobile/portal-codex.jpg",
        hoverBorder: "hover:border-[#e8c682]/45 active:border-[#e8c682]/55",
        icon: <StarCatalogVaultIcon className="h-[18px] w-[18px] shrink-0 text-[#f3dfb8] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]" />,
      },
    ],
    [],
  );

  // Compute exact GPU transform for the SINGLE persistent circular logo
  const singleLogoStyle = useMemo<React.CSSProperties>(() => {
    if (!anchors) {
      return {
        left: "50%",
        top: "50%",
        transform: "translate3d(-50%, -50%, 0) scale(1.32)",
        opacity: 1,
      };
    }

    let cx = anchors.vw / 2;
    let cy = anchors.vh / 2;
    let scale = 86 / SINGLE_LOGO_BASE_PX;

    if (stage === "landing") {
      cx = anchors.landingLogo.cx;
      cy = anchors.landingLogo.cy;
      scale = anchors.landingLogo.w / SINGLE_LOGO_BASE_PX;
    } else if (stage === "menu") {
      cx = anchors.headerLogo.cx;
      cy = anchors.headerLogo.cy;
      scale = anchors.headerLogo.w / SINGLE_LOGO_BASE_PX;
    }

    return {
      left: 0,
      top: 0,
      transform: `translate3d(${cx - SINGLE_LOGO_BASE_PX / 2}px, ${cy - SINGLE_LOGO_BASE_PX / 2}px, 0) scale(${scale})`,
      opacity: 1,
    };
  }, [anchors, stage]);

  // Compute exact GPU transform for the SINGLE persistent BUMANTARA wordmark
  const singleTitleStyle = useMemo<React.CSSProperties>(() => {
    if (!anchors) {
      return {
        left: "50%",
        top: "50%",
        transform: "translate3d(-50%, 40px, 0) scale(0.92)",
        opacity: 0,
      };
    }

    const baseW = anchors.landingTitle.w;
    const baseH = anchors.landingTitle.h;
    let cx = anchors.vw / 2;
    let cy = anchors.vh / 2 + 60;
    let scale = 0.92;
    let opacity = 0;

    if (stage === "landing") {
      cx = anchors.landingTitle.cx;
      cy = anchors.landingTitle.cy;
      scale = 1;
      opacity = 1;
    } else if (stage === "menu") {
      cx = anchors.headerTitle.cx;
      cy = anchors.headerTitle.cy;
      scale = anchors.headerTitle.w / Math.max(baseW, 1);
      opacity = 1;
    }

    return {
      left: 0,
      top: 0,
      transform: `translate3d(${cx - baseW / 2}px, ${cy - baseH / 2}px, 0) scale(${scale})`,
      opacity,
    };
  }, [anchors, stage]);

  const sharedMotionClass = transitionsArmed
    ? "transition-[transform,opacity] duration-[680ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
    : "transition-none";

  return (
    <div
      ref={rootRef}
      className="relative flex h-[100dvh] w-screen flex-col justify-between overflow-hidden bg-[#000104] text-slate-100 select-none px-safe pt-safe pb-safe"
    >
      {/* Persistent Real-Time Country-Locked 8K Orbital Earth + 8K ESO Milky Way */}
      <MenuEarth
        observerLatDeg={location.latitude}
        observerLonDeg={location.longitude}
        inMenu={inMenu}
        onSceneReady={handleSceneReady}
      />

      {/* Subtle Top Optical Scrim in Home so header chrome stays crisp above raised Earth horizon */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 z-[5] h-20 bg-gradient-to-b from-[#000104]/80 via-[#000104]/36 to-transparent transition-opacity duration-[520ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          inMenu ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* ── SINGLE SHARED-ELEMENT BRAND (1 Logo + 1 Wordmark across Splash -> Landing -> Home) ── */}
      <div
        aria-hidden="true"
        style={singleLogoStyle}
        className={`pointer-events-none fixed z-20 h-16 w-16 origin-center overflow-hidden rounded-full border border-[#e8c682]/42 bg-[#000104] shadow-[0_0_24px_rgba(232,198,130,0.20),0_12px_30px_rgba(0,0,0,0.88)] will-change-transform ${sharedMotionClass}`}
      >
        <Image
          src="/bumantara-icon.jpg"
          alt="Bumantara"
          fill
          priority
          sizes="96px"
          className="object-cover"
        />
      </div>

      <h1
        style={singleTitleStyle}
        className={`pointer-events-none fixed z-20 origin-center whitespace-nowrap pl-[0.36em] font-[family-name:var(--font-orbitron)] text-xl font-normal tracking-[0.36em] text-white [text-shadow:0_2px_12px_rgba(0,1,4,0.98),0_0_28px_rgba(0,1,4,0.88)] will-change-transform sm:text-[26px] ${sharedMotionClass}`}
      >
        BUMANTARA
      </h1>

      {/* ── LANDING HERO ANCHORS + SUBTITLE + TAP ANYWHERE TO START ── */}
      <div
        aria-hidden={!isLanding}
        className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-between pt-[6.5vh] pb-[4.5vh] sm:pt-[8vh]"
      >
        {/* Invisible geometry slots reserving exact Landing coordinates for the single logo & wordmark */}
        <div className="flex flex-col items-center text-center">
          <div
            ref={landingLogoSlotRef}
            aria-hidden="true"
            className="invisible h-12 w-12 sm:h-14 sm:w-14"
          />
          <span
            ref={landingTitleSlotRef}
            aria-hidden="true"
            className="invisible mt-2.5 whitespace-nowrap pl-[0.36em] font-[family-name:var(--font-orbitron)] text-xl font-normal tracking-[0.36em] sm:text-[26px]"
          >
            BUMANTARA
          </span>

          <p
            style={{ transitionDelay: isLanding ? "160ms" : "0ms" }}
            className={`mt-1.5 pl-[0.34em] text-[9px] font-medium tracking-[0.34em] text-slate-100/92 uppercase [text-shadow:0_2px_10px_rgba(0,1,4,0.98),0_0_20px_rgba(0,1,4,0.86)] transition-all duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:text-[10px] ${
              isLanding
                ? "translate-y-0 opacity-100"
                : inMenu
                  ? "-translate-y-2 opacity-0"
                  : "translate-y-2 opacity-0"
            }`}
          >
            SKY &amp; SOLAR SYSTEM OBSERVATORY
          </p>
        </div>

        {/* Bottom Prompt / Real On-Demand Celestial Asset Downloader */}
        <div
          style={{ transitionDelay: isLanding ? "260ms" : "0ms" }}
          className={`flex flex-col items-center justify-center transition-all duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            isLanding ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
          }`}
        >
          {effectiveAssetPhase === "downloading" && assetProgress ? (
            <div className="pointer-events-auto w-[min(88vw,360px)] space-y-2 rounded-2xl border border-[#e8c682]/28 bg-[#030712]/80 px-4 py-3 shadow-[0_14px_38px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl">
              <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                <span className="truncate font-semibold tracking-[0.12em] text-[#f6e4bc] uppercase">
                  Downloading additional pack
                </span>
                <span className="shrink-0 font-bold text-white tabular-nums">
                  {assetProgress.percent}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.12]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#cfa760] via-[#f4ddb0] to-white transition-[width] duration-200"
                  style={{ width: `${Math.max(1, assetProgress.percent)}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] text-slate-300 tabular-nums">
                <span className="truncate text-slate-300/90">
                  {assetProgress.category} · {formatMegabytes(assetProgress.downloadedBytes)} /{" "}
                  {formatMegabytes(assetProgress.totalBytes)}
                </span>
                <span className="shrink-0 text-slate-400">
                  {assetProgress.completedFiles}/{assetProgress.totalFiles}
                </span>
              </div>
            </div>
          ) : effectiveAssetPhase === "checking" ? (
            <div className="flex items-center justify-center gap-3">
              <span className="h-px w-8 bg-gradient-to-r from-transparent to-[#e8c682]/45 sm:w-12" />
              <span className="pl-[0.24em] font-mono text-[10px] tracking-[0.24em] text-[#f3dfb8]/90 uppercase drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
                VERIFYING ADDITIONAL PACK
              </span>
              <span className="h-px w-8 bg-gradient-to-l from-transparent to-[#e8c682]/45 sm:w-12" />
            </div>
          ) : effectiveAssetPhase === "error" ? (
            <div className="pointer-events-auto relative z-40 flex flex-col items-center gap-2.5 rounded-2xl border border-[#e8c682]/26 bg-[#030712]/82 px-4 py-3 text-center shadow-[0_14px_38px_rgba(0,0,0,0.75)] backdrop-blur-xl">
              <span className="font-mono text-[10px] tracking-[0.10em] text-amber-200 uppercase">
                {assetMissingCount > 0
                  ? `${assetMissingCount} HD files need internet to download`
                  : "Unable to reach celestial asset server"}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightHaptic();
                    void runAssetSync();
                  }}
                  className="cursor-pointer rounded-xl border border-[#e8c682]/55 bg-[#e8c682]/18 px-3.5 py-1.5 font-mono text-[10px] font-semibold tracking-[0.14em] text-[#f6e4bc] uppercase transition-colors hover:bg-[#e8c682]/28 active:scale-95"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightHaptic();
                    setAssetPhase("ready");
                    setAssetProgress(null);
                  }}
                  className="cursor-pointer rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-1.5 font-mono text-[10px] font-medium tracking-[0.14em] text-slate-200 uppercase transition-colors hover:bg-white/[0.12] active:scale-95"
                >
                  Continue Offline
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-4">
              <span className="h-px w-11 bg-gradient-to-r from-transparent to-white/40 sm:w-16" />
              <span className="animate-pulse-slow pl-[0.28em] text-[10px] font-medium tracking-[0.28em] text-slate-100/90 uppercase drop-shadow-[0_2px_14px_rgba(0,0,0,0.98)] motion-reduce:animate-none sm:text-[11px]">
                TAP ANYWHERE TO START
              </span>
              <span className="h-px w-11 bg-gradient-to-l from-transparent to-white/40 sm:w-16" />
            </div>
          )}
        </div>
      </div>

      {/* Zero-Delay Full-Screen Interactive Trigger on Landing (only active once ready) */}
      {!inMenu && canEnterFromLanding && (
        <button
          type="button"
          data-sfx="enter"
          onClick={handleEnterExploration}
          aria-label="Tap anywhere to start Bumantara"
          className="absolute inset-0 z-30 cursor-pointer appearance-none bg-transparent focus-visible:outline-offset-[-6px]"
        />
      )}

      {/* ── MAIN MENU TOP HEADER BAR (contains invisible slots where the single logo & wordmark dock) ── */}
      <header
        inert={!inMenu}
        className="relative z-10 flex shrink-0 items-center justify-between px-4 pt-2 sm:px-6 sm:pt-2.5"
      >
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          {/* Invisible docking slots measured for sub-pixel shared-element landing */}
          <div
            ref={headerLogoSlotRef}
            aria-hidden="true"
            className="invisible h-7 w-7 shrink-0 sm:h-8 sm:w-8"
          />
          <span
            ref={headerTitleSlotRef}
            aria-hidden="true"
            className="invisible shrink-0 whitespace-nowrap pl-[0.36em] font-[family-name:var(--font-orbitron)] text-[10.5px] font-normal tracking-[0.36em] sm:text-[13px]"
          >
            BUMANTARA
          </span>

          {/* Secondary header descriptor glides in smoothly as the single wordmark docks */}
          <span
            style={{ transitionDelay: inMenu ? "220ms" : "0ms" }}
            className={`hidden h-3 w-px bg-white/20 transition-all duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:inline-block ${
              inMenu ? "scale-y-100 opacity-100" : "scale-y-0 opacity-0"
            }`}
          />
          <span
            style={{ transitionDelay: inMenu ? "260ms" : "0ms" }}
            className={`hidden truncate text-[10.5px] font-medium tracking-[0.06em] text-slate-200/80 drop-shadow-[0_1px_10px_rgba(0,0,0,0.95)] transition-all duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:inline ${
              inMenu ? "translate-x-0 opacity-100" : "-translate-x-2 opacity-0"
            }`}
          >
            Sky &amp; Solar System Observatory
          </span>
        </div>

        {/* Real Functional Actions Only: Tier Badge / Upgrade CTA + Location Picker + Settings */}
        <div
          style={{ transitionDelay: inMenu ? "160ms" : "0ms" }}
          className={`flex shrink-0 items-center gap-1.5 sm:gap-2 transition-all duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            inMenu
              ? "translate-y-0 opacity-100"
              : "pointer-events-none -translate-y-2 opacity-0"
          }`}
        >
          {isEnforced && (
            <>
              {isPro ? (
                <span
                  aria-label="Bumantara Pro"
                  title="Bumantara Pro"
                  className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#e8c682]/45 bg-[#080d1c]/72 px-2.5 font-[family-name:var(--font-orbitron)] text-[9.5px] font-semibold tracking-[0.18em] text-[#f5dfb3] uppercase shadow-[inset_0_1px_0_rgba(232,198,130,0.28),0_4px_14px_rgba(0,0,0,0.45)] backdrop-blur-md sm:h-8 sm:px-3"
                >
                  <Crown className="h-3 w-3 text-[#e8c682]" />
                  <span>PRO</span>
                </span>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex h-7 items-center whitespace-nowrap rounded-full border border-white/[0.12] bg-[#030814]/58 px-2.5 text-[10px] font-medium tracking-[0.04em] text-slate-300/90 backdrop-blur-md sm:h-8 sm:px-3 sm:text-[10.5px]">
                    Free Version
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      openPaywall();
                    }}
                    aria-label="Upgrade to Pro"
                    title="Upgrade to Pro"
                    className="inline-flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[#f2d89d]/65 bg-gradient-to-r from-[#d4ab61] via-[#ecd095] to-[#d4ab61] px-3 text-[10px] font-semibold tracking-[0.03em] text-[#0b0e17] shadow-[0_4px_16px_rgba(232,198,130,0.28),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all duration-200 hover:brightness-105 active:scale-95 sm:h-8 sm:px-3.5 sm:text-[10.5px]"
                  >
                    <Crown className="h-3 w-3 shrink-0" />
                    <span>Upgrade to Pro</span>
                  </button>
                </div>
              )}
              <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-white/15" />
            </>
          )}
          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              setIsLocationOpen(true);
            }}
            aria-label="Choose Observation Location"
            title="Observation Location"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/[0.13] bg-[#030814]/52 text-sky-200/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_6px_18px_rgba(0,0,0,0.45)] backdrop-blur-md transition-all duration-200 hover:border-sky-300/45 hover:text-white active:scale-95 sm:h-9 sm:w-9"
          >
            <ObserverPinIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              setIsSettingsOpen(true);
            }}
            aria-label="Bumantara Settings"
            title="Settings"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/[0.13] bg-[#030814]/52 text-slate-200/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_6px_18px_rgba(0,0,0,0.45)] backdrop-blur-md transition-all duration-200 hover:border-[#e8c682]/45 hover:text-white active:scale-95 sm:h-9 sm:w-9"
          >
            <OrbitalSettingsIcon className="h-[17px] w-[17px]" />
          </button>
        </div>
      </header>

      {/* ── MAIN MENU: Unobstructed 8K Earth Horizon + 4 Quiet Prestige Cards + Live Pill ── */}
      <div
        inert={!inMenu}
        className="relative z-10 mx-auto flex min-h-0 w-full max-w-[1080px] flex-1 flex-col justify-end px-4 pb-2.5 sm:px-6 sm:pb-3"
      >
        <div className="space-y-2.5 sm:space-y-3">
          <main className="grid grid-cols-4 gap-2.5 sm:gap-3.5 md:gap-4">
            {portalCards.map((card, idx) => (
              <Link
                key={card.href}
                href={card.href}
                onClick={() => void triggerLightHaptic()}
                style={{ transitionDelay: inMenu ? `${120 + idx * 45}ms` : "0ms" }}
                className={`group relative flex h-[clamp(104px,31vh,150px)] flex-col justify-between overflow-hidden rounded-[18px] border border-white/[0.13] bg-[#030711]/75 shadow-[0_18px_38px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-md transition-all duration-[520ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none hover:-translate-y-0.5 active:scale-[0.975] ${card.hoverBorder} ${
                  inMenu
                    ? "translate-y-0 scale-100 opacity-100"
                    : "pointer-events-none translate-y-4 scale-[0.98] opacity-0"
                }`}
              >
                <Image
                  src={card.image}
                  alt={card.title}
                  fill
                  priority
                  sizes="25vw"
                  className="object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#02050d]/98 via-[#02050d]/42 to-[#02050d]/15"
                />
                {/* Clean Top-Left Celestial Emblem (zero clutter / zero numbering) */}
                <div className="relative z-10 flex items-center justify-between px-3 pt-2.5 sm:px-3.5 sm:pt-3">
                  {card.icon}
                </div>
                {/* Sculptural 2-Line Responsive Fauna Thin Label (never truncates) */}
                <div className="relative z-10 flex items-end justify-between gap-1.5 px-3 pb-2.5 sm:px-3.5 sm:pb-3">
                  <span className="font-[family-name:var(--font-orbitron)] text-[clamp(12px,1.85vw,16px)] leading-[1.22] font-normal tracking-[0.08em] text-white uppercase text-balance [text-shadow:0_2px_10px_rgba(0,1,4,0.96),0_0_18px_rgba(0,1,4,0.82)] sm:tracking-[0.10em]">
                    {card.title}
                  </span>
                  <ChevronRight className="mb-0.5 h-3.5 w-3.5 shrink-0 text-slate-300/75 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-white" />
                </div>
              </Link>
            ))}
          </main>

          {/* Clean Centered Live Telemetry Pill Bar */}
          <footer
            style={{ transitionDelay: inMenu ? "280ms" : "0ms" }}
            className={`flex justify-center transition-all duration-[500ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              inMenu
                ? "translate-y-0 opacity-100"
                : "pointer-events-none translate-y-2.5 opacity-0"
            }`}
          >
            <div className="inline-flex max-w-full items-center gap-2.5 rounded-full border border-white/[0.11] bg-[#030712]/78 px-3.5 py-1.5 text-[10px] text-slate-200 shadow-[0_10px_28px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.10)] backdrop-blur-xl sm:gap-3 sm:px-4 sm:text-[11px]">
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/14 px-2 py-0.5 font-mono text-[9px] font-semibold tracking-[0.10em] text-emerald-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)] motion-reduce:animate-none" />
                LIVE
              </span>

              {statusClock && (
                <>
                  <span className="hidden h-3 w-px bg-white/15 sm:inline-block" />
                  <span className="hidden shrink-0 text-slate-200/88 sm:inline">
                    {statusClock.dateLabel}
                  </span>
                  <span className="h-3 w-px bg-white/15" />
                  <span className="shrink-0 font-medium tabular-nums text-white">
                    {statusClock.timeWithZone}
                  </span>
                </>
              )}

              <span className="h-3 w-px bg-white/15" />

              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setIsLocationOpen(true);
                }}
                title="Tap to change observation location"
                className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 truncate text-sky-200/95 transition-colors hover:text-white"
              >
                <ObserverPinIcon className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                <span className="truncate">{locationDisplay}</span>
              </button>

              {isNative && isPro && (effectiveAssetPhase === "downloading" || assetMissingCount > 0) && (
                <>
                  <span className="h-3 w-px bg-white/15" />
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      setIsSettingsOpen(true);
                    }}
                    title="Manage Additional Celestial Data Pack"
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#e8c682]/35 bg-[#e8c682]/14 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-[#f6e4bc] tabular-nums transition-colors hover:bg-[#e8c682]/24 active:scale-95"
                  >
                    {effectiveAssetPhase === "downloading" && assetProgress
                      ? `Downloading ${assetProgress.percent}%`
                      : `Pack · ${assetMissingCount} pending`}
                  </button>
                </>
              )}
            </div>
          </footer>
        </div>
      </div>

      {/* Location Selector Modal (switches country/city & rotates Earth immediately) */}
      <SkyLocationModal
        isOpen={isLocationOpen}
        onClose={() => setIsLocationOpen(false)}
        location={location}
        observationDate={nowDate ?? new Date()}
        onSelectLocation={(loc) => handleSelectLocation(loc, true)}
      />

      <MobileSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onReplayTitleScreen={() => {
          setStageOverride("landing");
          void runAssetSync();
        }}
        onAssetsChanged={() => {
          void checkCelestialAssets().then((res) => {
            setAssetMissingCount(res.missingFiles);
          });
        }}
      />
    </div>
  );
}
