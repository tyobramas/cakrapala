/**
 * Hardware Capability Tiering & Non-Blocking Device Advisory Engine.
 *
 * Evaluates real runtime WebGL & hardware signals (never hardcoded device lists):
 *  - WebGL MAX_TEXTURE_SIZE (4096 vs 8192/16384)
 *  - Software rasterizer detection (SwiftShader / llvmpipe / Basic Render Driver)
 *  - Logical CPU cores (`navigator.hardwareConcurrency`)
 *  - Exposed device memory (`navigator.deviceMemory` when available on Android/Chromium;
 *    undefined on iOS/Firefox is treated neutrally, never falsely downgraded)
 *
 * Tiers:
 *  - "high"     : Mid-to-high-end phones & desktops -> full 2x DPR, MSAA on, full catalog
 *  - "balanced" : Mid-range phones -> 1.5x DPR cap, MSAA on, full catalog
 *  - "lite"     : Constrained / software GPU -> 1.0x DPR cap, MSAA off, bright-star cap,
 *                 plus non-blocking advisory notice for the user
 */

export type DeviceHardwareTier = "high" | "balanced" | "lite";

export interface HardwareProbeSignals {
  maxTextureSize: number;
  hardwareConcurrency?: number | null;
  deviceMemoryGb?: number | null;
  rendererString?: string | null;
  isWebGL2?: boolean;
  isTouchDevice?: boolean;
}

export interface DeviceTierProfile {
  tier: DeviceHardwareTier;
  maxPixelRatio: number;
  antialias: boolean;
  /** Non-blocking warning shown ONLY on constrained ("lite") hardware */
  advisoryWarning: string | null;
  reason: string;
}

const SOFTWARE_RENDERER_PATTERN =
  /swiftshader|llvmpipe|softpipe|microsoft basic render|mesa offscreen|angle.*swiftshader/i;

/**
 * Pure deterministic hardware tier classifier (100% unit-testable).
 */
export function classifyDeviceTier(signals: HardwareProbeSignals): DeviceTierProfile {
  const maxTex = Number.isFinite(signals.maxTextureSize) ? signals.maxTextureSize : 4096;
  const cores =
    typeof signals.hardwareConcurrency === "number" && signals.hardwareConcurrency > 0
      ? signals.hardwareConcurrency
      : null;
  const ramGb =
    typeof signals.deviceMemoryGb === "number" && signals.deviceMemoryGb > 0
      ? signals.deviceMemoryGb
      : null;
  const renderer = (signals.rendererString ?? "").trim();

  // 1. Software rasterizer or sub-4K texture limit -> Lite
  if (renderer && SOFTWARE_RENDERER_PATTERN.test(renderer)) {
    return {
      tier: "lite",
      maxPixelRatio: 1.0,
      antialias: false,
      advisoryWarning:
        "Software GPU detected — Lite render mode active for smoother sky navigation.",
      reason: "software-renderer",
    };
  }

  if (maxTex < 4096) {
    return {
      tier: "lite",
      maxPixelRatio: 1.0,
      antialias: false,
      advisoryWarning:
        "Limited GPU texture capacity — Lite render mode active (recommended: mid-to-high-end device).",
      reason: "low-texture-limit",
    };
  }

  // 2. Low RAM (< 4 GB) or very low core count (< 4) on mobile/touch -> Lite
  if ((ramGb !== null && ramGb <= 2) || (ramGb !== null && ramGb < 4 && (cores ?? 8) <= 4)) {
    return {
      tier: "lite",
      maxPixelRatio: 1.0,
      antialias: false,
      advisoryWarning:
        "Low device memory detected — Lite 3D quality enabled to prevent browser crashes.",
      reason: "low-memory",
    };
  }

  if (cores !== null && cores <= 2) {
    return {
      tier: "lite",
      maxPixelRatio: 1.0,
      antialias: false,
      advisoryWarning:
        "Constrained CPU detected — Lite render mode active for smoother sky frame rate.",
      reason: "low-cpu",
    };
  }

  // 3. Mid-range (4 GB RAM or 4096px GPU texture cap on mobile) -> Balanced
  if (
    maxTex < 8192 ||
    (ramGb !== null && ramGb <= 4 && signals.isTouchDevice) ||
    signals.isWebGL2 === false
  ) {
    return {
      tier: "balanced",
      maxPixelRatio: 1.5,
      antialias: true,
      advisoryWarning: null,
      reason: "balanced-midrange",
    };
  }

  // 4. Mid-to-high-end phone or desktop GPU -> Full High Quality
  return {
    tier: "high",
    maxPixelRatio: 2.0,
    antialias: true,
    advisoryWarning: null,
    reason: "high-capability",
  };
}

/**
 * Probes live WebGL & browser hardware capabilities from an active WebGL context.
 */
export function probeWebGLDeviceTier(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null,
): DeviceTierProfile {
  let maxTextureSize = 8192;
  let rendererString: string | null = null;
  let isWebGL2 = true;

  if (gl) {
    try {
      const param = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      if (typeof param === "number" && Number.isFinite(param)) {
        maxTextureSize = param;
      }
      isWebGL2 =
        typeof WebGL2RenderingContext !== "undefined" &&
        gl instanceof WebGL2RenderingContext;
      const debugExt = gl.getExtension("WEBGL_debug_renderer_info");
      if (debugExt) {
        const unmasked = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
        if (typeof unmasked === "string") rendererString = unmasked;
      }
    } catch {
      // Fall back to safe defaults
    }
  }

  const nav =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & { deviceMemory?: number })
      : undefined;
  const isTouchDevice =
    typeof window !== "undefined" &&
    ((window.matchMedia?.("(pointer: coarse)")?.matches ?? false) ||
      (nav?.maxTouchPoints ?? 0) > 0);

  return classifyDeviceTier({
    maxTextureSize,
    hardwareConcurrency: nav?.hardwareConcurrency ?? null,
    deviceMemoryGb: typeof nav?.deviceMemory === "number" ? nav.deviceMemory : null,
    rendererString,
    isWebGL2,
    isTouchDevice,
  });
}
