"use client";

/**
 * MobileSettingsModal — Luxury Tabbed Settings, Creator Credits, Scientific Data Sources & About Sheet.
 *
 * Tabs:
 *  1. Audio & Controls — Space BGM Music ON/OFF + Volume, UI Click SFX ON/OFF + Volume + Test Chime,
 *                        Haptics, Title Screen toggle, Keep Screen Awake, Celestial Data Storage Manager
 *  2. Creator & Credits — Proud solo-developer attribution for Bramastyo Kusumo (Indonesia),
 *                         open-source CC0 soundscape credits, and core open-source library thanks
 *  3. Data Sources — Authentic scientific dataset credits (NASA/JPL, ESO, IAU & Yale BSC5,
 *                    CelesTrak/NORAD, Stellarium Project, NOAA WMM & Astronomy Engine)
 *  4. About — Solo craft mission statement, privacy & offline-first pledge, build details
 */

import { useEffect, useState } from "react";
import Image from "next/image";
import { Crown, KeyRound, RotateCcw } from "lucide-react";
import { useProEntitlement } from "@/components/subscription/ProEntitlementProvider";
import { TESTER_REDEEM_ENABLED } from "@/lib/subscription/proEntitlement";
import {
  AvionicsSlidersIcon,
  ChronoPlayIcon,
  CommanderCrestIcon,
  DownlinkBeamIcon,
  EpochResetIcon,
  GyroImpulseIcon,
  MissionPatchIcon,
  ObservatoryBeaconIcon,
  OrbitalStorageCoreIcon,
  PrivacyShieldIcon,
  PulsarHarmonicIcon,
  PurgeCoreIcon,
  ReticleCloseIcon,
  SolarCoronaIcon,
  StarburstIntroIcon,
  StarCatalogVaultIcon,
  TelemetryAudioMuteIcon,
  TelemetryAudioOnIcon,
} from "@/components/mobile/BumantaraSpaceIcons";
import {
  getBumantaraSettings,
  playSfx,
  subscribeBumantaraSettings,
  updateBumantaraSettings,
  type BumantaraSettings,
} from "@/lib/mobile/soundEngine";
import {
  BUMANTARA_VERSION_FULL,
  BUMANTARA_VERSION_LABEL,
} from "@/lib/mobile/appVersion";
import { triggerLightHaptic } from "@/lib/mobile/nativeBridge";
import {
  checkCelestialAssets,
  clearCelestialAssets,
  downloadCelestialAssets,
  formatMegabytes,
  type AssetCheckResult,
  type AssetDownloadProgress,
} from "@/lib/mobile/assetPatcher";

type SettingsTab = "audio" | "credits" | "sources" | "about";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onReplayTitleScreen?: () => void;
  onAssetsChanged?: () => void;
}

const DATA_SOURCES = [
  {
    name: "NASA / JPL (SBDB · Horizons · CNEOS)",
    role: "Planetary Imagery, Comets & Fireballs",
    desc: "High-resolution planetary and lunar maps (LRO, Cassini, Viking, New Horizons), live osculating comet ephemerides via JPL SBDB & Horizons, and observed atmospheric bolide telemetry via the NASA/JPL CNEOS Fireball Data API.",
    accent: "text-sky-300",
  },
  {
    name: "IAU Meteor Data Center & IMO",
    role: "Meteor Shower Catalog & Activity Model",
    desc: "Official 37 established visual meteor showers, J2000 solar longitude peaks, radiant drift tables, and ZHR parameters from the IMO Working List (IMO INFO 3-25) and IAU MDC Shower Database (Rudawska et al. 2021; Jopek & Kaňuchová 2017).",
    accent: "text-amber-200",
  },
  {
    name: "ESO (European Southern Observatory)",
    role: "HD Milky Way Galactic Panorama",
    desc: "All-sky optical survey panorama of the Milky Way galactic plane and dust lanes rendered across the Sky Map celestial dome (CC BY 4.0).",
    accent: "text-[#f3dfb8]",
  },
  {
    name: "IAU & Yale Bright Star Catalog (BSC5)",
    role: "Star Astrometry & 88 Constellations",
    desc: "Official International Astronomical Union constellation boundaries, Bayer/Flamsteed designations, J2000 equatorial coordinates, spectral classes, and apparent magnitudes.",
    accent: "text-amber-300",
  },
  {
    name: "CelesTrak & NORAD",
    role: "Orbital Satellite Telemetry (OMM / SGP4)",
    desc: "Real-time Orbital Mean-Elements Message (OMM/TLE) datasets powering live SGP4 propagation of the ISS, Tiangong, Hubble, and 1,000+ active satellites.",
    accent: "text-emerald-300",
  },
  {
    name: "Stellarium Project",
    role: "Constellation Artwork & Horizon",
    desc: "Classical mythological constellation sky-culture artwork and natural horizon landscape silhouette adapted from the open-source Stellarium astronomy community.",
    accent: "text-purple-300",
  },
  {
    name: "Astronomy Engine & NOAA WMM",
    role: "Offline VSOP87/ELP2000 & True North",
    desc: "High-precision offline planetary & lunar ephemeris engine combined with World Magnetic Model geomagnetic declination for True-North gyroscope alignment.",
    accent: "text-cyan-300",
  },
] as const;

const OPEN_SOURCE_STACK = [
  "Three.js & WebGL",
  "CesiumJS",
  "Capacitor Native Bridge",
  "astronomy-engine (Don Cross)",
  "satellite.js (SGP4)",
  "Next.js & React",
  "Tailwind CSS",
  "Fauna (1001Fonts FFC) & Jura (SIL OFL)",
];

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors active:scale-95 ${
        checked
          ? "border-[#e8c682]/55 bg-[#e8c682]/30"
          : "border-white/15 bg-white/[0.07]"
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full transition-transform duration-200 ${
          checked
            ? "translate-x-6 bg-[#f8e4bc] shadow-[0_0_10px_rgba(232,198,130,0.75)]"
            : "translate-x-1 bg-slate-400"
        }`}
      />
    </button>
  );
}

export default function MobileSettingsModal({
  isOpen,
  onClose,
  onReplayTitleScreen,
  onAssetsChanged,
}: Props) {
  const {
    isEnforced,
    isPro,
    isMobileGated,
    entitlementSource,
    activePlan,
    openPaywall,
    requirePro,
    restorePurchases,
    redeemTesterCode,
    deactivateTesterMode,
  } = useProEntitlement();
  const [activeTab, setActiveTab] = useState<SettingsTab>("audio");
  const [settings, setSettings] = useState<BumantaraSettings>(() => getBumantaraSettings());
  const [assetStatus, setAssetStatus] = useState<AssetCheckResult | null>(null);
  const [isClearingAssets, setIsClearingAssets] = useState(false);
  const [isResettingApp, setIsResettingApp] = useState(false);
  const [confirmResetApp, setConfirmResetApp] = useState(false);
  const [isDownloadingAssets, setIsDownloadingAssets] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<AssetDownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [restoreMsg, setRestoreMsg] = useState<string | null>(null);
  const [versionTapCount, setVersionTapCount] = useState(0);
  const [testerPanelOpen, setTesterPanelOpen] = useState(false);
  const [testerCodeInput, setTesterCodeInput] = useState("");
  const [testerFeedback, setTesterFeedback] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  const handleInlineDownload = async () => {
    if (isDownloadingAssets) return;
    if (isMobileGated) {
      requirePro("hd_offline_pack");
      return;
    }
    setConfirmResetApp(false);
    setIsDownloadingAssets(true);
    setDownloadError(null);
    try {
      const res = await downloadCelestialAssets((p) => setDownloadProgress(p));
      const refreshed = await checkCelestialAssets();
      setAssetStatus(refreshed);
      onAssetsChanged?.();
      if (refreshed.isComplete && res.failedCount === 0) {
        window.dispatchEvent(new Event("bumantara:assets-ready"));
      } else if (!res.isComplete && res.failedCount > 0) {
        setDownloadError(`${res.failedCount} files failed — check internet and tap Download again.`);
      }
    } catch {
      setDownloadError("Unable to download packs — please check internet connection.");
    } finally {
      setIsDownloadingAssets(false);
      setDownloadProgress(null);
    }
  };

  const handleResetApp = async () => {
    if (isResettingApp || isDownloadingAssets) return;
    setIsResettingApp(true);
    setDownloadError(null);
    try {
      await clearCelestialAssets();
      try {
        const lsKeys: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (
            k &&
            k !== "bumantara_tester_pro_v1" &&
            (k.startsWith("bumantara") || k.startsWith("cakrapala"))
          ) {
            lsKeys.push(k);
          }
        }
        lsKeys.forEach((k) => window.localStorage.removeItem(k));
        window.sessionStorage.clear();
      } catch {
        // Ignore storage errors
      }
      window.location.replace("/");
    } catch {
      setIsResettingApp(false);
      setConfirmResetApp(false);
      setDownloadError("Unable to reset app storage — please try again.");
    }
  };

  useEffect(() => {
    return subscribeBumantaraSettings(setSettings);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    void checkCelestialAssets().then((res) => {
      if (active) {
        setConfirmResetApp(false);
        setRestoreMsg(null);
        setTesterFeedback(null);
        setAssetStatus(res);
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const sfxVolPct = Math.round(settings.soundVolume * 100);
  const bgmVolPct = Math.round(settings.bgmVolume * 100);

  const TABS: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: "audio", label: "Audio & System", icon: <AvionicsSlidersIcon className="h-4 w-4" /> },
    { id: "credits", label: "Credits", icon: <MissionPatchIcon className="h-4 w-4" /> },
    { id: "sources", label: "Data Sources", icon: <StarCatalogVaultIcon className="h-4 w-4" /> },
    { id: "about", label: "About", icon: <ObservatoryBeaconIcon className="h-4 w-4" /> },
  ];

  return (
    <div
      onClick={onClose}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-3 backdrop-blur-md px-safe pt-safe pb-safe"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex h-[min(92dvh,470px)] w-full max-w-4xl overflow-hidden rounded-3xl border border-[#e8c682]/26 bg-[#040916]/96 shadow-[0_32px_90px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-2xl"
      >
        {/* LEFT NAVIGATION RAIL (Inspired by Observatory Console, Bumantara Luxury Style) */}
        <aside className="flex w-[185px] shrink-0 flex-col justify-between border-r border-white/[0.08] bg-[#02050e]/85 p-3 sm:w-[210px] sm:p-4">
          <div>
            {/* Brand Lockup */}
            <div className="flex items-center gap-2.5 px-1 pb-3.5 border-b border-white/[0.07]">
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-[#e8c682]/45 bg-[#000104] shadow-[0_0_16px_rgba(232,198,130,0.22)]">
                <Image
                  src="/bumantara-icon.jpg"
                  alt="Bumantara"
                  width={36}
                  height={36}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <span className="block truncate font-[family-name:var(--font-orbitron)] text-[11px] font-semibold tracking-[0.2em] text-white">
                  BUMANTARA
                </span>
                <span className="block font-mono text-[9px] text-[#e8c682]/80">
                  {BUMANTARA_VERSION_LABEL}
                </span>
              </div>
            </div>

            {/* Navigation Tabs */}
            <nav className="mt-3 space-y-1.5" aria-label="Settings Navigation">
              {TABS.map((tab) => {
                const isAct = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 text-left text-xs font-medium transition-all active:scale-[0.98] ${
                      isAct
                        ? "border-[#e8c682]/45 bg-[#e8c682]/16 text-[#fdf6e7] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                        : "border-transparent bg-transparent text-slate-300 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    <span className={isAct ? "text-[#e8c682]" : "text-slate-400"}>
                      {tab.icon}
                    </span>
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.05] font-mono text-[11px] font-semibold text-slate-200 hover:bg-white/10 active:scale-95"
          >
            <ReticleCloseIcon className="h-4 w-4" />
            <span>CLOSE</span>
          </button>
        </aside>

        {/* RIGHT SCROLLABLE CONTENT PANE */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
            {/* ── TAB 1: AUDIO, MUSIC BGM & SYSTEM CONTROLS ── */}
            {activeTab === "audio" && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-[family-name:var(--font-orbitron)] text-sm font-semibold tracking-[0.14em] text-white uppercase">
                      Audio &amp; System
                    </h2>
                    <p className="font-mono text-[10px] text-slate-400">
                      Background Music · Sound Effects · Observatory Controls
                    </p>
                  </div>
                  <button
                    type="button"
                    data-sfx="none"
                    onClick={() => {
                      playSfx("enter", true);
                      void triggerLightHaptic();
                    }}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[#e8c682]/35 bg-[#e8c682]/14 px-3 font-mono text-[10px] font-semibold text-[#fdf6e7] active:scale-95"
                  >
                    <ChronoPlayIcon className="h-3.5 w-3.5" />
                    <span>Test Chime</span>
                  </button>
                </div>

                {/* 0. Bumantara Subscription Status Card */}
                {isEnforced && (
                  <div className="space-y-2 rounded-2xl border border-[#e8c682]/30 bg-gradient-to-r from-[#e8c682]/[0.11] via-[#080f22] to-[#050915] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#e8c682]/40 bg-[#e8c682]/15 text-[#f7e3b7]">
                          <Crown className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-white">
                              Bumantara Plan
                            </span>
                            {isPro ? (
                              <>
                                <span className="inline-flex items-center gap-1 rounded-full border border-[#e8c682]/45 bg-[#e8c682]/18 px-2 py-0.5 font-[family-name:var(--font-orbitron)] text-[8.5px] font-semibold tracking-[0.14em] text-[#f5dfb3] uppercase">
                                  <Crown className="h-2.5 w-2.5 text-[#e8c682]" />
                                  <span>PRO</span>
                                </span>
                                <span className="font-mono text-[9.5px] text-slate-400">
                                  {entitlementSource === "tester_redeem"
                                    ? "Tester"
                                    : activePlan === "monthly"
                                      ? "Monthly"
                                      : "3-Month"}
                                </span>
                              </>
                            ) : (
                              <span className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 font-mono text-[9px] font-medium text-slate-300">
                                Free Version
                              </span>
                            )}
                          </div>
                          <span className="block font-mono text-[10px] text-slate-400">
                            {isPro
                              ? "Time Machine, Global Teleport, 1,000+ Satellites, Night Red & FOV Reticle unlocked."
                              : "±4h time window, local GPS & 6 flagship satellites."}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {!isPro && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              openPaywall();
                            }}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[#f2d89d]/65 bg-gradient-to-r from-[#d4ab61] via-[#ecd095] to-[#d4ab61] px-3.5 text-[10.5px] font-semibold tracking-[0.03em] text-[#0b0e17] shadow-[0_4px_14px_rgba(232,198,130,0.25)] transition-all hover:brightness-105 active:scale-95"
                          >
                            <Crown className="h-3 w-3" />
                            <span>Upgrade to Pro</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await restorePurchases();
                            setRestoreMsg(res.message);
                          }}
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 font-mono text-[10px] text-slate-200 hover:bg-white/12 active:scale-95"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restore</span>
                        </button>
                      </div>
                    </div>
                    {restoreMsg && (
                      <p className="font-mono text-[10px] text-amber-200">{restoreMsg}</p>
                    )}
                  </div>
                )}

                {/* 1. Background Music (BGM) Card */}
                <div className="rounded-2xl border border-[#e8c682]/18 bg-white/[0.03] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <PulsarHarmonicIcon
                        className={`h-4.5 w-4.5 shrink-0 ${
                          settings.bgmEnabled ? "text-[#e8c682]" : "text-slate-500"
                        }`}
                      />
                      <div>
                        <span className="block text-xs font-semibold text-white">
                          Space Background Music (BGM)
                        </span>
                        <span className="block text-[10.5px] text-slate-400">
                          Nocturne of Bumantara · Open-Source CC0 Ambient Score
                        </span>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.bgmEnabled}
                      label="Toggle Background Music"
                      onChange={(next) => updateBumantaraSettings({ bgmEnabled: next })}
                    />
                  </div>

                  {settings.bgmEnabled && (
                    <div className="flex items-center gap-3 rounded-xl bg-black/30 px-3 py-2">
                      <span className="font-mono text-[9.5px] text-slate-400">MUSIC VOL</span>
                      <input
                        type="range"
                        min={5}
                        max={100}
                        step={5}
                        value={bgmVolPct}
                        onChange={(e) =>
                          updateBumantaraSettings({ bgmVolume: Number(e.target.value) / 100 })
                        }
                        className="h-1.5 flex-1 cursor-pointer accent-[#e8c682]"
                      />
                      <span className="w-8 text-right font-mono text-[10px] font-semibold text-[#f3dfb8] tabular-nums">
                        {bgmVolPct}%
                      </span>
                    </div>
                  )}
                </div>

                {/* 2. UI Click & Lock SFX Card */}
                <div className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      {settings.soundEnabled ? (
                        <TelemetryAudioOnIcon className="h-4.5 w-4.5 shrink-0 text-sky-300" />
                      ) : (
                        <TelemetryAudioMuteIcon className="h-4.5 w-4.5 shrink-0 text-slate-500" />
                      )}
                      <div>
                        <span className="block text-xs font-semibold text-white">
                          UI Click &amp; Gyro Lock Sounds
                        </span>
                        <span className="block text-[10.5px] text-slate-400">
                          Smooth sapphire-glass tap &amp; target acquisition ping
                        </span>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={settings.soundEnabled}
                      label="Toggle UI Sound Effects"
                      onChange={(next) => {
                        updateBumantaraSettings({ soundEnabled: next });
                        if (next) playSfx("tap", true);
                      }}
                    />
                  </div>

                  {settings.soundEnabled && (
                    <div className="flex items-center gap-3 rounded-xl bg-black/30 px-3 py-2">
                      <span className="font-mono text-[9.5px] text-slate-400">SFX VOL</span>
                      <input
                        type="range"
                        min={5}
                        max={100}
                        step={5}
                        value={sfxVolPct}
                        onChange={(e) =>
                          updateBumantaraSettings({ soundVolume: Number(e.target.value) / 100 })
                        }
                        onPointerUp={() => playSfx("tap")}
                        className="h-1.5 flex-1 cursor-pointer accent-sky-300"
                      />
                      <span className="w-8 text-right font-mono text-[10px] font-semibold text-sky-200 tabular-nums">
                        {sfxVolPct}%
                      </span>
                    </div>
                  )}
                </div>

                {/* 3. Haptics, Title Screen & Keep Awake Grid */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
                    <div className="flex items-center gap-2">
                      <GyroImpulseIcon className="h-4 w-4 shrink-0 text-emerald-300" />
                      <span className="text-xs font-medium text-white">Haptic Feedback</span>
                    </div>
                    <ToggleSwitch
                      checked={settings.hapticsEnabled}
                      label="Toggle Haptic Feedback"
                      onChange={(next) => {
                        updateBumantaraSettings({ hapticsEnabled: next });
                        if (next) void triggerLightHaptic();
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
                    <div className="flex items-center gap-2">
                      <SolarCoronaIcon className="h-4 w-4 shrink-0 text-amber-300" />
                      <span className="text-xs font-medium text-white">Keep Screen Awake</span>
                    </div>
                    <ToggleSwitch
                      checked={settings.keepAwakeInSky}
                      label="Toggle Keep Screen Awake"
                      onChange={(next) => updateBumantaraSettings({ keepAwakeInSky: next })}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
                  <div className="flex items-center gap-2.5">
                    <StarburstIntroIcon className="h-4 w-4 shrink-0 text-[#e8c682]" />
                    <div>
                      <span className="block text-xs font-medium text-white">
                        Milky Way Title Screen on Launch
                      </span>
                      <span className="block text-[10px] text-slate-400">
                        Verify celestial data &amp; show &ldquo;Tap Anywhere to Enter&rdquo;
                      </span>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.showTitleOnLaunch}
                    label="Toggle Milky Way Title Screen"
                    onChange={(next) => updateBumantaraSettings({ showTitleOnLaunch: next })}
                  />
                </div>

                {/* 4. Celestial Data Storage Indicator & Inline Downloader */}
                {assetStatus && assetStatus.totalFiles > 0 && (() => {
                  const pct =
                    downloadProgress?.percent ??
                    (assetStatus.totalBytes > 0
                      ? Math.round((assetStatus.installedBytes / assetStatus.totalBytes) * 100)
                      : 100);
                  const shownBytes = downloadProgress?.downloadedBytes ?? assetStatus.installedBytes;
                  const totalBytes = downloadProgress?.totalBytes ?? assetStatus.totalBytes;

                  return (
                    <div className="space-y-2.5 rounded-2xl border border-[#e8c682]/22 bg-black/35 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <OrbitalStorageCoreIcon
                            className={`h-4.5 w-4.5 shrink-0 ${
                              assetStatus.isComplete ? "text-emerald-300" : "text-amber-300"
                            }`}
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-white">
                                HD Celestial Data Packs
                              </span>
                              {isMobileGated && (
                                <span className="rounded-full border border-[#e8c682]/45 bg-[#e8c682]/16 px-2 py-0.5 font-mono text-[8.5px] font-bold text-[#f6e4bc] uppercase">
                                  PRO
                                </span>
                              )}
                              <span
                                className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-semibold ${
                                  assetStatus.isComplete
                                    ? "bg-emerald-400/18 text-emerald-300"
                                    : isDownloadingAssets
                                      ? "bg-sky-400/18 text-sky-200"
                                      : "bg-amber-400/18 text-amber-200"
                                }`}
                              >
                                {isDownloadingAssets
                                  ? `DOWNLOADING ${pct}%`
                                  : assetStatus.isComplete
                                    ? "100% READY"
                                    : `${pct}% INSTALLED`}
                              </span>
                            </div>
                            <span className="block font-mono text-[10px] text-slate-400 tabular-nums">
                              {formatMegabytes(shownBytes)} / {formatMegabytes(totalBytes)} ·{" "}
                              {isDownloadingAssets && downloadProgress
                                ? downloadProgress.category
                                : assetStatus.isComplete
                                  ? `${assetStatus.totalFiles} HD files saved offline`
                                  : `${assetStatus.missingFiles} HD files not downloaded yet`}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {!assetStatus.isComplete && (
                            <button
                              type="button"
                              disabled={isDownloadingAssets || isResettingApp}
                              onClick={() => void handleInlineDownload()}
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-400/20 px-3 font-mono text-[10px] font-semibold text-emerald-100 active:scale-95 disabled:opacity-50"
                            >
                              <DownlinkBeamIcon className="h-3.5 w-3.5" />
                              <span>{isDownloadingAssets ? "Syncing…" : "Download"}</span>
                            </button>
                          )}
                          {assetStatus.installedBytes > 0 && !isDownloadingAssets && !confirmResetApp && (
                            <button
                              type="button"
                              disabled={isClearingAssets || isResettingApp}
                              onClick={async () => {
                                setIsClearingAssets(true);
                                setDownloadError(null);
                                await clearCelestialAssets();
                                try {
                                  window.sessionStorage.removeItem("bumantara_title_entered_v1");
                                } catch {
                                  // Ignore storage errors
                                }
                                const refreshed = await checkCelestialAssets();
                                setAssetStatus(refreshed);
                                onAssetsChanged?.();
                                setIsClearingAssets(false);
                              }}
                              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/12 px-2.5 font-mono text-[10px] text-rose-200 active:scale-95 disabled:opacity-40"
                            >
                              <PurgeCoreIcon className="h-3.5 w-3.5" />
                              <span>{isClearingAssets ? "Clearing…" : "Clear"}</span>
                            </button>
                          )}
                          {assetStatus.isComplete && !isDownloadingAssets && !confirmResetApp && (
                            <button
                              type="button"
                              disabled={isClearingAssets || isResettingApp}
                              onClick={() => {
                                void triggerLightHaptic();
                                setConfirmResetApp(true);
                              }}
                              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#e8c682]/38 bg-[#e8c682]/14 px-2.5 font-mono text-[10px] font-semibold text-[#f6e4bc] active:scale-95 disabled:opacity-40"
                            >
                              <EpochResetIcon className="h-3.5 w-3.5" />
                              <span>Reset App</span>
                            </button>
                          )}
                          {confirmResetApp && !isDownloadingAssets && (
                            <>
                              <button
                                type="button"
                                disabled={isResettingApp}
                                onClick={() => void handleResetApp()}
                                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-rose-400/55 bg-rose-500/24 px-2.5 font-mono text-[10px] font-semibold text-rose-100 active:scale-95 disabled:opacity-50"
                              >
                                <span>{isResettingApp ? "Resetting…" : "Confirm Reset"}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isResettingApp}
                                onClick={() => setConfirmResetApp(false)}
                                className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-white/15 bg-white/[0.06] px-2.5 font-mono text-[10px] text-slate-200 active:scale-95"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Visual Completion Progress Bar */}
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.1]">
                        <div
                          className={`h-full rounded-full transition-[width] duration-200 ${
                            assetStatus.isComplete
                              ? "bg-emerald-400"
                              : "bg-gradient-to-r from-[#cfa760] via-[#f4ddb0] to-white"
                          }`}
                          style={{ width: `${Math.max(assetStatus.isComplete ? 100 : 2, pct)}%` }}
                        />
                      </div>

                      <p className="text-[10.5px] leading-relaxed text-slate-400">
                        Includes <strong className="text-slate-200">HD Milky Way &amp; Earth</strong>,{" "}
                        <strong className="text-slate-200">HD Mars, Mercury &amp; Moon</strong>,{" "}
                        <strong className="text-slate-200">HD Sun &amp; Planets</strong>, and{" "}
                        <strong className="text-slate-200">88 Constellation Artworks &amp; Moons</strong>.
                        {confirmResetApp && (
                          <span className="mt-1 block text-rose-200">
                            Reset App clears all downloaded packs, saved location, and preferences, then restarts Bumantara from initial setup.
                          </span>
                        )}
                      </p>

                      {downloadError && (
                        <p className="font-mono text-[10px] text-amber-300">{downloadError}</p>
                      )}
                    </div>
                  );
                })()}

                {onReplayTitleScreen && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onReplayTitleScreen();
                    }}
                    className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#e8c682]/30 bg-[#e8c682]/10 font-mono text-[11px] font-semibold text-[#fdf6e7] transition-colors hover:bg-[#e8c682]/20 active:scale-[0.98]"
                  >
                    <StarburstIntroIcon className="h-3.5 w-3.5 text-[#e8c682]" />
                    <span>Preview Milky Way Title Screen</span>
                  </button>
                )}
              </div>
            )}

            {/* ── TAB 2: CREATOR & CREDITS (SOLO DEVELOPER SHOWCASE) ── */}
            {activeTab === "credits" && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-[family-name:var(--font-orbitron)] text-sm font-semibold tracking-[0.14em] text-white uppercase">
                    Creator &amp; Credits
                  </h2>
                  <p className="font-mono text-[10px] text-slate-400">
                    Independent Craft · Music · Open-Source Contributors
                  </p>
                </div>

                {/* Solo Creator Hero Card */}
                <div className="relative overflow-hidden rounded-2xl border border-[#e8c682]/32 bg-gradient-to-br from-[#e8c682]/[0.10] via-[#070e20] to-[#040916] p-4">
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#e8c682]/40 bg-[#e8c682]/15 text-[#f5dfb3]">
                      <CommanderCrestIcon className="h-5.5 w-5.5" />
                    </div>
                    <div className="space-y-1">
                      <span className="font-mono text-[9.5px] font-semibold tracking-[0.22em] text-[#e8c682] uppercase">
                        Created, Designed &amp; Engineered By
                      </span>
                      <h3 className="font-[family-name:var(--font-orbitron)] text-lg font-semibold tracking-wide text-white">
                        Bramastyo Kusumo
                      </h3>
                      <p className="font-mono text-[10.5px] text-sky-300/90">
                        Independent Solo Software Engineer · Indonesia
                      </p>
                      <p className="pt-1 text-xs leading-relaxed text-slate-300">
                        Bumantara is conceived, architected, and programmed independently as a solo
                        craft — uniting real astronomical ephemerides, native True-North quaternion
                        sensor fusion, and quiet luxury observatory design for stargazers everywhere.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Music & Audio Attribution */}
                <div className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-4">
                  <div className="flex items-center gap-2 font-mono text-[10px] font-semibold tracking-[0.18em] text-[#e8c682] uppercase">
                    <PulsarHarmonicIcon className="h-3.5 w-3.5" />
                    <span>Original Space Score &amp; Sound Design</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    <strong className="text-white">&ldquo;Nocturne of Bumantara&rdquo;</strong> &amp;
                    observatory sapphire-glass sound effects are original open-source DSP compositions
                    released under <span className="text-[#f3dfb8]">CC0 1.0 Universal (Public Domain)</span>{" "}
                    — crafted specifically for calm nocturnal sky observation.
                  </p>
                </div>

                {/* Open-Source Community Contributors */}
                <div className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-4">
                  <span className="block font-mono text-[10px] font-semibold tracking-[0.18em] text-sky-300 uppercase">
                    Open-Source Foundations &amp; Contributors
                  </span>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    Made possible by the extraordinary global open-source astronomy and graphics engineering community:
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {OPEN_SOURCE_STACK.map((lib) => (
                      <span
                        key={lib}
                        className="rounded-full border border-white/[0.1] bg-white/[0.04] px-3 py-1 font-mono text-[10px] text-slate-200"
                      >
                        {lib}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB 3: SCIENTIFIC DATA SOURCES ── */}
            {activeTab === "sources" && (
              <div className="space-y-3">
                <div>
                  <h2 className="font-[family-name:var(--font-orbitron)] text-sm font-semibold tracking-[0.14em] text-white uppercase">
                    Scientific Data Sources
                  </h2>
                  <p className="font-mono text-[10px] text-slate-400">
                    Authentic Astronomical Ephemerides, Imagery &amp; Orbital Datasets
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {DATA_SOURCES.map((src) => (
                    <div
                      key={src.name}
                      className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-3.5"
                    >
                      <span className={`block font-mono text-[11px] font-semibold ${src.accent}`}>
                        {src.name}
                      </span>
                      <span className="block font-mono text-[9.5px] text-slate-400">
                        {src.role}
                      </span>
                      <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-300/90">
                        {src.desc}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── TAB 4: ABOUT BUMANTARA ── */}
            {activeTab === "about" && (
              <div className="space-y-3.5">
                <div>
                  <h2 className="font-[family-name:var(--font-orbitron)] text-sm font-semibold tracking-[0.14em] text-white uppercase">
                    About Bumantara
                  </h2>
                  <p className="font-mono text-[10px] text-slate-400">
                    Deep Space Observatory · Independent Edition
                  </p>
                </div>

                <div className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-4 space-y-2.5 text-xs leading-relaxed text-slate-300">
                  <p>
                    <strong className="text-white">Bumantara</strong> (from Indonesian literary heritage
                    meaning <em>the boundless celestial expanse &amp; atmosphere</em>) is a pocket deep-space
                    observatory built independently by <strong className="text-[#f3dfb8]">Bramastyo Kusumo</strong>.
                  </p>
                  <p>
                    Designed to work faithfully even far away from city lights and cellular coverage,
                    Bumantara calculates star positions, lunar dark windows, observer horizon dip,
                    Keplerian planetary orbits, and SGP4 spacecraft telemetry directly on your device.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.05] p-3.5">
                    <div className="flex items-center gap-2 font-mono text-[10px] font-semibold text-emerald-300 uppercase">
                      <PrivacyShieldIcon className="h-4 w-4" />
                      <span>Privacy &amp; Offline First</span>
                    </div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-300">
                      Zero ads, zero user tracking. GPS coordinates and orientation sensors are
                      processed strictly locally on your device to align the sky dome.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#e8c682]/20 bg-[#e8c682]/[0.05] p-3.5 font-mono text-[10.5px] space-y-1.5 text-slate-300">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Application</span>
                      <span className="text-white font-semibold">Bumantara</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!TESTER_REDEEM_ENABLED) return;
                        void triggerLightHaptic();
                        const next = versionTapCount + 1;
                        setVersionTapCount(next);
                        if (next >= 7) {
                          setTesterPanelOpen(true);
                        }
                      }}
                      className="flex w-full cursor-pointer items-center justify-between text-left"
                    >
                      <span className="text-slate-400">
                        Version
                        {TESTER_REDEEM_ENABLED && versionTapCount >= 4 && versionTapCount < 7 && (
                          <span className="ml-1.5 text-[9px] text-slate-500">
                            ({7 - versionTapCount}× lagi)
                          </span>
                        )}
                      </span>
                      <span className="text-[#f3dfb8]">{BUMANTARA_VERSION_FULL}</span>
                    </button>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Developer</span>
                      <span className="text-white">Bramastyo Kusumo</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Distribution</span>
                      <span className="text-emerald-300">Independent Solo</span>
                    </div>
                  </div>
                </div>

                {/* Hidden Tester Pro Redeem Panel (revealed by 7 taps on Version when TESTER_REDEEM_ENABLED=true) */}
                {TESTER_REDEEM_ENABLED && (testerPanelOpen || entitlementSource === "tester_redeem") && (
                  <div className="space-y-2.5 rounded-2xl border border-[#e8c682]/35 bg-[#e8c682]/[0.07] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-mono text-[10px] font-semibold text-[#f5dfb3] uppercase">
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Tester Pro Redeem Mode</span>
                      </div>
                      {entitlementSource === "tester_redeem" && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {assetStatus && !assetStatus.isComplete && !isDownloadingAssets && (
                            <button
                              type="button"
                              onClick={() => {
                                void triggerLightHaptic();
                                setActiveTab("audio");
                                void handleInlineDownload();
                              }}
                              className="cursor-pointer rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-2.5 py-1 font-mono text-[9.5px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
                            >
                              Unduh HD Offline Pack
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              void triggerLightHaptic();
                              deactivateTesterMode();
                              setTesterFeedback({
                                ok: false,
                                text: "Tester Pro dinonaktifkan · kembali ke mode Gratis.",
                              });
                            }}
                            className="cursor-pointer rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 font-mono text-[9.5px] font-semibold text-rose-200 hover:bg-rose-500/25"
                          >
                            Kembali ke Mode Gratis
                          </button>
                        </div>
                      )}
                    </div>

                    {entitlementSource !== "tester_redeem" && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void triggerLightHaptic();
                          const res = redeemTesterCode(testerCodeInput);
                          setTesterFeedback({ ok: res.ok, text: res.message });
                          if (res.ok) setTesterCodeInput("");
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={testerCodeInput}
                          onChange={(e) => setTesterCodeInput(e.target.value)}
                          placeholder="Masukkan kode redeem tester..."
                          className="h-8 flex-1 rounded-xl border border-white/15 bg-black/45 px-3 font-mono text-[11px] text-white uppercase placeholder:normal-case placeholder:text-slate-500 focus:border-[#e8c682] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="h-8 cursor-pointer rounded-xl border border-[#e8c682]/60 bg-[#e8c682] px-3.5 font-mono text-[10px] font-bold text-slate-950 uppercase active:scale-95"
                        >
                          Unlock Pro
                        </button>
                      </form>
                    )}

                    {testerFeedback && (
                      <p
                        className={`font-mono text-[10px] ${
                          testerFeedback.ok ? "text-emerald-300" : "text-amber-200"
                        }`}
                      >
                        {testerFeedback.text}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
