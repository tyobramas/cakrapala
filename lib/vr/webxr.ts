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
 * Exact conformal Möbius magnification on the celestial unit sphere S².
 *
 * Maps angular distance θ from anchor `t` to θ' satisfying tan(θ'/2) = zoom · tan(θ/2):
 *  - Preserves all local angles & 1:1 circular shapes (zero stretching on Moon, Saturn, stars).
 *  - Strictly unit-length output on S² with zero seam, pole singularity, or stereo FOV distortion.
 *  - Returns both the zoomed unit direction and the exact local conformal scale factor.
 */
export function mobiusZoomUnitVec(
  px: number,
  py: number,
  pz: number,
  tx: number,
  ty: number,
  tz: number,
  zoom: number,
): { x: number; y: number; z: number; scale: number } {
  if (!Number.isFinite(zoom) || zoom <= 1.00001) {
    return { x: px, y: py, z: pz, scale: 1 };
  }
  const z2 = zoom * zoom;
  const invSum = 1 / (z2 + 1);
  const alpha = (z2 - 1) * invSum;
  const beta = (2 * zoom) * invSum;
  const c = px * tx + py * ty + pz * tz;
  const denom = Math.max(1e-6, 1 - alpha * c);
  const invDenom = 1 / denom;
  const kT = (1 - beta) * c - alpha;
  return {
    x: (beta * px + kT * tx) * invDenom,
    y: (beta * py + kT * ty) * invDenom,
    z: (beta * pz + kT * tz) * invDenom,
    scale: beta * invDenom,
  };
}

/**
 * Exact inverse Möbius magnification on S² (maps a zoomed visual ray back to true sky direction).
 */
export function mobiusUnzoomUnitVec(
  px: number,
  py: number,
  pz: number,
  tx: number,
  ty: number,
  tz: number,
  zoom: number,
): { x: number; y: number; z: number } {
  if (!Number.isFinite(zoom) || zoom <= 1.00001) {
    return { x: px, y: py, z: pz };
  }
  const z2 = zoom * zoom;
  const invSum = 1 / (z2 + 1);
  const alpha = (z2 - 1) * invSum;
  const beta = (2 * zoom) * invSum;
  const c = px * tx + py * ty + pz * tz;
  const denom = Math.max(1e-6, 1 + alpha * c);
  const invDenom = 1 / denom;
  const kT = (1 - beta) * c + alpha;
  return {
    x: (beta * px + kT * tx) * invDenom,
    y: (beta * py + kT * ty) * invDenom,
    z: (beta * pz + kT * tz) * invDenom,
  };
}

/**
 * Shared GLSL conformal Möbius sky zoom functions (exact match to JS helpers above).
 */
export const GLSL_MOBIUS_SKY_ZOOM = `
vec3 mobiusZoomDir(vec3 p, vec3 t, float zoom) {
  if (zoom <= 1.0001) return p;
  float z2 = zoom * zoom;
  float invSum = 1.0 / (z2 + 1.0);
  float alpha = (z2 - 1.0) * invSum;
  float beta = (2.0 * zoom) * invSum;
  float c = dot(p, t);
  float denom = max(1e-5, 1.0 - alpha * c);
  return normalize((beta * p + ((1.0 - beta) * c - alpha) * t) / denom);
}

vec3 mobiusUnzoomDir(vec3 p, vec3 t, float zoom) {
  if (zoom <= 1.0001) return p;
  float z2 = zoom * zoom;
  float invSum = 1.0 / (z2 + 1.0);
  float alpha = (z2 - 1.0) * invSum;
  float beta = (2.0 * zoom) * invSum;
  float c = dot(p, t);
  float denom = max(1e-5, 1.0 + alpha * c);
  return normalize((beta * p + ((1.0 - beta) * c + alpha) * t) / denom);
}
`;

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
