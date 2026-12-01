"use client";

/**
 * SkyHudFrame — True-Transparency Pixel-Exact Chamfered Aerospace HUD Container.
 *
 * Renders a razor-sharp 1px hollow 45° beveled border via CSS `polygon(evenodd, ...)`
 * overlaid over a pure translucent deep-space glass interior — ZERO color bleed into
 * the glass interior and ZERO aspect-ratio distortion at any width or height.
 *
 * Palette: NASA / SpaceX Crew Dragon Aerospace Flight-Deck
 *  - Pure deep-space obsidian optical glass (`bg-[#030917]/30 backdrop-blur-md`)
 *  - Titanium-Silver & Arctic Sky-Cyan (`#38bdf8`) metallic hairline border
 *  - Precision corner accent bars & optional stepped center telemetry notches
 */

import type { ReactNode } from "react";

interface SkyHudFrameProps {
  children: ReactNode;
  /** Bevel corner cut size in px (default 10 for bars, 14 for popovers/panels). */
  chamferPx?: number;
  /** Subtle aerospace telemetry tone: default titanium-ice, cyan for highlight, emerald for live Gyro. */
  tone?: "default" | "cyan" | "emerald";
  /** Optional subtle stepped aerospace notch line on top/bottom edges. */
  accentNotches?: boolean;
  /** Interior glass density: sheer (floating HUD bars) vs frosted (popovers/drawers). */
  density?: "sheer" | "frosted";
  className?: string;
}

export default function SkyHudFrame({
  children,
  chamferPx = 10,
  tone = "default",
  accentNotches = false,
  density = "sheer",
  className = "",
}: SkyHudFrameProps) {
  const c = chamferPx;
  const ci = (c + 0.42).toFixed(2); // exact 1px normal inset along 45° bevel (sqrt(2)-1 ≈ 0.414)

  const fillClipPath = `polygon(${c}px 0%, calc(100% - ${c}px) 0%, 100% ${c}px, 100% calc(100% - ${c}px), calc(100% - ${c}px) 100%, ${c}px 100%, 0% calc(100% - ${c}px), 0% ${c}px)`;

  // Hollow 1px evenodd ring: exact 45° bevels, 100% transparent interior (zero bleed!)
  const borderRingClipPath = `polygon(evenodd, ${c}px 0%, calc(100% - ${c}px) 0%, 100% ${c}px, 100% calc(100% - ${c}px), calc(100% - ${c}px) 100%, ${c}px 100%, 0% calc(100% - ${c}px), 0% ${c}px, ${c}px 0%, ${ci}px 1px, 1px ${ci}px, 1px calc(100% - ${ci}px), ${ci}px calc(100% - 1px), calc(100% - ${ci}px) calc(100% - 1px), calc(100% - 1px) calc(100% - ${ci}px), calc(100% - 1px) ${ci}px, calc(100% - ${ci}px) 1px, ${ci}px 1px)`;

  const borderGradient =
    tone === "emerald"
      ? "linear-gradient(135deg, rgba(110,231,183,0.68), rgba(16,185,129,0.28) 50%, rgba(110,231,183,0.58))"
      : tone === "cyan"
        ? "linear-gradient(135deg, rgba(186,230,253,0.62), rgba(56,189,248,0.28) 50%, rgba(125,211,252,0.56))"
        : "linear-gradient(135deg, rgba(226,232,240,0.44), rgba(56,189,248,0.20) 50%, rgba(186,230,253,0.42))";

  const accentHex =
    tone === "emerald"
      ? "#34d399"
      : tone === "cyan"
        ? "#38bdf8"
        : "#7dd3fc";

  const bgClass =
    density === "frosted"
      ? "bg-[#030917]/68 backdrop-blur-2xl"
      : "bg-[#030917]/28 backdrop-blur-md";

  return (
    <div className={`relative ${className}`}>
      {/* Pure Translucent Deep-Space Glass Interior */}
      <div
        style={{ clipPath: fillClipPath }}
        className={`relative flex h-full w-full items-center ${bgClass}`}
      >
        {/* Subtle Precision Aerospace Edge Accent Bars */}
        <span
          aria-hidden="true"
          style={{ background: accentHex }}
          className="pointer-events-none absolute top-0 left-3.5 h-[1.5px] w-5 opacity-80"
        />
        <span
          aria-hidden="true"
          style={{ background: accentHex }}
          className="pointer-events-none absolute right-3.5 bottom-0 h-[1.5px] w-5 opacity-80"
        />

        {accentNotches && (
          <>
            <span
              aria-hidden="true"
              style={{
                background: `linear-gradient(90deg, transparent, ${accentHex}, transparent)`,
              }}
              className="pointer-events-none absolute top-0 left-1/2 h-[1.5px] w-20 -translate-x-1/2 opacity-85"
            />
            <span
              aria-hidden="true"
              style={{
                background: "linear-gradient(90deg, transparent, rgba(125,211,252,0.55), transparent)",
              }}
              className="pointer-events-none absolute bottom-0 left-1/2 h-[1.5px] w-24 -translate-x-1/2 opacity-75"
            />
          </>
        )}

        {children}
      </div>

      {/* Hollow 1px Metallic Hairline Border Overlay (Zero Interior Fill!) */}
      <div
        aria-hidden="true"
        style={{
          clipPath: borderRingClipPath,
          background: borderGradient,
        }}
        className="pointer-events-none absolute inset-0"
      />
    </div>
  );
}
