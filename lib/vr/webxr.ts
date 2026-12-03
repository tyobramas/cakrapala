"use client";

/**
 * Shared WebXR capability detection & spatial UI helpers for Bumantara / Cakrapala VR.
 *
 * Strictly truthful & zero-gimmick:
 *  - Queries `navigator.xr.isSessionSupported("immersive-vr")` directly.
 *  - Never fakes VR support on unsupported browsers or phones.
 *  - Works cleanly on Meta Quest Browser (Quest 2 / Quest 3 / Quest 3S / Pro),
 *    Apple Vision Pro / Pico / PCVR WebXR browsers, and degrades to a zero-cost no-op elsewhere.
 */

import { useEffect, useState } from "react";

export type WebXrAvailability = "checking" | "supported" | "unsupported";

export interface WebXrNavigatorLike {
  xr?: {
    isSessionSupported?: (mode: string) => Promise<boolean>;
    requestSession?: (
      mode: string,
      options?: {
        optionalFeatures?: string[];
        requiredFeatures?: string[];
      },
    ) => Promise<XRSession>;
  };
  userAgent?: string;
}

export interface SpatialButtonRect {
  id: string;
  label: string;
  /** Normalized UV bounds in [0, 1] on the 3D spatial canvas (u left->right, v top->bottom) */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  active?: boolean;
  accent?: "gold" | "emerald" | "rose" | "neutral";
  sublabel?: string;
}

/**
 * Detects whether the current browser/headset supports real stereoscopic `immersive-vr` WebXR.
 */
export async function probeImmersiveVrSupport(
  navOverride?: WebXrNavigatorLike | null,
): Promise<boolean> {
  const nav =
    navOverride !== undefined
      ? navOverride
      : typeof navigator !== "undefined"
        ? (navigator as unknown as WebXrNavigatorLike)
        : null;

  if (!nav?.xr || typeof nav.xr.isSessionSupported !== "function") {
    return false;
  }

  try {
    return Boolean(await nav.xr.isSessionSupported("immersive-vr"));
  } catch {
    return false;
  }
}

/**
 * Best-effort headset family identification from User-Agent (informational only;
 * actual VR entry ALWAYS depends on `probeImmersiveVrSupport`).
 */
export function detectVrHeadsetLabel(userAgentOverride?: string): string | null {
  const ua =
    userAgentOverride ??
    (typeof navigator !== "undefined" ? navigator.userAgent : "");
  if (!ua) return null;
  if (/Quest\s*3S/i.test(ua)) return "Meta Quest 3S";
  if (/Quest\s*3/i.test(ua)) return "Meta Quest 3";
  if (/Quest\s*Pro/i.test(ua)) return "Meta Quest Pro";
  if (/Quest\s*2/i.test(ua)) return "Meta Quest 2";
  if (/OculusBrowser|Quest/i.test(ua)) return "Meta Quest";
  if (/Pico/i.test(ua)) return "PICO XR";
  if (/VisionOS|Apple Vision/i.test(ua)) return "Apple Vision";
  return null;
}

/**
 * Requests a real `immersive-vr` WebXR session with graceful reference-space fallback
 * (`local-floor` -> `local`) and optional Quest Hand Tracking support.
 */
export async function requestImmersiveVrSession(): Promise<XRSession> {
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as unknown as WebXrNavigatorLike)
      : null;

  if (!nav?.xr || typeof nav.xr.requestSession !== "function") {
    throw new Error("WebXR is not supported in this browser.");
  }

  try {
    return await nav.xr.requestSession("immersive-vr", {
      optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking", "layers"],
    });
  } catch {
    return await nav.xr.requestSession("immersive-vr", {
      optionalFeatures: ["local", "hand-tracking"],
    });
  }
}

/**
 * Hit-tests a Three.js raycast UV (`uv.x` left->right, `uv.y` bottom->top)
 * against a list of top-down normalized 2D canvas buttons (`v0` top -> `v1` bottom).
 */
export function hitTestSpatialButtons(
  uvX: number,
  uvY: number,
  buttons: readonly SpatialButtonRect[],
): SpatialButtonRect | null {
  if (!Number.isFinite(uvX) || !Number.isFinite(uvY)) return null;
  const u = uvX;
  const v = 1 - uvY; // Convert Three.js bottom-left UV to Canvas top-left V
  for (const btn of buttons) {
    if (u >= btn.u0 && u <= btn.u1 && v >= btn.v0 && v <= btn.v1) {
      return btn;
    }
  }
  return null;
}

/**
 * React hook exposing real-time `immersive-vr` availability + headset name.
 */
export function useWebXrAvailability(): {
  availability: WebXrAvailability;
  isSupported: boolean;
  headsetLabel: string | null;
} {
  const [availability, setAvailability] = useState<WebXrAvailability>("checking");
  const [headsetLabel, setHeadsetLabel] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setHeadsetLabel(detectVrHeadsetLabel());
    });
    void probeImmersiveVrSupport().then((supported) => {
      if (!active) return;
      setAvailability(supported ? "supported" : "unsupported");
    });
    return () => {
      active = false;
    };
  }, []);

  return {
    availability,
    isSupported: availability === "supported",
    headsetLabel,
  };
}
