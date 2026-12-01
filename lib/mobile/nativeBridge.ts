/**
 * Native Capacitor Hardware Bridge (True-North Gyroscope, GPS/Altimeter, Keep-Awake, Haptics).
 *
 * Strictly safe on all environments:
 * - On Capacitor iOS / Android: uses our native `SkyOrientation` Swift/Java plugin,
 *   `@capacitor/geolocation`, `@capacitor/haptics`, and `@capacitor/status-bar`.
 * - On Web (Desktop & Mobile Browser): cleanly falls back to browser Web APIs
 *   (`navigator.geolocation`, Screen Wake Lock API) or no-op — ZERO web breakage.
 */

import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import type { UnitQuaternion } from "@/lib/astronomy/deviceOrientation";
import { isCapacitorNative } from "./runtime";
import { getBumantaraSettings } from "./soundEngine";

export interface NativeOrientationEvent {
  x: number;
  y: number;
  z: number;
  w: number;
  headingSource: "true-north" | "magnetic-north" | "relative";
  magneticDeclinationDeg: number;
  expectedMagneticFieldUt?: number;
  magneticFieldUt?: number;
  magX?: number;
  magY?: number;
  magZ?: number;
  /** Unified OS calibration accuracy (0=unreliable, 1=low, 2=medium, 3=high) */
  magneticAccuracy?: number;
  accuracy?: number;
  timestamp?: number;
}

export type SkyScreenOrientation = "portrait" | "landscape";

interface SkyOrientationPluginContract {
  isAvailable(): Promise<{
    available: boolean;
    trueNorth: boolean;
    magneticNorth: boolean;
  }>;
  start(options?: {
    hz?: number;
    latitude?: number;
    longitude?: number;
    elevationMeters?: number;
  }): Promise<{
    started: boolean;
    headingSource: string;
    magneticDeclinationDeg?: number;
  }>;
  stop(): Promise<{ stopped: boolean }>;
  setKeepAwake(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  setScreenOrientation(options: {
    mode: SkyScreenOrientation;
  }): Promise<{ mode: SkyScreenOrientation }>;
  addListener(
    eventName: "orientation",
    listenerFunc: (event: NativeOrientationEvent) => void,
  ): Promise<PluginListenerHandle>;
}

const SkyOrientation = registerPlugin<SkyOrientationPluginContract>("SkyOrientation");

export interface CrossPlatformPosition {
  latitude: number;
  longitude: number;
  altitude: number | null;
  accuracy: number;
  altitudeAccuracy: number | null;
}

/**
 * Starts the native True-North CoreMotion (iOS) / TYPE_ROTATION_VECTOR + WMM (Android)
 * sensor stream and forwards packets onto `window` (`cakrapala:native-orientation`).
 * Returns a cleanup function, or `null` when not running in Capacitor native.
 */
export async function startNativeSkyOrientation(options: {
  latitude?: number;
  longitude?: number;
  elevationMeters?: number;
  hz?: number;
  onPacket?: (packet: NativeOrientationEvent) => void;
}): Promise<(() => Promise<void>) | null> {
  if (!isCapacitorNative()) return null;

  try {
    const avail = await SkyOrientation.isAvailable();
    if (!avail.available) return null;

    const listener = await SkyOrientation.addListener("orientation", (evt) => {
      options.onPacket?.(evt);
      if (typeof window !== "undefined") {
        const quaternion: UnitQuaternion = {
          x: evt.x,
          y: evt.y,
          z: evt.z,
          w: evt.w,
        };
        window.dispatchEvent(
          new CustomEvent("cakrapala:native-orientation", {
            detail: {
              quaternion,
              magneticDeclinationDeg: evt.magneticDeclinationDeg ?? 0,
              expectedMagneticFieldUt: evt.expectedMagneticFieldUt,
              magneticFieldUt: evt.magneticFieldUt,
              magVectorUt:
                typeof evt.magX === "number" &&
                typeof evt.magY === "number" &&
                typeof evt.magZ === "number"
                  ? { x: evt.magX, y: evt.magY, z: evt.magZ }
                  : undefined,
              magneticAccuracy: evt.magneticAccuracy ?? evt.accuracy,
              headingSource: evt.headingSource,
              accuracy: evt.accuracy,
            },
          }),
        );
      }
    });

    await SkyOrientation.start({
      hz: options.hz ?? 60,
      latitude: options.latitude,
      longitude: options.longitude,
      elevationMeters: options.elevationMeters,
    });

    return async () => {
      try {
        await listener.remove();
      } catch {
        // Ignore cleanup errors
      }
      try {
        await SkyOrientation.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  } catch {
    return null;
  }
}

// Track optional Web Screen Wake Lock sentinel when running on mobile web browsers
let webWakeLockSentinel: { release?: () => Promise<void> } | null = null;

/**
 * Keeps the screen awake during live stargazing sessions.
 * Uses native `isIdleTimerDisabled` (iOS) / `FLAG_KEEP_SCREEN_ON` (Android) on Capacitor,
 * with progressive fallback to Web Screen Wake Lock API on supported mobile browsers.
 */
export async function setScreenKeepAwake(enabled: boolean): Promise<void> {
  const effective = enabled && getBumantaraSettings().keepAwakeInSky;
  if (isCapacitorNative()) {
    try {
      await SkyOrientation.setKeepAwake({ enabled: effective });
    } catch {
      // Non-fatal
    }
    return;
  }

  // Progressive enhancement on mobile web browsers (no-op if unsupported)
  if (typeof navigator === "undefined") return;
  const wakeLock = (
    navigator as unknown as {
      wakeLock?: { request?: (type: "screen") => Promise<{ release?: () => Promise<void> }> };
    }
  ).wakeLock;

  if (!wakeLock?.request) return;
  try {
    if (effective && !webWakeLockSentinel) {
      webWakeLockSentinel = await wakeLock.request("screen");
    } else if (!effective && webWakeLockSentinel) {
      await webWakeLockSentinel.release?.();
      webWakeLockSentinel = null;
    }
  } catch {
    webWakeLockSentinel = null;
  }
}

/**
 * Switches the native screen orientation (Sky Map portrait ↔ landscape toggle).
 * Capacitor iOS/Android use the native `SkyOrientation` plugin; mobile web falls back
 * to the Screen Orientation API where supported (no-op on desktop).
 * Resolves `true` when the request was accepted.
 */
export async function setNativeScreenOrientation(mode: SkyScreenOrientation): Promise<boolean> {
  if (isCapacitorNative()) {
    try {
      await SkyOrientation.setScreenOrientation({ mode });
      return true;
    } catch {
      return false;
    }
  }

  if (typeof screen === "undefined") return false;
  const orientation = (
    screen as unknown as {
      orientation?: { lock?: (type: string) => Promise<void> };
    }
  ).orientation;
  if (!orientation?.lock) return false;
  try {
    await orientation.lock(mode);
    return true;
  } catch {
    return false;
  }
}

/**
 * Acquires high-accuracy GPS coordinates & altitude across Capacitor iOS/Android and Web.
 */
export async function getCurrentPositionCrossPlatform(options?: {
  timeoutMs?: number;
  maximumAgeMs?: number;
}): Promise<CrossPlatformPosition> {
  const timeout = options?.timeoutMs ?? 10000;
  const maximumAge = options?.maximumAgeMs ?? 60000;

  if (isCapacitorNative()) {
    const perms = await Geolocation.checkPermissions();
    if (perms.location !== "granted") {
      await Geolocation.requestPermissions({ permissions: ["location"] });
    }
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout,
      maximumAge,
    });
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      altitude:
        typeof pos.coords.altitude === "number" && Number.isFinite(pos.coords.altitude)
          ? pos.coords.altitude
          : null,
      accuracy: pos.coords.accuracy,
      altitudeAccuracy:
        typeof pos.coords.altitudeAccuracy === "number" &&
        Number.isFinite(pos.coords.altitudeAccuracy)
          ? pos.coords.altitudeAccuracy
          : null,
    };
  }

  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    throw new Error("Geolocation not supported by this browser.");
  }

  return new Promise<CrossPlatformPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          altitude:
            typeof pos.coords.altitude === "number" && Number.isFinite(pos.coords.altitude)
              ? pos.coords.altitude
              : null,
          accuracy: pos.coords.accuracy,
          altitudeAccuracy:
            typeof pos.coords.altitudeAccuracy === "number" &&
            Number.isFinite(pos.coords.altitudeAccuracy)
              ? pos.coords.altitudeAccuracy
              : null,
        }),
      (err) => reject(new Error(err.message || "Unable to access GPS location.")),
      { enableHighAccuracy: true, timeout, maximumAge },
    );
  });
}

/**
 * Triggers a crisp native tactile tap on Capacitor iOS/Android (no-op on web).
 */
export async function triggerLightHaptic(): Promise<void> {
  if (!isCapacitorNative()) return;
  if (!getBumantaraSettings().hapticsEnabled) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // Non-fatal
  }
}

/**
 * Status bar styling is handled natively in `CakrapalaBridgeViewController` (iOS)
 * and `MainActivity.java` (Android) with zero external status-bar plugin overhead.
 */
export async function configureMobileStatusBar(): Promise<void> {
  // Handled natively at app launch
}
