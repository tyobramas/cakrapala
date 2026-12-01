"use client";

/**
 * BumantaraTitleScreen — AAA Cold-Launch Title Screen & On-Demand Celestial Resource Patcher.
 *
 * Launch Flow:
 *  1. Android OS splash transitions directly here (zero double static splash).
 *  2. Runs real asset verification (`CHECKING CELESTIAL DATA…`) against local flash storage.
 *  3. If any high-res sky/planet/constellation assets are not yet downloaded, downloads them
 *     automatically with a live champagne-gold MB progress bar (`DOWNLOADING · XX / YY MB`)
 *     and caches them permanently offline.
 *  4. Once verified 100% ready, smoothly cross-fades into `TAP ANYWHERE TO ENTER`.
 *  5. Tapping triggers cosmic `enter.mp3` chime + 660ms warp-dissolve into the Home Menu.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { RefreshCw, WifiOff } from "lucide-react";
import { triggerLightHaptic } from "@/lib/mobile/nativeBridge";
import { playSfx, syncAmbientAudio } from "@/lib/mobile/soundEngine";
import {
  checkCelestialAssets,
  downloadCelestialAssets,
  formatMegabytes,
  type AssetDownloadProgress,
} from "@/lib/mobile/assetPatcher";

import {
  BUMANTARA_VERSION_LABEL,
} from "@/lib/mobile/appVersion";

const APP_VERSION_LABEL = BUMANTARA_VERSION_LABEL;
const RETICLE_TICKS = Array.from({ length: 24 }, (_, i) => i * 15);

const STARFIELD_POINTS = [
  { left: "8%", top: "16%", size: 2, delay: "0s", dur: "4.2s" },
  { left: "14%", top: "68%", size: 1.5, delay: "1.1s", dur: "5.1s" },
  { left: "19%", top: "28%", size: 2.5, delay: "0.4s", dur: "3.8s" },
  { left: "23%", top: "82%", size: 1.5, delay: "2.2s", dur: "4.8s" },
  { left: "28%", top: "14%", size: 1.5, delay: "1.6s", dur: "5.5s" },
  { left: "34%", top: "74%", size: 2, delay: "0.8s", dur: "4.4s" },
  { left: "41%", top: "11%", size: 2, delay: "2.7s", dur: "4.9s" },
  { left: "58%", top: "13%", size: 2.5, delay: "0.6s", dur: "3.9s" },
  { left: "65%", top: "79%", size: 1.5, delay: "1.9s", dur: "5.2s" },
  { left: "72%", top: "21%", size: 2, delay: "0.3s", dur: "4.6s" },
  { left: "77%", top: "64%", size: 2, delay: "2.4s", dur: "4.1s" },
  { left: "83%", top: "18%", size: 2.5, delay: "1.3s", dur: "3.7s" },
  { left: "88%", top: "48%", size: 1.5, delay: "0.9s", dur: "5.0s" },
  { left: "92%", top: "74%", size: 2, delay: "2.1s", dur: "4.3s" },
  { left: "11%", top: "44%", size: 1.5, delay: "1.7s", dur: "4.7s" },
  { left: "86%", top: "31%", size: 1.5, delay: "0.2s", dur: "5.4s" },
  { left: "31%", top: "36%", size: 1.5, delay: "2.8s", dur: "4.5s" },
  { left: "69%", top: "41%", size: 1.5, delay: "1.4s", dur: "4.2s" },
];

type PatcherPhase = "checking" | "downloading" | "error" | "ready";

export interface BumantaraTitleScreenProps {
  onEnter: () => void;
}

export default function BumantaraTitleScreen({ onEnter }: BumantaraTitleScreenProps) {
  const [phase, setPhase] = useState<PatcherPhase>("checking");
  const [checkPercent, setCheckPercent] = useState(12);
  const [progress, setProgress] = useState<AssetDownloadProgress>({
    downloadedBytes: 0,
    totalBytes: 0,
    completedFiles: 0,
    totalFiles: 0,
    category: "Celestial Ephemeris",
    percent: 0,
  });
  const [failedCount, setFailedCount] = useState(0);
  const [exiting, setExiting] = useState(false);
  const runIdRef = useRef(0);

  const runAssetCheckAndSync = useCallback(async () => {
    const myRun = ++runIdRef.current;
    setPhase("checking");
    setCheckPercent(15);
    setFailedCount(0);

    const checkTick = window.setInterval(() => {
      setCheckPercent((prev) => (prev < 88 ? prev + 16 : prev));
    }, 85);

    const startTime = performance.now();
    const check = await checkCelestialAssets();
    window.clearInterval(checkTick);
    if (myRun !== runIdRef.current) return;

    if (check.isComplete) {
      setCheckPercent(100);
      // Graceful ~520ms check completion sweep so user clearly sees 100% Verified before TAP ANYWHERE TO ENTER
      const elapsed = performance.now() - startTime;
      const waitMs = Math.max(220, 620 - elapsed);
      window.setTimeout(() => {
        if (myRun !== runIdRef.current) return;
        setPhase("ready");
      }, waitMs);
      return;
    }

    // Missing assets detected -> download automatically with real-time byte progress
    setProgress({
      downloadedBytes: check.installedBytes,
      totalBytes: check.totalBytes,
      completedFiles: check.installedFiles,
      totalFiles: check.totalFiles,
      category: "Celestial Textures",
      percent:
        check.totalBytes > 0
          ? Math.round((check.installedBytes / check.totalBytes) * 100)
          : 0,
    });
    setPhase("downloading");

    try {
      const res = await downloadCelestialAssets((p) => {
        if (myRun !== runIdRef.current) return;
        setProgress(p);
      });
      if (myRun !== runIdRef.current) return;

      if (res.isComplete || res.failedCount === 0) {
        setProgress({
          downloadedBytes: res.totalBytes,
          totalBytes: res.totalBytes,
          completedFiles: res.totalFiles,
          totalFiles: res.totalFiles,
          category: "All Celestial Packs Verified",
          percent: 100,
        });
        window.setTimeout(() => {
          if (myRun !== runIdRef.current) return;
          setPhase("ready");
        }, 320);
      } else {
        setFailedCount(res.failedCount);
        setPhase("error");
      }
    } catch {
      if (myRun !== runIdRef.current) return;
      setFailedCount(check.missingFiles || 1);
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void runAssetCheckAndSync();
    }, 60);
    return () => {
      runIdRef.current += 1;
      window.clearTimeout(id);
    };
  }, [runAssetCheckAndSync]);

  const handleEnter = useCallback(() => {
    if (phase !== "ready" || exiting) return;
    setExiting(true);
    playSfx("enter");
    syncAmbientAudio();
    void triggerLightHaptic();
    window.setTimeout(() => {
      onEnter();
    }, 660);
  }, [phase, exiting, onEnter]);

  // Allow Enter / Space once assets are ready
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase === "ready" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        handleEnter();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, handleEnter]);

  const isReady = phase === "ready";

  return (
    <div
      role={isReady ? "button" : undefined}
      tabIndex={isReady ? 0 : undefined}
      data-sfx="enter"
      aria-label="Bumantara Deep Space Observatory"
      onClick={isReady ? handleEnter : undefined}
      className={`fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col items-center justify-between overflow-hidden bg-[#000104] text-slate-100 select-none transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isReady ? "cursor-pointer" : "cursor-default"
      } ${exiting ? "pointer-events-none opacity-0" : "opacity-100"}`}
    >
      {/* Subtle Starlight Warp Bloom when entering Home */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-20 transition-opacity duration-500 ease-out ${
          exiting ? "opacity-100" : "opacity-0"
        }`}
        style={{
          background:
            "radial-gradient(circle at 50% 48%, rgba(248, 226, 176, 0.22) 0%, rgba(56, 189, 248, 0.08) 38%, rgba(0, 1, 4, 0) 72%)",
        }}
      />

      {/* 1. Full-Bleed Animated Milky Way Panorama Backdrop */}
      <div
        className={`pointer-events-none absolute inset-0 overflow-hidden transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          exiting ? "scale-[1.15]" : "scale-100"
        }`}
        aria-hidden="true"
      >
        <div className="animate-bumantara-milkyway absolute -inset-[8%] h-[116%] w-[116%]">
          <Image
            src="/textures/milkyway.jpg"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-center opacity-85 brightness-[0.88] contrast-[1.14] saturate-[1.08]"
          />
        </div>

        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 68% 58% at 50% 47%, rgba(232, 198, 130, 0.12) 0%, rgba(12, 24, 52, 0.34) 46%, rgba(0, 1, 4, 0.90) 86%)",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#000104]/75 via-transparent to-[#000104]/92" />

        {STARFIELD_POINTS.map((star, idx) => (
          <span
            key={idx}
            className="animate-bumantara-twinkle absolute rounded-full bg-[#fff8e7]"
            style={{
              left: star.left,
              top: star.top,
              width: `${star.size}px`,
              height: `${star.size}px`,
              animationDelay: star.delay,
              animationDuration: star.dur,
              boxShadow: "0 0 6px rgba(248, 226, 176, 0.85)",
            }}
          />
        ))}
      </div>

      {/* Top Spacer */}
      <div className="relative z-10 h-4 shrink-0 pt-safe" aria-hidden="true" />

      {/* 2. Centerpiece — Prestige Bumantara Emblem + Horological Astrolabe + Wordmark */}
      <div
        className={`animate-bumantara-reveal relative z-10 flex flex-col items-center text-center transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          exiting ? "-translate-y-6 scale-[1.06] opacity-0 blur-[2px]" : "translate-y-0 scale-100 opacity-100"
        }`}
      >
        <div className="relative flex h-24 w-24 items-center justify-center sm:h-28 sm:w-28">
          <div
            className="pointer-events-none absolute -inset-4 rounded-full blur-2xl"
            style={{
              background:
                "radial-gradient(circle, rgba(232, 198, 130, 0.24) 0%, rgba(56, 189, 248, 0.08) 52%, rgba(0, 1, 4, 0) 75%)",
            }}
            aria-hidden="true"
          />

          <svg
            viewBox="0 0 120 120"
            className="animate-cakrapala-reticle pointer-events-none absolute inset-0 h-full w-full"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="60" cy="60" r="57" stroke="rgba(232, 198, 130, 0.26)" strokeWidth="0.75" />
            <circle
              cx="60"
              cy="60"
              r="50.5"
              stroke="rgba(255, 255, 255, 0.12)"
              strokeWidth="0.6"
              strokeDasharray="2 4"
            />
            {RETICLE_TICKS.map((deg) => {
              const major = deg % 90 === 0;
              return (
                <line
                  key={deg}
                  x1="60"
                  y1={major ? "1.5" : "3.2"}
                  x2="60"
                  y2={major ? "7.5" : "5.8"}
                  stroke={major ? "rgba(243, 219, 168, 0.78)" : "rgba(232, 198, 130, 0.28)"}
                  strokeWidth={major ? "1.1" : "0.7"}
                  transform={`rotate(${deg} 60 60)`}
                />
              );
            })}
          </svg>

          <div className="relative h-[74px] w-[74px] overflow-hidden rounded-full border border-[#e8c682]/45 bg-[#000104] shadow-[0_0_32px_rgba(232,198,130,0.28),0_12px_36px_rgba(0,0,0,0.85)] sm:h-[86px] sm:w-[86px]">
            <Image
              src="/bumantara-icon.jpg"
              alt="Bumantara Emblem"
              fill
              priority
              sizes="96px"
              className="object-cover"
            />
          </div>
        </div>

        <h1 className="mt-4 bg-gradient-to-b from-[#fffdf7] via-[#f4ddb0] to-[#cfa760] bg-clip-text pl-[0.38em] font-[family-name:var(--font-orbitron)] text-2xl font-semibold tracking-[0.38em] text-transparent drop-shadow-[0_6px_28px_rgba(232,198,130,0.28)] sm:text-3xl">
          BUMANTARA
        </h1>

        <div className="mt-2.5 flex items-center gap-3" aria-hidden="true">
          <span className="h-px w-12 bg-gradient-to-r from-transparent to-[#e8c682]/55 sm:w-16" />
          <span className="h-1.5 w-1.5 rotate-45 bg-[#f3dba8] shadow-[0_0_8px_rgba(243,219,168,0.9)]" />
          <span className="h-px w-12 bg-gradient-to-l from-transparent to-[#e8c682]/55 sm:w-16" />
        </div>

        <p className="mt-2 pl-[0.32em] font-mono text-[9.5px] font-medium tracking-[0.32em] text-slate-300/90 uppercase sm:text-[10.5px]">
          DEEP SPACE OBSERVATORY
        </p>
      </div>

      {/* 3. Bottom Resource Patcher / Interactive Prompt + Safe-Area Corner Metadata */}
      <footer className="relative z-10 w-full px-safe pb-safe">
        <div className="grid w-full grid-cols-12 items-end gap-2 px-4 pb-3 sm:px-6 sm:pb-4">
          {/* Bottom-Left: Minimal Status Indicator */}
          <div className="col-span-3 flex items-center justify-start gap-1.5 font-mono text-[8.5px] tracking-[0.18em] text-slate-400/85 uppercase">
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                phase === "ready"
                  ? "bg-emerald-400/90 shadow-[0_0_8px_rgba(52,211,153,0.85)]"
                  : phase === "error"
                    ? "bg-amber-400"
                    : "animate-pulse bg-[#e8c682]"
              }`}
            />
            <span className="hidden truncate sm:inline">
              {phase === "ready"
                ? "EPHEMERIS READY"
                : phase === "downloading"
                  ? "SYNCING PACKS"
                  : phase === "error"
                    ? "OFFLINE MODE"
                    : "PREPARING DATA"}
            </span>
          </div>

          {/* Bottom-Center: Preparing / Downloading Progress OR Tap Anywhere To Enter */}
          <div className="col-span-6 flex justify-center">
            {phase === "checking" && (
              <div className="w-full max-w-[350px] space-y-1.5">
                <div className="flex items-center justify-between gap-2 font-mono text-[9.5px]">
                  <span className="tracking-[0.18em] text-[#f3dfb8]/95 uppercase">
                    {checkPercent >= 100 ? "CELESTIAL DATA VERIFIED" : "CHECKING CELESTIAL DATA…"}
                  </span>
                  <span className="font-semibold text-white tabular-nums">
                    {checkPercent}%
                  </span>
                </div>
                <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.11]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#cfa760] via-[#f4ddb0] to-white transition-[width] duration-150 ease-out shadow-[0_0_10px_rgba(232,198,130,0.65)]"
                    style={{ width: `${Math.max(8, checkPercent)}%` }}
                  />
                </div>
              </div>
            )}

            {phase === "downloading" && (
              <div className="w-full max-w-[380px] space-y-1.5">
                <div className="flex items-center justify-between gap-2 font-mono text-[9px] sm:text-[9.5px]">
                  <span className="truncate tracking-[0.14em] text-[#f5dfb3] uppercase">
                    DOWNLOADING · {progress.category}
                  </span>
                  <span className="shrink-0 font-semibold text-white tabular-nums">
                    {formatMegabytes(progress.downloadedBytes)} / {formatMegabytes(progress.totalBytes)} · {progress.percent}%
                  </span>
                </div>
                <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.11]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#cfa760] via-[#f4ddb0] to-white transition-[width] duration-150 ease-out shadow-[0_0_12px_rgba(232,198,130,0.7)]"
                    style={{ width: `${Math.max(4, progress.percent)}%` }}
                  />
                </div>
                <div className="text-center font-mono text-[8.5px] tracking-[0.12em] text-slate-400">
                  One-time observatory setup ({progress.completedFiles}/{progress.totalFiles} files) · Saved offline
                </div>
              </div>
            )}

            {phase === "error" && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex flex-col items-center gap-2 rounded-2xl border border-amber-400/25 bg-[#040814]/88 px-4 py-2.5 text-center backdrop-blur-xl"
              >
                <div className="flex items-center gap-1.5 font-mono text-[9.5px] text-amber-200">
                  <WifiOff className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {failedCount > 0
                      ? `${failedCount} celestial files require internet for first setup`
                      : "Network unavailable for initial celestial asset setup"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void runAssetCheckAndSync()}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#f5efe3] px-3.5 font-mono text-[10px] font-semibold text-slate-950 active:scale-95"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Retry</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhase("ready")}
                    className="inline-flex h-8 cursor-pointer items-center rounded-full border border-white/15 bg-white/[0.06] px-3.5 font-mono text-[10px] font-medium text-slate-200 active:scale-95"
                  >
                    Continue Offline
                  </button>
                </div>
              </div>
            )}

            {phase === "ready" && (
              <div className="animate-bumantara-prompt inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-[#e8c682]/32 bg-[#040812]/62 px-4 py-1.5 backdrop-blur-md sm:gap-2.5 sm:px-5 sm:py-2">
                <span className="h-1 w-1 shrink-0 rounded-full bg-[#e8c682]/85" />
                <span className="pl-[0.26em] font-mono text-[9.5px] font-semibold tracking-[0.26em] text-[#f8e7c2] uppercase sm:text-[10px]">
                  TAP ANYWHERE TO ENTER
                </span>
                <span className="h-1 w-1 shrink-0 rounded-full bg-[#e8c682]/85" />
              </div>
            )}
          </div>

          {/* Bottom-Right: Corner Version Stamp */}
          <div className="col-span-3 text-right font-mono text-[8.5px] tracking-[0.16em] text-slate-400/85 tabular-nums uppercase sm:text-[9px]">
            {APP_VERSION_LABEL}
          </div>
        </div>
      </footer>
    </div>
  );
}
