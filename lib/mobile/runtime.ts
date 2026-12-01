/**
 * Cross-Platform Runtime Detection (Web vs Capacitor iOS / Android).
 *
 * Zero Node.js or native-only runtime crashes: safe during SSR, static export,
 * desktop web browsers, mobile web browsers, and Capacitor native shells.
 */

export type MobilePlatform = "ios" | "android" | "web";

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

function getCapacitorGlobal(): CapacitorGlobal | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

/**
 * True only when executing inside a packaged Capacitor iOS or Android native shell.
 * Always false on web browsers (desktop & mobile) and during SSR.
 */
export function isCapacitorNative(): boolean {
  try {
    return getCapacitorGlobal()?.isNativePlatform?.() === true;
  } catch {
    return false;
  }
}

/**
 * Returns the active platform: "ios", "android", or "web".
 */
export function getMobilePlatform(): MobilePlatform {
  try {
    const cap = getCapacitorGlobal();
    if (cap?.isNativePlatform?.()) {
      const p = cap.getPlatform?.();
      if (p === "ios" || p === "android") return p;
    }
  } catch {
    // Fall back to web
  }
  return "web";
}

/**
 * Returns true if the current browser/webview reports offline status.
 */
export function isRuntimeOffline(): boolean {
  if (typeof navigator === "undefined") return false;
  return navigator.onLine === false;
}
