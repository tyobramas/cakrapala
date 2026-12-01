"use client";

/**
 * Bumantara Sound Engine, Melodic Space BGM & Persistent Mobile Preferences Store.
 *
 * - Plays smooth, preloaded MP3 sound effects (`tap.mp3`, `enter.mp3`, `lock.mp3`)
 *   via low-latency Web Audio API `AudioBuffer` (with HTMLAudioElement fallback).
 * - Manages the seamlessly looping cinematic space BGM (`bgm.mp3`, open-source CC0)
 *   with gentle fade-in and automatic pause/resume when app is backgrounded.
 * - Stores user preferences in `localStorage` (`bumantara_settings_v2`).
 */

export interface BumantaraSettings {
  soundEnabled: boolean;
  soundVolume: number;
  bgmEnabled: boolean;
  bgmVolume: number;
  hapticsEnabled: boolean;
  showTitleOnLaunch: boolean;
  keepAwakeInSky: boolean;
}

export const DEFAULT_BUMANTARA_SETTINGS: BumantaraSettings = {
  soundEnabled: true,
  soundVolume: 0.65,
  bgmEnabled: true,
  bgmVolume: 0.45,
  hapticsEnabled: true,
  showTitleOnLaunch: true,
  keepAwakeInSky: true,
};

const SETTINGS_STORAGE_KEY = "bumantara_settings_v2";
const SETTINGS_CHANGE_EVENT = "bumantara:settings-change";

export type SfxKind = "tap" | "enter" | "lock";

const SFX_URLS: Record<SfxKind, string> = {
  tap: "/audio/sfx/tap.mp3",
  enter: "/audio/sfx/enter.mp3",
  lock: "/audio/sfx/lock.mp3",
};

const BGM_URL = "/audio/sfx/bgm.mp3";

let cachedSettings: BumantaraSettings | null = null;

export function getBumantaraSettings(): BumantaraSettings {
  if (cachedSettings) return cachedSettings;
  if (typeof window === "undefined") return DEFAULT_BUMANTARA_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BumantaraSettings>;
      cachedSettings = {
        soundEnabled:
          typeof parsed.soundEnabled === "boolean"
            ? parsed.soundEnabled
            : DEFAULT_BUMANTARA_SETTINGS.soundEnabled,
        soundVolume:
          typeof parsed.soundVolume === "number" && Number.isFinite(parsed.soundVolume)
            ? Math.max(0, Math.min(1, parsed.soundVolume))
            : DEFAULT_BUMANTARA_SETTINGS.soundVolume,
        bgmEnabled:
          typeof parsed.bgmEnabled === "boolean"
            ? parsed.bgmEnabled
            : DEFAULT_BUMANTARA_SETTINGS.bgmEnabled,
        bgmVolume:
          typeof parsed.bgmVolume === "number" && Number.isFinite(parsed.bgmVolume)
            ? Math.max(0, Math.min(1, parsed.bgmVolume))
            : DEFAULT_BUMANTARA_SETTINGS.bgmVolume,
        hapticsEnabled:
          typeof parsed.hapticsEnabled === "boolean"
            ? parsed.hapticsEnabled
            : DEFAULT_BUMANTARA_SETTINGS.hapticsEnabled,
        showTitleOnLaunch:
          typeof parsed.showTitleOnLaunch === "boolean"
            ? parsed.showTitleOnLaunch
            : DEFAULT_BUMANTARA_SETTINGS.showTitleOnLaunch,
        keepAwakeInSky:
          typeof parsed.keepAwakeInSky === "boolean"
            ? parsed.keepAwakeInSky
            : DEFAULT_BUMANTARA_SETTINGS.keepAwakeInSky,
      };
      return cachedSettings;
    }
  } catch {
    // Ignore storage errors
  }
  cachedSettings = { ...DEFAULT_BUMANTARA_SETTINGS };
  return cachedSettings;
}

export function updateBumantaraSettings(
  patch: Partial<BumantaraSettings>,
): BumantaraSettings {
  const next: BumantaraSettings = {
    ...getBumantaraSettings(),
    ...patch,
  };
  cachedSettings = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent(SETTINGS_CHANGE_EVENT, { detail: next }));
    syncBgmAudio(next);
  }
  return next;
}

export function subscribeBumantaraSettings(
  listener: (settings: BumantaraSettings) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<BumantaraSettings>).detail;
    listener(detail ?? getBumantaraSettings());
  };
  window.addEventListener(SETTINGS_CHANGE_EVENT, handler);
  return () => window.removeEventListener(SETTINGS_CHANGE_EVENT, handler);
}

// ── Low-Latency Web Audio API Sound Engine ──────────────────────────────────

let audioCtx: AudioContext | null = null;
const decodedBuffers = new Map<SfxKind, AudioBuffer>();
const loadingBuffers = new Map<SfxKind, Promise<AudioBuffer | null>>();
let lastTapTimestamp = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audioCtx) return audioCtx;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    audioCtx = new Ctx();
    return audioCtx;
  } catch {
    return null;
  }
}

async function loadSfxBuffer(kind: SfxKind): Promise<AudioBuffer | null> {
  const existing = decodedBuffers.get(kind);
  if (existing) return existing;
  const inflight = loadingBuffers.get(kind);
  if (inflight) return inflight;

  const ctx = getAudioContext();
  if (!ctx) return null;

  const promise = fetch(SFX_URLS[kind])
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
    .then((buf) => {
      if (buf) decodedBuffers.set(kind, buf);
      loadingBuffers.delete(kind);
      return buf;
    })
    .catch(() => {
      loadingBuffers.delete(kind);
      return null;
    });

  loadingBuffers.set(kind, promise);
  return promise;
}

/** Pre-warms tap/enter/lock MP3 buffers so first click has <5ms latency. */
export function preloadMobileAudio(): void {
  if (typeof window === "undefined") return;
  void loadSfxBuffer("tap");
  void loadSfxBuffer("enter");
  void loadSfxBuffer("lock");
}

/** Plays a smooth observatory MP3 sound effect respecting user settings & volume. */
export function playSfx(kind: SfxKind, force = false): void {
  if (typeof window === "undefined") return;
  const settings = getBumantaraSettings();
  if (!force && (!settings.soundEnabled || settings.soundVolume <= 0.01)) return;

  const now = performance.now();
  if (kind === "tap" && now - lastTapTimestamp < 48) return;
  if (kind === "tap") lastTapTimestamp = now;

  const volume = Math.max(0.05, Math.min(1, settings.soundVolume));
  const ctx = getAudioContext();

  if (ctx) {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const cached = decodedBuffers.get(kind);
    if (cached) {
      try {
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        src.buffer = cached;
        gain.gain.value = kind === "tap" ? volume * 0.72 : volume * 0.9;
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(0);
        return;
      } catch {
        // Fall through to HTMLAudioElement
      }
    } else {
      void loadSfxBuffer(kind);
    }
  }

  try {
    const audio = new Audio(SFX_URLS[kind]);
    audio.volume = kind === "tap" ? volume * 0.72 : volume * 0.9;
    void audio.play().catch(() => {});
  } catch {
    // Ignore autoplay blocks
  }
}

// ── Seamless Cinematic Space BGM Controller (Auto-Pause on Background) ──────

let bgmAudioEl: HTMLAudioElement | null = null;
let bgmFadeInterval: number | null = null;
let appIsBackgrounded = false;

export function setAudioAppBackgrounded(backgrounded: boolean): void {
  appIsBackgrounded = backgrounded;
  if (backgrounded) {
    if (bgmAudioEl && !bgmAudioEl.paused) {
      bgmAudioEl.pause();
    }
  } else {
    syncBgmAudio();
  }
}

export function syncBgmAudio(settings: BumantaraSettings = getBumantaraSettings()): void {
  if (typeof window === "undefined") return;
  const shouldPlay =
    !appIsBackgrounded && settings.bgmEnabled && settings.bgmVolume > 0.01;

  if (!shouldPlay) {
    if (bgmFadeInterval !== null) {
      window.clearInterval(bgmFadeInterval);
      bgmFadeInterval = null;
    }
    if (bgmAudioEl && !bgmAudioEl.paused) {
      bgmAudioEl.pause();
    }
    return;
  }

  const targetVolume = Math.max(0.03, Math.min(0.65, settings.bgmVolume * 0.65));

  if (!bgmAudioEl) {
    bgmAudioEl = new Audio(BGM_URL);
    bgmAudioEl.loop = true;
    bgmAudioEl.preload = "auto";
    bgmAudioEl.volume = 0.02;
  }

  if (bgmAudioEl.paused) {
    bgmAudioEl.volume = Math.min(bgmAudioEl.volume, 0.04);
    void bgmAudioEl
      .play()
      .then(() => {
        if (!bgmAudioEl) return;
        if (bgmFadeInterval !== null) window.clearInterval(bgmFadeInterval);
        bgmFadeInterval = window.setInterval(() => {
          if (!bgmAudioEl || bgmAudioEl.paused) {
            if (bgmFadeInterval !== null) window.clearInterval(bgmFadeInterval);
            bgmFadeInterval = null;
            return;
          }
          const nextVol = Math.min(targetVolume, bgmAudioEl.volume + 0.025);
          bgmAudioEl.volume = nextVol;
          if (nextVol >= targetVolume - 0.002) {
            if (bgmFadeInterval !== null) window.clearInterval(bgmFadeInterval);
            bgmFadeInterval = null;
          }
        }, 70);
      })
      .catch(() => {
        // Will resume cleanly on next user touch gesture
      });
  } else {
    bgmAudioEl.volume = targetVolume;
  }
}

/** Backwards-compatible alias used by Title Screen & Shell */
export const syncAmbientAudio = syncBgmAudio;
