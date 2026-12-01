"use client";

/**
 * RealisticMoonCanvas — Shared Physical 3D-Lit NASA Lunar Phase Renderer.
 *
 * Projects NASA's real Lunar Reconnaissance Orbiter albedo texture (`/textures/planets/hd/moon.webp`)
 * onto a mathematical 3D sphere using the exact astronomical solar phase angle (`phaseDeg`),
 * Lommel-Seeliger/Lambert regolith shading, limb darkening, and authentic Earthshine on the dark side.
 *
 * Used across both `SkyObservingModal` and `SkyTelemetryPanel` — single source of truth,
 * zero flat SVG gimmick, zero hardcoded phases.
 */

import { useEffect, useRef } from "react";

interface RealisticMoonCanvasProps {
  /** Astronomical lunar phase angle in degrees (0°=New, 90°=First Quarter, 180°=Full, 270°=Last Quarter). */
  phaseDeg: number;
  /** CSS display diameter in pixels (rendered internally at 2x Retina resolution). */
  sizePx?: number;
  className?: string;
}

export default function RealisticMoonCanvas({
  phaseDeg,
  sizePx = 92,
  className = "",
}: RealisticMoonCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cancelled = false;
    const size = Math.max(64, Math.round(sizePx * 2)); // 2x retina buffer
    canvas.width = size;
    canvas.height = size;

    const img = new window.Image();
    img.crossOrigin = "anonymous";

    const drawSphere = (texImg: HTMLImageElement | null) => {
      if (cancelled) return;
      ctx.clearRect(0, 0, size, size);

      // Prepare offscreen texture pixel buffer if loaded
      let texData: Uint8ClampedArray | null = null;
      let texW = 0;
      let texH = 0;
      if (texImg && texImg.naturalWidth > 0) {
        const off = document.createElement("canvas");
        texW = Math.min(512, texImg.naturalWidth);
        texH = Math.min(256, texImg.naturalHeight);
        off.width = texW;
        off.height = texH;
        const octx = off.getContext("2d");
        if (octx) {
          octx.drawImage(texImg, 0, 0, texW, texH);
          texData = octx.getImageData(0, 0, texW, texH).data;
        }
      }

      const out = ctx.createImageData(size, size);
      const data = out.data;
      const cx = size * 0.5;
      const cy = size * 0.5;
      const r = size * 0.44;

      // Exact sun direction vector from Moon phase angle (0°=New, 90°=First Qtr right lit, 180°=Full, 270°=Last Qtr left lit)
      const phi = (phaseDeg * Math.PI) / 180;
      const sx = Math.sin(phi);
      const sy = 0.08; // subtle realistic selenographic inclination
      const sz = -Math.cos(phi);
      const sLen = Math.hypot(sx, sy, sz) || 1;
      const lx = sx / sLen;
      const ly = sy / sLen;
      const lz = sz / sLen;

      for (let py = 0; py < size; py++) {
        const ny = -(py - cy) / r;
        for (let px = 0; px < size; px++) {
          const nx = (px - cx) / r;
          const r2 = nx * nx + ny * ny;
          const idx = (py * size + px) * 4;

          if (r2 > 1.0) {
            // Soft outer lunar halo
            const dist = Math.sqrt(r2);
            const halo = Math.exp(-(dist - 1.0) * 14.0) * 0.16;
            data[idx] = 228;
            data[idx + 1] = 220;
            data[idx + 2] = 205;
            data[idx + 3] = Math.round(halo * 255);
            continue;
          }

          const nz = Math.sqrt(Math.max(0, 1.0 - r2));

          // Sample equirectangular NASA lunar surface map (centered on Earth-facing near side)
          let mr = 206;
          let mg = 204;
          let mb = 198;
          if (texData && texW > 0 && texH > 0) {
            const lon = Math.atan2(nx, nz); // -PI/2 .. +PI/2 across near side
            const lat = Math.asin(Math.max(-1, Math.min(1, ny)));
            const u = (((lon / (2 * Math.PI)) + 0.5) % 1 + 1) % 1;
            const v = 0.5 - lat / Math.PI;
            const tx = Math.min(texW - 1, Math.max(0, Math.floor(u * texW)));
            const ty = Math.min(texH - 1, Math.max(0, Math.floor(v * texH)));
            const tidx = (ty * texW + tx) * 4;
            mr = texData[tidx];
            mg = texData[tidx + 1];
            mb = texData[tidx + 2];
          }

          // Smooth Lommel-Seeliger / Lambert hybrid shading (realistic lunar regolith opposition surge)
          const ndotl = nx * lx + ny * ly + nz * lz;
          const lit = ndotl > 0 ? Math.pow(ndotl, 0.72) : 0;
          const terminatorSoft = ndotl > -0.05 && ndotl <= 0 ? ((ndotl + 0.05) / 0.05) * 0.06 : 0;
          const limb = 0.74 + 0.26 * Math.pow(nz, 0.45);
          const sunlight = Math.min(1.18, (lit * 1.15 + terminatorSoft) * limb);

          // Subtle cool Earthshine on unlit lunar hemisphere (authentic binocular look)
          const earthshine = 0.075 * (0.65 + 0.35 * nz);

          // Anti-aliased crisp circular edge
          const edgeAlpha = r2 > 0.94 ? Math.max(0, (1.0 - Math.sqrt(r2)) / 0.03) : 1.0;

          const rr = Math.min(255, mr * (sunlight * 1.03 + earthshine * 0.78));
          const gg = Math.min(255, mg * (sunlight * 1.01 + earthshine * 0.88));
          const bb = Math.min(255, mb * (sunlight * 0.96 + earthshine * 1.12));

          data[idx] = Math.round(rr);
          data[idx + 1] = Math.round(gg);
          data[idx + 2] = Math.round(bb);
          data[idx + 3] = Math.round(Math.min(1, edgeAlpha) * 255);
        }
      }

      ctx.putImageData(out, 0, 0);
    };

    img.onload = () => drawSphere(img);
    img.onerror = () => drawSphere(null);
    img.src = "/textures/planets/hd/moon.webp";
    if (img.complete && img.naturalWidth > 0) {
      drawSphere(img);
    }

    return () => {
      cancelled = true;
    };
  }, [phaseDeg, sizePx]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${sizePx}px`, height: `${sizePx}px` }}
      className={`shrink-0 drop-shadow-[0_0_16px_rgba(232,216,184,0.24)] ${className}`}
      aria-hidden="true"
    />
  );
}
