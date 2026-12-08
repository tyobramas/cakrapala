"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Bookmark, ChevronRight, Download, Smartphone, X } from "lucide-react";
import { useWebXrAvailability } from "@/lib/vr/webxr";
import { isCapacitorNative } from "@/lib/mobile/runtime";
import { ConstellationLinesIcon } from "@/components/sky/SkyPremiumIcons";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export default function VrHubClient() {
  const { availability, isSupported, headsetLabel } = useWebXrAvailability();
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalledPwa, setIsInstalledPwa] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || isCapacitorNative()) return;

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) {
      queueMicrotask(() => setIsInstalledPwa(true));
    }

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalledPwa(true);
      setInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) {
      setShowInstallGuide(true);
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setIsInstalledPwa(true);
      setInstallPrompt(null);
    }
  };

  const handleCopyVrUrl = async () => {
    if (typeof window === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setUrlCopied(true);
      window.setTimeout(() => setUrlCopied(false), 2200);
    } catch {
      // Clipboard may be restricted on some headset browsers
    }
  };

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-[#02050d] text-slate-100">
      {/* Subtle deep-space backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(24,48,96,0.34),transparent_62%),radial-gradient(ellipse_at_bottom_right,rgba(232,198,130,0.08),transparent_55%)]"
      />

      <div className="relative z-10 mx-auto flex min-h-[100dvh] max-w-[1080px] flex-col justify-between px-5 py-6 sm:px-8 sm:py-8">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <Link
              href="/"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/14 bg-white/[0.04] text-slate-200 transition-colors hover:border-[#e8c682]/45 hover:text-white"
              aria-label="Back to Observatory Home"
            >
              <ArrowLeft className="h-4.5 w-4.5" />
            </Link>
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 overflow-hidden rounded-full ring-1 ring-[#e8c682]/45">
                <Image
                  src="/bumantara-icon.jpg"
                  alt="Bumantara"
                  width={36}
                  height={36}
                  className="h-full w-full object-cover"
                />
              </div>
              <div>
                <h1 className="font-[family-name:var(--font-orbitron)] text-sm font-normal tracking-[0.26em] text-white uppercase sm:text-base">
                  BUMANTARA VR
                </h1>
                <p className="font-mono text-[10px] tracking-[0.18em] text-[#e8c682]/85 uppercase">
                  True 6DoF WebXR Spatial Observatory · Standalone &amp; PCVR
                </p>
              </div>
            </div>
          </div>

          {/* Right cluster: Always-accessible Install / Quest Guide Trigger + Truthful WebXR Pill */}
          <div className="flex flex-wrap items-center gap-2.5">
            {!isInstalledPwa && (
              <button
                type="button"
                onClick={() => void handleInstallPwa()}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#e8c682]/60 bg-[#e8c682]/18 px-4 py-1.5 font-mono text-[11px] font-semibold tracking-[0.12em] text-[#f6e4bc] uppercase shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors hover:bg-[#e8c682]/28 active:scale-95"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{installPrompt ? "Install App" : "Install on Quest"}</span>
              </button>
            )}
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 font-mono text-[11px] ${
                isSupported
                  ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                  : availability === "checking"
                    ? "border-white/15 bg-white/[0.05] text-slate-300"
                    : "border-[#e8c682]/35 bg-[#e8c682]/10 text-[#f6e4bc]"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isSupported
                    ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                    : availability === "checking"
                      ? "bg-slate-400"
                      : "bg-[#e8c682]"
                }`}
              />
              <span>
                {availability === "checking"
                  ? "Checking WebXR headset…"
                  : isSupported
                    ? `WebXR Ready${headsetLabel ? ` · ${headsetLabel}` : ""}`
                    : "Open in Meta Quest Browser for VR"}
              </span>
            </div>
          </div>
        </header>

        {/* Main VR Experience Portal — Sky Map 360° VR */}
        <main className="my-8 space-y-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="font-[family-name:var(--font-orbitron)] text-2xl font-normal tracking-[0.14em] text-white uppercase sm:text-3xl">
              360° Spatial Planetarium
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">
              {isSupported
                ? "Launch Sky Map 360° below, then tap Enter VR at the bottom of the screen for full stereoscopic 3D with 6DoF head tracking, hand tracking, 2-hand pinch zoom, and laser inspection."
                : "Requires a true 6DoF WebXR headset (Meta Quest 3/3S/2/Pro, Apple Vision Pro, PICO 4/Ultra, Android XR, or SteamVR PCVR — not passive Google Cardboard phone holders). Open this HTTPS page inside your headset browser and Enter VR will appear automatically."}
            </p>
          </div>

          <div className="grid grid-cols-1">
            {/* Flagship Portal: Sky Map 360° VR */}
            <Link
              href="/sky"
              className="group relative flex min-h-[300px] flex-col justify-between overflow-hidden rounded-[24px] border border-white/[0.15] bg-[#040915] p-7 shadow-[0_24px_60px_rgba(0,0,0,0.72)] transition-all hover:-translate-y-0.5 hover:border-[#e8c682]/60"
            >
              <Image
                src="/mobile/portal-skymap.jpg"
                alt="Sky Map 360 VR Planetarium"
                fill
                priority
                sizes="100vw"
                className="object-cover object-center opacity-70 transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#02050d] via-[#02050d]/60 to-[#02050d]/20"
              />
              <div className="relative z-10 flex items-center justify-between">
                <span className="inline-flex items-center gap-2 rounded-full border border-[#e8c682]/35 bg-black/50 px-3.5 py-1 font-mono text-[10px] tracking-[0.16em] text-[#f6e4bc] uppercase backdrop-blur-md">
                  <ConstellationLinesIcon className="h-3.5 w-3.5" />
                  360° Planetarium VR
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3 py-1 font-mono text-[10px] tracking-[0.14em] text-slate-200 uppercase backdrop-blur-md group-hover:border-[#e8c682]/55 group-hover:text-[#f6e4bc]">
                  <span>Launch Sky VR</span>
                  <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </span>
              </div>

              <div className="relative z-10 mt-20 max-w-2xl space-y-2.5">
                <h3 className="font-[family-name:var(--font-orbitron)] text-2xl tracking-[0.14em] text-white uppercase">
                  Sky Map 360° VR
                </h3>
                <p className="text-xs leading-relaxed text-slate-200 sm:text-sm">
                  Stand under a real-time stereoscopic sky dome with 8K Milky Way, 88 IAU constellations, planets, deep-sky nebulae, full-sky conformal zoom, and a minimizable 3D spatial deck.
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[10px] text-[#f6e4bc]/95">
                  <span className="rounded-lg border border-[#e8c682]/25 bg-[#e8c682]/10 px-2.5 py-0.5">
                    2-Hand Pinch Full-Sky Zoom
                  </span>
                  <span className="rounded-lg border border-[#e8c682]/25 bg-[#e8c682]/10 px-2.5 py-0.5">
                    1-Hand Drag 360° Spin
                  </span>
                  <span className="rounded-lg border border-[#e8c682]/25 bg-[#e8c682]/10 px-2.5 py-0.5">
                    Tap Celestial Info Window
                  </span>
                  <span className="rounded-lg border border-[#e8c682]/25 bg-[#e8c682]/10 px-2.5 py-0.5">
                    Minimizable Control Pill
                  </span>
                </div>
              </div>
            </Link>
          </div>

          {/* Supported True 6DoF WebXR Headsets (Excludes Passive Google Cardboard) */}
          <section
            aria-label="Supported True 6DoF VR Headsets"
            className="rounded-2xl border border-white/[0.1] bg-white/[0.025] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5">
              <div>
                <h3 className="font-[family-name:var(--font-orbitron)] text-xs tracking-[0.18em] text-white uppercase">
                  Supported True 6DoF VR Headsets
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Built on native <code className="text-sky-200">WebXR 1.0 immersive-vr</code> with stereoscopic depth, 6DoF tracking &amp; hand/controller input — not passive phone-holder Google Cardboard.
                </p>
              </div>
              <span className="rounded-full border border-sky-300/30 bg-sky-400/10 px-3 py-1 font-mono text-[10px] tracking-[0.14em] text-sky-200 uppercase">
                Native WebXR 6DoF
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-[#e8c682]/25 bg-[#e8c682]/[0.05] p-3.5">
                <span className="block font-mono text-[9.5px] tracking-[0.16em] text-[#e8c682] uppercase">
                  Primary Target
                </span>
                <strong className="mt-1 block text-xs font-semibold text-white">
                  Meta Quest 3 · 3S · 2 · Pro
                </strong>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                  Meta Quest Browser · Hand tracking, 2-hand pinch zoom &amp; Touch Plus controllers.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.09] bg-white/[0.025] p-3.5">
                <span className="block font-mono text-[9.5px] tracking-[0.16em] text-sky-300 uppercase">
                  Spatial Computing
                </span>
                <strong className="mt-1 block text-xs font-semibold text-white">
                  Apple Vision Pro
                </strong>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                  visionOS Safari WebXR · High-resolution micro-OLED stereoscopic sky dome.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.09] bg-white/[0.025] p-3.5">
                <span className="block font-mono text-[9.5px] tracking-[0.16em] text-sky-300 uppercase">
                  Standalone 6DoF
                </span>
                <strong className="mt-1 block text-xs font-semibold text-white">
                  PICO 4 / Ultra · Android XR
                </strong>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                  PICO Browser &amp; Samsung Galaxy XR / Chrome WebXR with 6DoF controller rays.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.09] bg-white/[0.025] p-3.5">
                <span className="block font-mono text-[9.5px] tracking-[0.16em] text-sky-300 uppercase">
                  Desktop PCVR
                </span>
                <strong className="mt-1 block text-xs font-semibold text-white">
                  Valve Index · HTC Vive · Quest Link
                </strong>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                  Chrome / Edge WebXR via SteamVR OpenXR runtime (90–120 Hz desktop GPU).
                </p>
              </div>
            </div>
          </section>
        </main>

        {/* Quest Controls Reference Footer */}
        <footer className="rounded-2xl border border-white/[0.1] bg-white/[0.03] px-5 py-4">
          <div className="grid grid-cols-2 gap-3 font-mono text-[11px] sm:grid-cols-4">
            <div>
              <span className="block text-[9.5px] tracking-[0.16em] text-[#e8c682] uppercase">
                1-Hand Pinch / Trigger
              </span>
              <span className="text-slate-300">Tap Star/Planet Info · Drag Sky 360°</span>
            </div>
            <div>
              <span className="block text-[9.5px] tracking-[0.16em] text-[#e8c682] uppercase">
                2-Hand Pinch / − +
              </span>
              <span className="text-slate-300">Pull Sky Closer (Conformal Zoom)</span>
            </div>
            <div>
              <span className="block text-[9.5px] tracking-[0.16em] text-[#e8c682] uppercase">
                Thumbstick
              </span>
              <span className="text-slate-300">Up/Down: Zoom · Left/Right: Spin Sky</span>
            </div>
            <div>
              <span className="block text-[9.5px] tracking-[0.16em] text-[#e8c682] uppercase">
                Minimize / Grip
              </span>
              <span className="text-slate-300">Collapse Deck to Floating Pill</span>
            </div>
          </div>
        </footer>
      </div>

      {/* Honest Meta Quest / Browser Install Guide Modal (when browser disables beforeinstallprompt) */}
      {showInstallGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install Bumantara VR on Meta Quest"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          onClick={() => setShowInstallGuide(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#e8c682]/40 bg-[#050b16] p-6 text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] tracking-[0.2em] text-[#e8c682] uppercase">
                  Meta Quest Browser Notice
                </p>
                <h3 className="mt-1 font-[family-name:var(--font-orbitron)] text-lg tracking-[0.12em] text-white uppercase">
                  Install Bumantara VR
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-white/[0.05] text-slate-300 hover:border-[#e8c682]/50 hover:text-white"
                aria-label="Close install guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-300">
              Meta Quest Browser does not expose the browser&apos;s automatic web install prompt (
              <code className="text-[#f6e4bc]">beforeinstallprompt</code>). You can launch Bumantara VR
              in one tap using either option below:
            </p>

            <div className="mt-4 space-y-3">
              <div className="rounded-xl border border-[#e8c682]/25 bg-[#e8c682]/[0.06] p-3.5">
                <div className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.1em] text-[#f6e4bc] uppercase">
                  <Bookmark className="h-3.5 w-3.5" />
                  <span>Option 1 · Instant Pin in Quest Browser</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Tap the <strong>★ Star (Bookmark)</strong> icon on the right side of the Meta Quest
                  Browser address bar to save <strong>Bumantara VR</strong> to your Quest Browser Home
                  shortcuts.
                </p>
              </div>

              <div className="rounded-xl border border-white/12 bg-white/[0.03] p-3.5">
                <div className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.1em] text-sky-200 uppercase">
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>Option 2 · Standalone App Library Icon (Quest APK)</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  To appear as an app icon directly inside Meta Quest&apos;s <strong>App Library</strong>{" "}
                  (without opening the browser first), install the Bumantara Quest TWA/PWA{" "}
                  <code className="text-sky-200">.apk</code> via Meta Quest Developer Hub or SideQuest.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => void handleCopyVrUrl()}
                className="cursor-pointer rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 font-mono text-[11px] tracking-[0.08em] text-slate-200 uppercase hover:border-[#e8c682]/45"
              >
                {urlCopied ? "URL Copied ✓" : "Copy /vr URL"}
              </button>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="cursor-pointer rounded-xl border border-[#e8c682]/55 bg-[#e8c682]/20 px-4 py-2 font-mono text-[11px] font-semibold tracking-[0.1em] text-[#f6e4bc] uppercase hover:bg-[#e8c682]/30"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
