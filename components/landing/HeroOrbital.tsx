"use client";

/**
 * HeroOrbital — Editorial Full-Viewport LEO Cupola Hero.
 *
 * Luxury aerospace minimalism:
 *   - Seamless feathered optical glass veil strictly behind the hero typography
 *     (zero harsh rectangular edges, full Milky Way transparency preserved)
 *   - Single focused primary CTA (AI Co-Pilot lives exclusively in the top navbar)
 *   - Ultra-sheer bottom orbital horizon caption
 */

import { useState, useEffect } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";

const DEFAULT_ISS_ALT_KM = 418;

const CommandCenterGlobe = dynamic(() => import("./CommandCenterGlobe"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#01030a]">
      <span className="font-mono text-[10px] tracking-[0.35em] text-slate-400/60 uppercase">
        Calibrating Orbital Viewport
      </span>
    </div>
  ),
});

interface Telemetry {
  altitude: number;
  velocity: number;
  latitude: number;
  longitude: number;
}

export default function HeroOrbital() {
  const [tm, setTm] = useState<Telemetry | null>(null);
  const [timeUtc, setTimeUtc] = useState<string>("");

  useEffect(() => {
    const tick = () =>
      setTimeUtc(new Date().toUTCString().slice(17, 25) + " UTC");
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let alive = true;
    let pollId: ReturnType<typeof setInterval> | null = null;

    const pull = async () => {
      try {
        const res = await fetch("/api/iss?id=iss");
        if (!res.ok) return;
        const raw = await res.json();
        const d = raw.telemetry || raw;
        if (alive && typeof d?.latitude === "number") {
          setTm({
            altitude: Math.round(d.altitude),
            velocity: Math.round(d.velocity),
            latitude: Number(d.latitude.toFixed(2)),
            longitude: Number(d.longitude.toFixed(2)),
          });
        }
      } catch {
        /* keep last known orbital state */
      }
    };

    const startDelay = setTimeout(() => {
      if (!alive) return;
      void pull();
      pollId = setInterval(pull, 5000);
    }, 1500);

    return () => {
      alive = false;
      clearTimeout(startDelay);
      if (pollId) clearInterval(pollId);
    };
  }, []);

  return (
    <section
      className="relative h-screen w-full overflow-hidden bg-[#01030a]"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 85% 48% at 50% 108%, rgba(56,130,214,0.22) 0%, rgba(16,42,82,0.14) 38%, rgba(1,3,10,1) 75%)",
      }}
    >
      {/* 3D Photorealistic Earth & HD Milky Way — Full Viewport */}
      <div className="absolute inset-0">
        <CommandCenterGlobe variant="fullscreen" />
      </div>

      {/* Ultra-subtle photographic edge vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-10"
        style={{
          background:
            "radial-gradient(ellipse 125% 95% at 50% 48%, transparent 56%, rgba(1,3,10,0.36) 86%, rgba(1,3,10,0.72) 100%)",
        }}
      />

      {/* ── Editorial Centerpiece Typography & Bumantara Mobile Launch Showcase ────── */}
      <div className="pointer-events-none absolute inset-x-0 top-[13.5vh] z-20 flex flex-col items-center px-4 text-center sm:top-[16.5vh] sm:px-6 lg:top-[18vh]">
        <div className="relative flex w-full max-w-4xl flex-col items-center">
          {/* Seamless feathered liquid-glass veil: softens bright Milky Way stars strictly behind text with zero boxy border */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-10 -inset-y-8 -z-10 backdrop-blur-[5px]"
            style={{
              background:
                "radial-gradient(ellipse 58% 62% at 50% 48%, rgba(2,5,14,0.58) 0%, rgba(2,5,14,0.28) 50%, rgba(2,5,14,0) 80%)",
              WebkitMaskImage:
                "radial-gradient(ellipse 60% 64% at 50% 48%, rgba(0,0,0,1) 20%, rgba(0,0,0,0.58) 52%, transparent 80%)",
              maskImage:
                "radial-gradient(ellipse 60% 64% at 50% 48%, rgba(0,0,0,1) 20%, rgba(0,0,0,0.58) 52%, transparent 80%)",
            }}
          />

          {/* Primary Display Headline — Fauna geometric display */}
          <h1 className="font-[family-name:var(--font-orbitron)] text-2xl font-normal tracking-[0.18em] text-white [text-shadow:0_2px_18px_rgba(0,0,0,0.95),0_4px_42px_rgba(1,4,14,0.92)] sm:text-4xl lg:text-[42px] lg:leading-[1.18]">
            THE UNIVERSE IN REAL TIME
          </h1>

          {/* Clean Concise Subtitle */}
          <p className="mt-3 max-w-xl text-xs font-normal leading-relaxed tracking-[0.04em] text-slate-100/90 [text-shadow:0_1px_14px_rgba(0,0,0,0.98),0_2px_28px_rgba(1,4,14,0.95)] sm:text-[14px]">
            Orbital mechanics, live sky astrometry, and planetary defense —
            crafted for web &amp; pocket observatory.
          </p>

          {/* Symmetrical 3-Platform Launch Dock: Google Play · App Store · True 6DoF VR Mode */}
          <div className="pointer-events-auto mt-5 w-full max-w-[340px] sm:mt-7 sm:max-w-[560px] md:max-w-[820px]">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 md:gap-3.5">
              {/* 1. Google Play Pill */}
              <div
                aria-label="Bumantara soon on Google Play"
                className="group relative flex min-h-[66px] items-center gap-3 rounded-2xl border border-white/20 bg-[#050b18]/68 px-3.5 py-2.5 text-left backdrop-blur-xl shadow-[0_12px_36px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.18)] transition-colors hover:border-[#e8c682]/45 hover:bg-[#081226]/78 md:min-h-[72px] md:px-4"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-white/[0.05] text-white/90">
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    className="h-4.5 w-4.5 fill-current"
                  >
                    <path d="M3.609 1.814L13.792 12 3.61 22.186a1.75 1.75 0 0 1-.61-1.33V3.144c0-.518.227-.993.609-1.33zm10.89 10.893l2.302 2.302-10.937 6.333 8.635-8.635zm3.199-3.198l2.807 1.626a1 1 0 0 1 0 1.73l-2.808 1.626L15.206 12l2.492-2.491zM5.864 2.658L16.8 8.99l-2.302 2.302-8.634-8.634z" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1 leading-tight">
                  <span className="block font-mono text-[8px] font-semibold tracking-[0.18em] text-[#e8c682] uppercase">
                    Soon On
                  </span>
                  <span className="mt-0.5 block whitespace-nowrap font-[family-name:var(--font-orbitron)] text-[11px] tracking-[0.08em] text-white uppercase lg:text-[11.5px]">
                    Google Play
                  </span>
                  <span className="mt-1 block font-mono text-[8.5px] leading-snug tracking-[0.01em] text-slate-300/75">
                    Android · Offline Sky &amp; 3D
                  </span>
                </div>
              </div>

              {/* 2. App Store Pill */}
              <div
                aria-label="Bumantara soon on App Store"
                className="group relative flex min-h-[66px] items-center gap-3 rounded-2xl border border-white/20 bg-[#050b18]/68 px-3.5 py-2.5 text-left backdrop-blur-xl shadow-[0_12px_36px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.18)] transition-colors hover:border-[#e8c682]/45 hover:bg-[#081226]/78 md:min-h-[72px] md:px-4"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-white/[0.05] text-white/90">
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    className="h-4.5 w-4.5 fill-current"
                  >
                    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.32c.68-.82 1.14-1.97 1.01-3.12-.98.04-2.16.65-2.86 1.47-.62.72-1.17 1.89-1.02 3.01 1.09.08 2.2-.55 2.87-1.36" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1 leading-tight">
                  <span className="block font-mono text-[8px] font-semibold tracking-[0.18em] text-[#e8c682] uppercase">
                    Soon On
                  </span>
                  <span className="mt-0.5 block whitespace-nowrap font-[family-name:var(--font-orbitron)] text-[11px] tracking-[0.08em] text-white uppercase lg:text-[11.5px]">
                    App Store
                  </span>
                  <span className="mt-1 block font-mono text-[8.5px] leading-snug tracking-[0.01em] text-slate-300/75">
                    iPhone &amp; iPad Observatory
                  </span>
                </div>
              </div>

              {/* 3. Native 6DoF WebXR VR Mode Pill (Headsets inside button) */}
              <Link
                href="/vr"
                aria-label="Launch True 6DoF WebXR VR Mode for Meta Quest, Vision Pro, PICO 4, and SteamVR PCVR"
                className="group relative flex min-h-[66px] items-center gap-3 rounded-2xl border border-sky-300/35 bg-[#050b18]/72 px-3.5 py-2.5 text-left backdrop-blur-xl shadow-[0_12px_36px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(125,211,252,0.22)] transition-all hover:-translate-y-0.5 hover:border-sky-300/75 hover:bg-[#08162e]/88 sm:col-span-2 sm:mx-auto sm:w-full sm:max-w-[274px] md:col-span-1 md:max-w-none md:min-h-[72px] md:px-4"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-300/25 bg-sky-400/10 text-sky-300 transition-colors group-hover:border-sky-300/50 group-hover:bg-sky-400/18">
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4.5 w-4.5"
                  >
                    <rect x="2.5" y="6.5" width="19" height="11" rx="3.2" />
                    <path d="M9.5 17.5l1.6-2.4a1.1 1.1 0 0 1 1.8 0l1.6 2.4" />
                    <circle cx="8" cy="11.8" r="1.4" />
                    <circle cx="16" cy="11.8" r="1.4" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1 leading-tight">
                  <span className="flex items-center gap-1.5 whitespace-nowrap font-mono text-[8px] font-semibold tracking-[0.16em] text-sky-300 uppercase">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
                    Live · 6DoF WebXR
                  </span>
                  <span className="mt-0.5 block whitespace-nowrap font-[family-name:var(--font-orbitron)] text-[11px] tracking-[0.08em] text-white uppercase lg:text-[11.5px]">
                    VR Mode
                  </span>
                  <span className="mt-1 block font-mono text-[8.5px] leading-snug tracking-[0.01em] text-sky-100/80">
                    Quest · Vision Pro · PICO · PCVR
                  </span>
                </div>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* ── Whisper-Quiet Sheer Horizon Caption ─────────────────────── */}
      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center px-6 sm:bottom-7">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-full border border-white/[0.08] bg-[#020510]/24 px-5 py-1.5 font-mono text-[10px] tracking-[0.2em] text-white/75 uppercase backdrop-blur-sm [text-shadow:0_1px_8px_rgba(0,0,0,0.95)]">
          <span className="inline-flex items-center gap-2 text-white/85">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/90 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
            LEO Horizon
          </span>
          <span className="text-white/20">·</span>
          <span>
            Alt{" "}
            <strong className="font-medium text-white/95">
              {tm?.altitude ?? DEFAULT_ISS_ALT_KM} km
            </strong>
          </span>
          <span className="text-white/20">·</span>
          <span>
            Vel{" "}
            <strong className="font-medium text-white/95">
              {(tm?.velocity ?? 27580).toLocaleString()} km/h
            </strong>
          </span>
          {tm && (
            <>
              <span className="hidden text-white/20 md:inline">·</span>
              <span className="hidden md:inline">
                {tm.latitude >= 0
                  ? `${tm.latitude}° N`
                  : `${Math.abs(tm.latitude)}° S`}
                ,{" "}
                {tm.longitude >= 0
                  ? `${tm.longitude}° E`
                  : `${Math.abs(tm.longitude)}° W`}
              </span>
            </>
          )}
          <span className="hidden text-white/20 sm:inline">·</span>
          <span className="hidden text-white/80 sm:inline">
            {timeUtc || "00:00:00 UTC"}
          </span>
        </div>
      </div>
    </section>
  );
}
