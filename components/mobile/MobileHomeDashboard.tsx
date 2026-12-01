"use client";

/**
 * MobileHomeDashboard — NASA / JPL Aerospace Flight-Deck Observatory Home for Bumantara.
 *
 * Rendered ONLY inside packaged Capacitor native apps (`isCapacitorNative() === true` / `BUILD_TARGET=mobile`).
 * Web browsers always render the original Cakrapala landing page (`NavbarArc` + `HeroOrbital`).
 *
 * Visual Architecture:
 *  - Deep-space ESO Milky Way panorama with subtle orbital trajectory range rings and
 *    a sapphire-silver orbital Earth horizon limb (zero fantasy/arch motifs, zero bento AI slop).
 *  - Four symmetrical chamfered octagonal spacecraft-viewport modules:
 *      01 SKY MAP · 02 SOLAR SYSTEM · 03 SATELLITES · 04 CODEX
 *  - Live offline topocentric telemetry header & horizon coordinate strip.
 */

import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { OrbitalSettingsIcon } from "@/components/mobile/BumantaraSpaceIcons";
import {
  PRESET_CITIES,
  computeSunPosition,
  formatObserverClock,
  type ObserverLocation,
} from "@/lib/astronomy/topocentricSky";
import { computeMoonObservingReport } from "@/lib/astronomy/moonObserving";
import { computeElevationTelemetry } from "@/lib/astronomy/observerElevation";
import {
  getCurrentPositionCrossPlatform,
  triggerLightHaptic,
} from "@/lib/mobile/nativeBridge";
import { getBumantaraSettings } from "@/lib/mobile/soundEngine";
import BumantaraTitleScreen from "./BumantaraTitleScreen";
import MobileSettingsModal from "./MobileSettingsModal";

const TITLE_ENTERED_SESSION_KEY = "bumantara_title_entered_v1";
const SKY_LOCATION_STORAGE_KEY = "cakrapala_sky_location_v3";

const DEFAULT_LOCATION: ObserverLocation =
  PRESET_CITIES.find((c) => c.name === "New York") ?? PRESET_CITIES[0];

interface FlightDeckModuleSpec {
  id: string;
  href: string;
  title: string;
  spec: string;
  image: string;
  alt: string;
}

const FLIGHT_DECK_MODULES: readonly FlightDeckModuleSpec[] = [
  {
    id: "skymap",
    href: "/sky",
    title: "SKY MAP",
    spec: "TRUE-NORTH GYRO",
    image: "/mobile/portal-skymap.jpg",
    alt: "Celestial Dome Sky Map",
  },
  {
    id: "solarsystem",
    href: "/solar-system",
    title: "SOLAR SYSTEM",
    spec: "VSOP87 3D ORRERY",
    image: "/mobile/portal-solarsystem.jpg",
    alt: "Heliocentric Solar System Orrery",
  },
  {
    id: "satellites",
    href: "/satellites",
    title: "SATELLITES",
    spec: "SGP4 FLEET · 1K+",
    image: "/mobile/portal-satellites.jpg",
    alt: "Orbital Satellites Telemetry",
  },
  {
    id: "codex",
    href: "/codex",
    title: "CODEX",
    spec: "IAU / NASA ARCHIVE",
    image: "/mobile/portal-codex.jpg",
    alt: "Space Codex Deep-Space Archive",
  },
] as const;

/** Crisp 45° chamfered octagonal spacecraft-viewport clip-path (pure aerospace geometry). */
const AEROSPACE_CHAMFER_CLIP =
  "polygon(14px 0%, calc(100% - 14px) 0%, 100% 14px, 100% calc(100% - 14px), calc(100% - 14px) 100%, 14px 100%, 0% calc(100% - 14px), 0% 14px)";

/** Single precision chamfered NASA spacecraft viewport module card. */
function AerospaceViewportModule({
  mod,
  index,
}: {
  mod: FlightDeckModuleSpec;
  index: number;
}) {
  const uid = useId().replace(/:/g, "");
  const strokeGradId = `vp-stroke-${uid}`;

  return (
    <Link
      href={mod.href}
      onClick={() => void triggerLightHaptic()}
      style={{ animationDelay: `${50 + index * 65}ms` }}
      className="animate-bumantara-card group relative flex h-full w-full items-center justify-center transition-transform duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.97]"
    >
      <div className="relative h-full max-h-[340px] w-full max-w-[235px]">
        {/* Chamfered Spacecraft Window Surface */}
        <div
          style={{ clipPath: AEROSPACE_CHAMFER_CLIP }}
          className="relative h-full w-full overflow-hidden bg-[#03060e] shadow-[0_20px_50px_rgba(0,0,0,0.85)]"
        >
          <Image
            src={mod.image}
            alt={mod.alt}
            fill
            sizes="(max-width: 1024px) 24vw, 240px"
            priority
            className="object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.045]"
          />

          {/* Clean Optical Vignette for High-Contrast Aerospace Telemetry */}
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#02050c]/65 via-transparent to-[#02050c]/95"
            aria-hidden="true"
          />

          {/* Subtle Press Illumination */}
          <div
            className="pointer-events-none absolute inset-0 bg-sky-300/0 transition-colors duration-200 group-active:bg-sky-300/[0.08]"
            aria-hidden="true"
          />

          {/* Bottom Aerospace Instrument Title Block */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 px-3.5 pb-3.5">
            <div className="mb-2 flex items-center gap-2">
              <span className="h-px flex-1 bg-gradient-to-r from-[#e8c682]/65 to-transparent" />
              <span className="h-1 w-1 bg-[#e8c682]/80" />
            </div>
            <h2 className="font-[family-name:var(--font-orbitron)] text-[11.5px] font-semibold tracking-[0.20em] text-white sm:text-[12.5px]">
              {mod.title}
            </h2>
            <p className="mt-0.5 font-mono text-[8.5px] tracking-[0.18em] text-slate-300/75 uppercase sm:text-[9px]">
              {mod.spec}
            </p>
          </div>
        </div>

        {/* Crisp Vector Metallic Chamfered Octagon Bevel & Corner Registration Ticks */}
        <svg
          viewBox="0 0 200 280"
          preserveAspectRatio="none"
          fill="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={strokeGradId} x1="0" y1="0" x2="200" y2="280" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#e2e8f0" stopOpacity="0.55" />
              <stop offset="45%" stopColor="#38bdf8" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#e8c682" stopOpacity="0.62" />
            </linearGradient>
          </defs>
          <polygon
            points="12,1 188,1 199,12 199,268 188,279 12,279 1,268 1,12"
            stroke={`url(#${strokeGradId})`}
            strokeWidth="1.1"
            vectorEffect="non-scaling-stroke"
          />
          {/* Subtle Precision NASA Corner Bevel Highlights */}
          <polyline
            points="1,26 1,12 12,1 26,1"
            stroke="#f8fafc"
            strokeOpacity="0.72"
            strokeWidth="1.4"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points="174,279 188,279 199,268 199,254"
            stroke="#e8c682"
            strokeOpacity="0.82"
            strokeWidth="1.4"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
    </Link>
  );
}

export default function MobileHomeDashboard() {
  const [location, setLocation] = useState<ObserverLocation>(DEFAULT_LOCATION);
  const [nowDate, setNowDate] = useState(() => new Date());
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Show cinematic Milky Way Title Screen once per cold launch (respects user Setting)
  const [showTitleGate, setShowTitleGate] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try {
      if (!getBumantaraSettings().showTitleOnLaunch) return false;
      return window.sessionStorage.getItem(TITLE_ENTERED_SESSION_KEY) !== "1";
    } catch {
      return true;
    }
  });
  const [enterWaveKey, setEnterWaveKey] = useState(0);

  const handleDismissTitleGate = () => {
    try {
      window.sessionStorage.setItem(TITLE_ENTERED_SESSION_KEY, "1");
    } catch {
      // Ignore storage failures
    }
    setShowTitleGate(false);
    setEnterWaveKey((k) => k + 1);
  };

  // Android hardware Back closes Settings modal first before double-back exit
  useEffect(() => {
    const onNativeBack = (e: Event) => {
      if (isSettingsOpen) {
        e.preventDefault();
        setIsSettingsOpen(false);
      }
    };
    window.addEventListener("cakrapala:back", onNativeBack);
    return () => window.removeEventListener("cakrapala:back", onNativeBack);
  }, [isSettingsOpen]);

  useEffect(() => {
    const id = window.setInterval(() => setNowDate(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    const initLoc = () => {
      try {
        const saved = localStorage.getItem(SKY_LOCATION_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as ObserverLocation;
          if (parsed && typeof parsed.latitude === "number" && parsed.name) {
            if (active) setLocation(parsed);
            return;
          }
        }
      } catch {
        // Ignore storage errors
      }

      void getCurrentPositionCrossPlatform({ timeoutMs: 8000, maximumAgeMs: 120000 })
        .then((coords) => {
          if (!active) return;
          const hasAlt =
            typeof coords.altitude === "number" && Number.isFinite(coords.altitude);
          setLocation({
            name: "Current GPS",
            country: "Live Fix",
            latitude: Math.round(coords.latitude * 10000) / 10000,
            longitude: Math.round(coords.longitude * 10000) / 10000,
            timezoneOffsetHours: -new Date().getTimezoneOffset() / 60,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined,
            elevationMeters: hasAlt ? Math.round(coords.altitude as number) : 10,
            elevationSource: hasAlt ? "gps" : "preset",
          });
        })
        .catch(() => {
          // Keep default cleanly
        });
    };

    queueMicrotask(initLoc);
    return () => {
      active = false;
    };
  }, []);

  const elev = location.elevationMeters ?? 10;
  const elevTelemetry = useMemo(() => computeElevationTelemetry(elev), [elev]);
  const solar = useMemo(
    () => computeSunPosition(nowDate, location.latitude, location.longitude, elev),
    [nowDate, location.latitude, location.longitude, elev],
  );
  const moonReport = useMemo(
    () => computeMoonObservingReport(nowDate, location),
    [nowDate, location],
  );
  const localClock = useMemo(
    () => formatObserverClock(nowDate, location, false),
    [nowDate, location],
  );

  const latLabel = `${Math.abs(location.latitude).toFixed(2)}°${location.latitude >= 0 ? "N" : "S"}`;
  const lonLabel = `${Math.abs(location.longitude).toFixed(2)}°${location.longitude >= 0 ? "E" : "W"}`;

  return (
    <div className="relative flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#02040a] text-slate-100 select-none px-safe pt-safe pb-safe">
      {/* AAA Cinematic Cold-Launch Milky Way Title Gate (once per app session) */}
      {showTitleGate && <BumantaraTitleScreen onEnter={handleDismissTitleGate} />}

      {/* ── Layer 1: Gargantua Relativistic Black Hole Cinematic Backdrop ─── */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <Image
          src="/mobile/home-blackhole-bg.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="scale-[1.03] object-cover object-center opacity-[0.58] saturate-[1.05]"
        />
        {/* Balanced cinematic obsidian scrim: lets accretion ring glow while preserving 100% UI legibility */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#02040a]/78 via-[#02040a]/38 to-[#02040a]/88" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_22%,rgba(2,4,10,0.72)_100%)]" />
      </div>

      {/* ── Layer 2: Precision NASA Orbital Telemetry Range Rings ─────────── */}
      <svg
        viewBox="0 0 1200 540"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {/* Fine Aerospace Range-Ring Trajectories */}
        <circle cx="600" cy="480" r="415" stroke="#e8c682" strokeOpacity="0.10" strokeWidth="0.8" />
        <circle
          cx="600"
          cy="480"
          r="485"
          stroke="#cbd5e1"
          strokeOpacity="0.08"
          strokeWidth="0.7"
          strokeDasharray="3 8"
        />

        {/* Subtle Horizontal Flight-Deck Reference Hairline */}
        <line x1="48" y1="270" x2="1152" y2="270" stroke="#e8c682" strokeOpacity="0.06" strokeWidth="0.75" />
      </svg>

      {/* ── Layer 3: NASA Mission Control Minimalist Top Header ───────────── */}
      <header className="relative z-10 flex shrink-0 items-center justify-between border-b border-white/[0.08] px-3.5 py-2 sm:px-6">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="h-7 w-7 shrink-0 overflow-hidden rounded-full border border-[#e8c682]/40 bg-[#02040a] shadow-[0_0_12px_rgba(232,198,130,0.22)] sm:h-8 sm:w-8">
            <Image
              src="/bumantara-icon.jpg"
              alt="Bumantara"
              width={32}
              height={32}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-[family-name:var(--font-orbitron)] text-[12px] font-semibold tracking-[0.34em] text-white sm:text-[13px]">
              BUMANTARA
            </h1>
            <span className="hidden h-3 w-px bg-white/20 md:inline-block" />
            <span className="hidden font-mono text-[9px] tracking-[0.24em] text-sky-300/75 uppercase md:inline">
              Space Observatory
            </span>
          </div>
        </div>

        {/* Clean Inline Live Telemetry + Settings Trigger */}
        <div className="flex items-center gap-3 font-mono text-[10px] tracking-[0.10em] text-slate-300/85 sm:gap-3.5">
          <div className="hidden items-center gap-2 sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
            <span className="max-w-[115px] truncate text-white">{location.name}</span>
            <span className="text-white/20">·</span>
            <span className="tabular-nums text-sky-300/90">{elevTelemetry.elevationMeters}m</span>
            <span className="hidden text-white/20 md:inline">·</span>
            <span className="hidden tabular-nums text-slate-300 md:inline">{localClock.time}</span>
          </div>

          <span className="hidden h-3.5 w-px bg-white/15 sm:inline-block" />

          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              setIsSettingsOpen(true);
            }}
            aria-label="Open Bumantara Settings"
            title="Settings"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-sky-200/90 transition-all hover:bg-sky-400/[0.10] hover:text-white active:scale-90"
          >
            <OrbitalSettingsIcon className="h-[20px] w-[20px]" />
          </button>
        </div>
      </header>

      {/* ── Layer 4: 4 Precision Chamfered Aerospace Viewports ────────────── */}
      <main
        key={enterWaveKey}
        className={`relative z-10 mx-auto grid min-h-0 w-full max-w-[1060px] flex-1 grid-cols-4 items-center gap-2.5 px-3.5 py-3 transition-opacity duration-500 sm:gap-4 sm:px-6 sm:py-4 md:gap-5 ${
          showTitleGate ? "opacity-0" : "opacity-100"
        }`}
      >
        {FLIGHT_DECK_MODULES.map((mod, idx) => (
          <AerospaceViewportModule key={mod.id} mod={mod} index={idx} />
        ))}
      </main>

      {/* ── Layer 5: Lower Orbital Horizon Ephemeris Telemetry Bar ────────── */}
      <footer className="pointer-events-none relative z-10 flex shrink-0 items-center justify-center gap-3 pb-1.5 font-mono text-[9px] tracking-[0.20em] text-slate-300/75 uppercase sm:pb-2 sm:text-[9.5px]">
        <span className="hidden tabular-nums text-slate-400 sm:inline">
          {latLabel} · {lonLabel}
        </span>
        <span className="hidden text-white/20 sm:inline">|</span>
        <span className="tabular-nums text-sky-200/90">
          SUN {solar.altitudeDeg >= 0 ? "+" : ""}
          {solar.altitudeDeg.toFixed(0)}°
        </span>
        <span className="text-white/20">|</span>
        <span className="tabular-nums text-[#e8c682]/90">
          {moonReport.totalMoonlessHours > 0
            ? `DARK WINDOW ${moonReport.totalMoonlessHours.toFixed(1)}H`
            : moonReport.darknessRating}
        </span>
        <span className="hidden text-white/20 md:inline">|</span>
        <span className="hidden text-slate-400 md:inline">OFFLINE EPHEMERIS</span>
      </footer>

      <MobileSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onReplayTitleScreen={() => setShowTitleGate(true)}
      />
    </div>
  );
}
