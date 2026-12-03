"use client";

/**
 * MobileShellProvider — Native Capacitor App Lifecycle & Hardware Back Handler.
 *
 * Strictly a zero-cost no-op on desktop/web browsers (`!isCapacitorNative()`).
 * Inside Capacitor iOS/Android shells:
 *  - Enables `native-mobile` document mode (no tap highlight, no overscroll bounce, no accidental text selection)
 *  - Re-hydrates native Android displayCutout safe-area CSS variables if injected before React mounted
 *  - Intercepts Android hardware/gesture Back button:
 *      1. Dispatches cancelable `cakrapala:back` event so active modals/popovers close first
 *      2. Navigates back to Home (`/`) from any sub-module
 *      3. Requires double-back within 2 seconds on Home to exit cleanly (with sleek toast)
 */

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { App } from "@capacitor/app";
import { SplashScreen } from "@capacitor/splash-screen";
import { getMobilePlatform, isCapacitorNative } from "@/lib/mobile/runtime";
import { setNativeScreenOrientation } from "@/lib/mobile/nativeBridge";
import {
  playSfx,
  preloadMobileAudio,
  setAudioAppBackgrounded,
  syncBgmAudio,
} from "@/lib/mobile/soundEngine";

interface NativeInsetsWindow extends Window {
  __CAKRAPALA_INSETS__?: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
}

export default function MobileShellProvider() {
  const pathname = usePathname();
  const router = useRouter();
  const pathnameRef = useRef(pathname);
  const lastBackPressRef = useRef(0);
  const [exitToastVisible, setExitToastVisible] = useState(false);

  useEffect(() => {
    pathnameRef.current = pathname;
    if (!isCapacitorNative()) return;
    const normalized = (pathname || "/").replace(/\/+$/, "") || "/";
    if (normalized !== "/sky") {
      void setNativeScreenOrientation("landscape");
    }
  }, [pathname]);

  useEffect(() => {
    if (!isCapacitorNative()) return;

    const root = document.documentElement;
    root.classList.add("native-mobile");
    preloadMobileAudio();

    // Global ultra-smooth tap sound effect + unlock BGM on first touch
    const onGlobalPointerDown = (event: PointerEvent) => {
      syncBgmAudio();
      const target = event.target;
      if (!(target instanceof Element)) return;
      const interactive = target.closest(
        'button, a[href], [role="button"], [role="switch"]',
      );
      if (!interactive) return;
      if (interactive.hasAttribute("disabled")) return;
      const sfxAttr = interactive.getAttribute("data-sfx");
      if (sfxAttr === "none" || sfxAttr === "enter") return;
      playSfx("tap");
    };
    document.addEventListener("pointerdown", onGlobalPointerDown, { passive: true });

    // Pause BGM cleanly when phone locks or user switches apps
    const onVisibilityChange = () => {
      setAudioAppBackgrounded(document.hidden);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    const appStateListenerPromise = App.addListener("appStateChange", ({ isActive }) => {
      setAudioAppBackgrounded(!isActive);
    });

    // Release iOS launch cover immediately on first painted frame (zero artificial delay).
    let frame = 0;
    if (getMobilePlatform() === "ios") {
      frame = requestAnimationFrame(() => {
        void SplashScreen.hide({
          fadeOutDuration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200,
        }).catch(() => {});
      });
    }

    // Sync any native displayCutout insets injected prior to hydration
    const nativeInsets = (window as NativeInsetsWindow).__CAKRAPALA_INSETS__;
    if (nativeInsets) {
      root.style.setProperty("--native-safe-top", `${nativeInsets.top}px`);
      root.style.setProperty("--native-safe-right", `${nativeInsets.right}px`);
      root.style.setProperty("--native-safe-bottom", `${nativeInsets.bottom}px`);
      root.style.setProperty("--native-safe-left", `${nativeInsets.left}px`);
    }

    let toastTimer: number | null = null;
    let disposed = false;

    const listenerPromise = App.addListener("backButton", () => {
      if (disposed) return;

      // 1. Give active modals/drawers first priority to close cleanly
      const backEvent = new CustomEvent("cakrapala:back", { cancelable: true });
      const notCancelled = window.dispatchEvent(backEvent);
      if (!notCancelled) return;

      // 2. From any sub-route, return cleanly to Mobile Home Launcher
      const currentPath = (pathnameRef.current || "/").replace(/\/+$/, "") || "/";
      if (currentPath !== "/") {
        router.push("/");
        return;
      }

      // 3. On Home, require double-press within 2s to exit app gracefully
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        void App.exitApp();
        return;
      }

      lastBackPressRef.current = now;
      setExitToastVisible(true);
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => {
        setExitToastVisible(false);
      }, 2000);
    });

    return () => {
      disposed = true;
      document.removeEventListener("pointerdown", onGlobalPointerDown);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      cancelAnimationFrame(frame);
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      root.classList.remove("native-mobile");
      void listenerPromise.then((handle) => handle.remove()).catch(() => {});
      void appStateListenerPromise.then((handle) => handle.remove()).catch(() => {});
    };
  }, [router]);

  if (!exitToastVisible) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[100] flex justify-center pb-safe">
      <div className="rounded-full border border-white/15 bg-[#040916]/92 px-4 py-1.5 font-mono text-[11px] tracking-wide text-slate-200 shadow-2xl backdrop-blur-xl">
        Press back again to exit Bumantara
      </div>
    </div>
  );
}
