"use client";

import { useEffect, useRef, useState } from "react";
import { earthSunDirection } from "@/lib/astronomy/earthLighting";

interface MenuEarthProps {
  /** Observer latitude in degrees (locks visible globe face onto user's country) */
  observerLatDeg?: number;
  /** Observer longitude in degrees (locks visible globe face onto user's country) */
  observerLonDeg?: number;
  /** False on Landing (sweeping lower horizon); True on Home (elevated symmetrical orbital globe) */
  inMenu?: boolean;
  /** Fires immediately after the first real HD WebGL frame is drawn (synchronizes Splash -> Landing) */
  onSceneReady?: () => void;
}

interface BumantaraBootBridge {
  onSceneReady?: () => void;
}

type DecodedTextureSource = ImageBitmap | HTMLImageElement | HTMLCanvasElement;

const MENU_TRANSITION_MS = 680;
const SPLASH_REVEAL_MS = 640;

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vNdc;
void main() {
  vNdc = aPos;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;

varying vec2 vNdc;

uniform vec2 uResolution;
uniform vec3 uSunEcef;
uniform mat3 uViewToEcef;
uniform vec3 uSphereCenter;
uniform float uSphereRadius;
uniform float uCloudShift;
uniform float uSkyDrift;
uniform float uMenuMix;
uniform float uReveal;
uniform float uNightIs8k;

uniform sampler2D uDayTex;
uniform sampler2D uNightTex;
uniform sampler2D uCloudTex;
uniform sampler2D uWaterTex;
uniform sampler2D uMilkyWayTex;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

// Ultra-fine sub-pixel pinpoint accent stars (keeps real 8K ESO stars dominant, zero noisy speckles)
vec3 pinpointStarAccents(vec2 uv, float aspect) {
  vec2 scaled = vec2(uv.x * aspect, uv.y) * 58.0;
  vec2 cell = floor(scaled);
  vec2 f = fract(scaled) - 0.5;
  float rnd = hash21(cell);
  if (rnd < 0.982) return vec3(0.0);
  vec2 jitter = vec2(hash21(cell + 3.1) - 0.5, hash21(cell + 11.7) - 0.5) * 0.62;
  float d = length(f - jitter);
  float r = mix(0.016, 0.036, fract(rnd * 41.3));
  float core = exp(-pow(d / max(r, 0.001), 2.0) * 5.4);
  vec3 tint = mix(vec3(0.76, 0.88, 1.0), vec3(1.0, 0.92, 0.78), fract(rnd * 23.7));
  return tint * core * mix(0.18, 0.62, fract(rnd * 73.1));
}

vec3 deepMilkyWaySky(vec3 rayDir, vec2 screenUv, float aspect) {
  // Aim the true 8K ESO Galactic Equator diagonally so the luminous Sagittarius Core
  // gracefully frames the upper-right sky instead of clashing behind the centered title
  float cp = 0.9854;
  float sp = 0.1702;
  vec3 pitched = vec3(
    rayDir.x,
    rayDir.y * cp - rayDir.z * sp,
    rayDir.y * sp + rayDir.z * cp
  );

  float cr = 0.9613;
  float sr = 0.2756;
  vec3 gal = vec3(
    pitched.x * cr - pitched.y * sr,
    pitched.x * sr + pitched.y * cr,
    pitched.z
  );

  float u = fract(atan(gal.x, gal.z) / 6.28318530718 + 0.422 + uSkyDrift);
  float v = clamp(0.5 - asin(clamp(gal.y, -1.0, 1.0)) / 3.14159265359, 0.01, 0.99);

  // Linearized 8K ESO Milky Way panorama with true astrophotography shadow floor (zero purple slop)
  vec3 mwRaw = pow(max(texture2D(uMilkyWayTex, vec2(u, v)).rgb, 0.0), vec3(2.2));
  vec3 mwClean = max(mwRaw - vec3(0.00055, 0.00060, 0.00075), 0.0);

  float luma = dot(mwClean, vec3(0.2126, 0.7152, 0.0722));
  // Preserve dark interstellar dust rifts while keeping star clouds calm and cinematic
  float dustPreservation = smoothstep(0.0008, 0.065, luma);
  vec3 galactic = pow(mwClean, vec3(0.92)) * (0.34 + 0.78 * dustPreservation) * vec3(1.01, 0.985, 1.03);

  // Invisible soft Gaussian radial vignette behind the Landing brand & subtitle block
  // so Fauna Thin typography lifts cleanly without clashing against bright star clouds
  vec2 titleDelta = vec2(vNdc.x / 0.68, (vNdc.y - 0.50) / 0.46);
  float titleVignette = 1.0 - 0.62 * exp(-dot(titleDelta, titleDelta) * 1.25) * (1.0 - uMenuMix);

  // Subtle calm dim when Home UI is open so header chrome stays razor-legible
  float skyPresence = mix(1.0, 0.78, uMenuMix) * mix(0.76, 1.0, uReveal);
  vec3 baseVoid = vec3(0.0003, 0.0007, 0.0018);
  vec3 stars = pinpointStarAccents(screenUv, aspect) * mix(0.85, 0.65, uMenuMix);

  return baseVoid + (galactic * 0.96 + stars) * skyPresence * titleVignette;
}

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 viewToEcef(vec3 v) {
  return normalize(uViewToEcef * v);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float fovScale = 0.36;
  vec3 rayDir = normalize(vec3(vNdc.x * aspect * fovScale, vNdc.y * fovScale, 1.0));

  vec3 sphereCenter = uSphereCenter;
  float R = uSphereRadius;

  float b = -dot(rayDir, sphereCenter);
  float c = dot(sphereCenter, sphereCenter) - R * R;
  float disc = b * b - c;
  float closestDist = sqrt(max(0.0, c - b * b));

  vec3 sunDir = normalize(uSunEcef);
  vec3 rayEcef = viewToEcef(rayDir);
  float raySunDot = dot(rayEcef, sunDir);

  vec2 screenUv = vNdc * 0.5 + 0.5;
  vec3 spaceCol = deepMilkyWaySky(rayDir, screenUv, aspect);

  // Photographic two-layer Rayleigh atmospheric glow above Earth's curved horizon
  float altFrac = max(0.0, (closestDist - R) / R);
  float innerShell = (b > 0.0) ? exp(-altFrac / 0.0105) * smoothstep(0.058, 0.0, altFrac) : 0.0;
  float outerShell = (b > 0.0) ? exp(-altFrac / 0.036) * smoothstep(0.155, 0.0, altFrac) : 0.0;

  vec3 closestView = rayDir * max(0.0, b) - sphereCenter;
  vec3 limbEcef = viewToEcef(normalize(closestView));
  float limbSun = dot(limbEcef, sunDir);
  float limbDay = smoothstep(-0.14, 0.26, limbSun);
  float limbTwilight = exp(-pow((limbSun + 0.01) / 0.14, 2.0));

  // Luminous pale-ice-cyan troposphere on day limb; whisper-thin midnight sapphire airglow on night limb
  vec3 tropoDay = vec3(0.42, 0.78, 1.0) * 1.46;
  vec3 tropoNight = vec3(0.011, 0.036, 0.102);
  vec3 tropoSunset = vec3(1.0, 0.52, 0.18) * 1.12;

  vec3 stratoDay = vec3(0.10, 0.34, 0.88) * 0.62;
  vec3 stratoNight = vec3(0.0022, 0.0075, 0.024);

  vec3 atmoHalo =
    ((mix(tropoNight, tropoDay, limbDay) + tropoSunset * limbTwilight) * innerShell * mix(0.62, 0.86, limbDay) +
     (mix(stratoNight, stratoDay, limbDay) + vec3(0.95, 0.40, 0.12) * limbTwilight * 0.40) * outerShell * mix(0.38, 0.52, limbDay)) *
    mix(0.65, 1.0, uReveal);

  // Real-time orbital sunrise/sunset corona flare when the Sun sits near the horizon
  float sunLimbVis = smoothstep(-0.02 * R, 0.025 * R, closestDist - R);
  float sunFlare =
    (pow(max(0.0, raySunDot), 340.0) * 2.4 +
     pow(max(0.0, raySunDot), 42.0) * 0.46 +
     pow(max(0.0, raySunDot), 9.0) * 0.10) * sunLimbVis * mix(0.5, 1.0, uReveal);
  vec3 sunBloom = vec3(0.98, 0.88, 0.68) * sunFlare;

  if (disc < 0.0) {
    vec3 skyLinear = spaceCol * (1.0 - clamp(innerShell * 0.94, 0.0, 0.88)) + atmoHalo + sunBloom;
    vec3 skySrgb = pow(acesToneMap(skyLinear * 1.06), vec3(1.0 / 2.2));
    gl_FragColor = vec4(skySrgb, 1.0);
    return;
  }

  float tHit = -b - sqrt(disc);
  vec3 hitView = rayDir * tHit;
  vec3 nView = (hitView - sphereCenter) / R;
  vec3 pEcef = viewToEcef(nView);

  float lat = asin(clamp(pEcef.z, -1.0, 1.0));
  float lon = atan(pEcef.y, pEcef.x);
  float u = lon / 6.28318530718 + 0.5;
  float v = clamp(0.5 - lat / 3.14159265359, 0.001, 0.999);
  vec2 uv = vec2(u, v);
  vec2 cloudUv = vec2(u - uCloudShift, v);

  // Progressive 2K -> 8K NASA Blue Marble Day & Black Marble Night + 4K MODIS Clouds + 5.4K Water Mask
  vec3 dayLinear = pow(max(texture2D(uDayTex, uv).rgb, 0.0), vec3(2.2));
  // Calibrate dark floor automatically between Phase 1 (earth_night.jpg) and Phase 2 (earth_night_8k.webp)
  vec3 nightTex = texture2D(uNightTex, uv).rgb;
  vec3 nightFloor = mix(vec3(0.004, 0.004, 0.006), vec3(0.088, 0.095, 0.118), uNightIs8k);
  float nightDiv = mix(0.99, 0.89, uNightIs8k);
  vec3 nightClean = max(nightTex - nightFloor, 0.0) / nightDiv;
  vec3 nightLinear = pow(nightClean, vec3(mix(2.2, 2.05, uNightIs8k)));

  float cloudRaw = texture2D(uCloudTex, cloudUv).r;
  float water = smoothstep(0.32, 0.62, texture2D(uWaterTex, uv).r);
  float land = 1.0 - water;

  // Delicate wispy 4K cloud density so continents, archipelagos & coastlines remain razor-sharp
  float cloud = smoothstep(0.20, 0.92, cloudRaw);

  // Local East/North tangent frame for volumetric cloud relief, shadows & subtle terrain relief
  vec3 eastEcef = normalize(vec3(-pEcef.y, pEcef.x, 0.0));
  vec3 northEcef = cross(pEcef, eastEcef);
  vec2 sunTangent = vec2(dot(sunDir, eastEcef), -dot(sunDir, northEcef));

  float cloudSun = smoothstep(0.20, 0.92, texture2D(uCloudTex, cloudUv + sunTangent * 0.0012).r);
  float cloudRelief = clamp(1.0 + (cloud - cloudSun) * 1.40, 0.72, 1.24);
  float cloudShadowSample = smoothstep(0.20, 0.92, texture2D(uCloudTex, cloudUv - sunTangent * 0.0018).r);

  // Subtle continental micro-relief derived from 8K surface contrast near low sun angles
  float dayLuma = dot(dayLinear, vec3(0.299, 0.587, 0.114));
  float dayLumaSun = dot(
    pow(max(texture2D(uDayTex, uv + sunTangent * 0.00045).rgb, 0.0), vec3(2.2)),
    vec3(0.299, 0.587, 0.114)
  );
  float sunDot = dot(pEcef, sunDir);
  float terrainMicro = 1.0 + clamp((dayLuma - dayLumaSun) * 2.2, -0.14, 0.16) * land * smoothstep(0.45, 0.02, abs(sunDot));

  float dayMask = smoothstep(-0.11, 0.15, sunDot);
  float nightMask = 1.0 - smoothstep(-0.08, 0.055, sunDot);
  float twilight = exp(-pow((sunDot - 0.01) / 0.075, 2.0));
  float diffuse = pow(max(0.0, sunDot), 0.85);

  // Deep photographic orbital navy oceans + rich crisp 8K land tones
  vec3 oceanDeep = vec3(0.0020, 0.014, 0.055);
  vec3 oceanShelf = vec3(0.008, 0.052, 0.162);
  vec3 oceanCol = mix(oceanDeep, oceanShelf, clamp(dayLinear.b * 2.1, 0.0, 1.0));
  vec3 landCol = dayLinear * vec3(1.05, 1.07, 0.98) * 1.18 * terrainMicro;
  vec3 surfaceAlbedo = mix(landCol, oceanCol, water);

  float cloudShadow = 1.0 - cloudShadowSample * 0.34 * dayMask;

  // Physical dual-lobe ocean specular sun glint + Schlick Fresnel
  vec3 viewDirEcef = viewToEcef(-rayDir);
  vec3 halfVec = normalize(sunDir + viewDirEcef);
  float ndoth = max(0.0, dot(pEcef, halfVec));
  float ndotv = max(0.0, dot(nView, -rayDir));
  float fresnel = 0.03 + 0.97 * pow(1.0 - ndotv, 5.0);
  float glint = (pow(ndoth, 135.0) * 1.50 + pow(ndoth, 18.0) * (0.15 + 0.38 * fresnel))
    * water * smoothstep(-0.02, 0.18, sunDot) * cloudShadow;

  vec3 daySurface = (surfaceAlbedo * (0.04 + diffuse * 1.28) * cloudShadow + vec3(1.0, 0.96, 0.88) * glint) * dayMask;
  daySurface += vec3(1.0, 0.42, 0.14) * twilight * (0.24 * land + 0.16 * water) * cloudShadow;

  // Wispy volumetric 4K cloud layer
  vec3 dayCloud = vec3(0.95, 0.975, 1.0) * clamp(diffuse * 1.20, 0.08, 1.0) * cloudRelief;
  vec3 sunsetCloud = vec3(1.0, 0.48, 0.20) * twilight * 0.65;
  vec3 nightCloud = vec3(0.00045, 0.0010, 0.0026);
  vec3 cloudCol = mix(nightCloud, dayCloud, dayMask) + sunsetCloud;
  float cloudAlpha = cloud * mix(0.12, 0.52, dayMask);

  // Razor-sharp NASA Black Marble molten-gold metropolitan filaments popping over dark velvet night
  float cloudOcclusion = 1.0 - cloud * 0.44;
  vec3 cityLights = pow(nightLinear, vec3(mix(0.82, 0.76, uNightIs8k)))
    * vec3(2.08, 1.38, 0.56) * mix(4.2, 4.9, uNightIs8k) * nightMask * cloudOcclusion;

  // True ISS midnight obsidian ocean + whisper-subtle dark charcoal-indigo coastline silhouette
  vec3 nightAmbient = mix(vec3(0.00018, 0.00052, 0.0017), vec3(0.00085, 0.00155, 0.0034), land) * nightMask;

  vec3 earthLinear = mix(daySurface + nightAmbient, cloudCol, cloudAlpha) + cityLights;

  // Wide photographic atmospheric perspective across distant curved horizon (day & terminator only)
  float grazing = 1.0 - ndotv;
  float dayHaze = pow(grazing, 2.45) * smoothstep(-0.08, 0.28, sunDot);
  vec3 dayScatter = mix(vec3(0.12, 0.42, 0.95), vec3(0.62, 0.86, 1.0), pow(grazing, 1.9));
  dayScatter = mix(dayScatter, vec3(1.0, 0.54, 0.22), twilight * 0.48);
  earthLinear = mix(earthLinear, dayScatter * 1.18, clamp(dayHaze * 0.80, 0.0, 0.88));

  // Delicate razor-edge night airglow hugging ONLY the outer orbital limb (zero blue wash over night continents)
  float nightHaze = pow(grazing, 5.4) * nightMask;
  earthLinear = mix(earthLinear, vec3(0.014, 0.046, 0.125), clamp(nightHaze * 0.40, 0.0, 0.36));

  // Gentle lower fade so bottom navigation cards and prompt sit with effortless contrast
  float bottomFade = smoothstep(-1.05, -0.32, vNdc.y);
  earthLinear *= mix(0.42, 1.0, bottomFade * (1.0 - uMenuMix * 0.10) + uMenuMix * 0.10);
  earthLinear *= mix(0.82, 1.0, uReveal);

  vec3 finalSrgb = pow(acesToneMap(earthLinear * 1.06), vec3(1.0 / 2.2));
  gl_FragColor = vec4(finalSrgb, 1.0);
}
`;

function compileShader(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  type: number,
  src: string,
): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

interface CachedHomeSnapshot {
  dataUrl: string;
  inMenu: boolean;
}

const SNAPSHOT_STORAGE_KEY = "bumantara:home-snapshot-v1";
const phase1BlobCache = new Map<string, Blob>();
let memoryHomeSnapshot: CachedHomeSnapshot | null = null;

function readCachedHomeSnapshot(): CachedHomeSnapshot | null {
  if (memoryHomeSnapshot) return memoryHomeSnapshot;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedHomeSnapshot>;
    if (typeof parsed.dataUrl === "string" && parsed.dataUrl.startsWith("data:image/")) {
      memoryHomeSnapshot = {
        dataUrl: parsed.dataUrl,
        inMenu: Boolean(parsed.inMenu),
      };
      return memoryHomeSnapshot;
    }
  } catch {
    // Ignore storage access errors in restricted WebViews
  }
  return null;
}

function writeCachedHomeSnapshot(snapshot: CachedHomeSnapshot): void {
  memoryHomeSnapshot = snapshot;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Session storage quota is optional; in-memory snapshot remains active
  }
}

/**
 * Decodes texture off the main thread via createImageBitmap when available,
 * reusing cached compressed blobs for bundled Phase-1 textures so returning to Home
 * skips all asset bridge fetches and decodes in a fraction of the time.
 */
async function loadDecodedTexture(
  src: string,
  maxDim: number,
  cacheCompressedBlob = false,
): Promise<{ source: DecodedTextureSource; close?: () => void }> {
  if (typeof window !== "undefined" && typeof window.createImageBitmap === "function") {
    try {
      let blob = cacheCompressedBlob ? phase1BlobCache.get(src) : undefined;
      if (!blob) {
        const res = await fetch(src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        blob = await res.blob();
        if (cacheCompressedBlob) {
          phase1BlobCache.set(src, blob);
        }
      }
      const fullBitmap = await window.createImageBitmap(blob);
      if (fullBitmap.width <= maxDim && fullBitmap.height <= maxDim) {
        return { source: fullBitmap, close: () => fullBitmap.close() };
      }
      const scale = Math.min(maxDim / fullBitmap.width, maxDim / fullBitmap.height);
      const targetW = Math.max(1, Math.round(fullBitmap.width * scale));
      const targetH = Math.max(1, Math.round(fullBitmap.height * scale));
      fullBitmap.close();
      const resized = await window.createImageBitmap(blob, {
        resizeWidth: targetW,
        resizeHeight: targetH,
        resizeQuality: "high",
      });
      return { source: resized, close: () => resized.close() };
    } catch {
      // Fall back to standard HTMLImageElement below
    }
  }

  const img = await loadImageElement(src);
  if (img.width <= maxDim && img.height <= maxDim) {
    return { source: img };
  }
  const scale = Math.min(maxDim / img.width, maxDim / img.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { source: canvas };
  }
  return { source: img };
}

function isPowerOfTwo(v: number): boolean {
  return (v & (v - 1)) === 0 && v > 0;
}

function createGlTexture(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  src: DecodedTextureSource,
  isWebGL2: boolean,
  singleChannel: boolean,
  anisoExt: EXT_texture_filter_anisotropic | null,
  maxAniso: number,
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);

  if (isWebGL2 && singleChannel) {
    const gl2 = gl as WebGL2RenderingContext;
    gl2.texImage2D(gl2.TEXTURE_2D, 0, gl2.R8, gl2.RED, gl2.UNSIGNED_BYTE, src);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }

  const canMipAndRepeat =
    isWebGL2 || (isPowerOfTwo(src.width) && isPowerOfTwo(src.height));
  if (canMipAndRepeat) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (anisoExt && maxAniso > 1) {
      gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
    }
  } else {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
  return tex;
}

function shortestAngleDiffDeg(fromDeg: number, toDeg: number): number {
  let diff = ((toDeg - fromDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

/** Matches CSS cubic-bezier(0.22, 1, 0.36, 1) feel for silky synchronized camera motion */
function easeOutPrestige(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3.6);
}

function computeHitNormal(
  ndcX: number,
  ndcY: number,
  aspect: number,
  ox: number,
  oy: number,
  oz: number,
  R: number,
): [number, number, number] {
  const fov = 0.36;
  const rx = ndcX * aspect * fov;
  const ry = ndcY * fov;
  const rl = Math.hypot(rx, ry, 1);
  const dx = rx / rl;
  const dy = ry / rl;
  const dz = 1 / rl;
  const b = -(dx * ox + dy * oy + dz * oz);
  const c = ox * ox + oy * oy + oz * oz - R * R;
  const disc = Math.max(0, b * b - c);
  const t = -b - Math.sqrt(disc);
  const nx = (dx * t - ox) / R;
  const ny = (dy * t - oy) / R;
  const nz = (dz * t - oz) / R;
  const nl = Math.hypot(nx, ny, nz) || 1;
  return [nx / nl, ny / nl, nz / nl];
}

function buildViewToEcefMat3(
  nFocus: [number, number, number],
  latDeg: number,
  lonDeg: number,
  out: Float32Array,
): void {
  const vU = nFocus;
  let ex = -vU[2];
  let ez = vU[0];
  const el = Math.hypot(ex, ez) || 1;
  ex /= el;
  ez /= el;
  const vE: [number, number, number] = [ex, 0, ez];

  const vN: [number, number, number] = [
    vE[1] * vU[2] - vE[2] * vU[1],
    vE[2] * vU[0] - vE[0] * vU[2],
    vE[0] * vU[1] - vE[1] * vU[0],
  ];

  const lat = (Math.max(-72, Math.min(72, latDeg)) * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cl = Math.cos(lat);
  const sl = Math.sin(lat);
  const co = Math.cos(lon);
  const so = Math.sin(lon);

  const E0 = [-so, co, 0];
  const N0 = [-sl * co, -sl * so, cl];
  const U0 = [cl * co, cl * so, sl];

  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 3; row++) {
      out[col * 3 + row] =
        vE[col] * E0[row] + vN[col] * N0[row] + vU[col] * U0[row];
    }
  }
}

export default function MenuEarth({
  observerLatDeg = -6.2088,
  observerLonDeg = 106.8456,
  inMenu = false,
  onSceneReady,
}: MenuEarthProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [backdropHidden, setBackdropHidden] = useState(false);
  // Instant Frame-0 backdrop snapshot when returning to Home from another menu (0ms black flash!)
  const [backdropUrl] = useState<string | null>(() => readCachedHomeSnapshot()?.dataUrl ?? null);

  useEffect(() => {
    if (!ready || !backdropUrl) return;
    const t = window.setTimeout(() => setBackdropHidden(true), 240);
    return () => window.clearTimeout(t);
  }, [ready, backdropUrl]);

  const propsRef = useRef({ observerLatDeg, observerLonDeg, inMenu, onSceneReady });
  useEffect(() => {
    propsRef.current = { observerLatDeg, observerLonDeg, inMenu, onSceneReady };
  }, [observerLatDeg, observerLonDeg, inMenu, onSceneReady]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const opts: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    };
    const gl = canvas.getContext("webgl2", opts) || canvas.getContext("webgl", opts);
    if (!gl) return;

    const isWebGL2 =
      typeof WebGL2RenderingContext !== "undefined" &&
      gl instanceof WebGL2RenderingContext;
    const gpuMaxTex = (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 4096;
    const deviceMemGb =
      typeof navigator !== "undefined"
        ? ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 6)
        : 6;
    // Full native 8K on modern GPUs (>=6 GB RAM & >=8192 MAX_TEXTURE_SIZE); crisp 4K on lower-RAM GPUs
    const colorMaxDim = gpuMaxTex >= 8192 && deviceMemGb >= 6 ? 8192 : Math.min(gpuMaxTex, 4096);
    const maskMaxDim = Math.min(gpuMaxTex, 5400);

    const anisoExt =
      gl.getExtension("EXT_texture_filter_anisotropic") ||
      gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
    const maxAniso = anisoExt
      ? Math.min(8, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1)
      : 1;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "uResolution");
    const uSunEcef = gl.getUniformLocation(prog, "uSunEcef");
    const uViewToEcef = gl.getUniformLocation(prog, "uViewToEcef");
    const uSphereCenter = gl.getUniformLocation(prog, "uSphereCenter");
    const uSphereRadius = gl.getUniformLocation(prog, "uSphereRadius");
    const uCloudShift = gl.getUniformLocation(prog, "uCloudShift");
    const uSkyDrift = gl.getUniformLocation(prog, "uSkyDrift");
    const uMenuMix = gl.getUniformLocation(prog, "uMenuMix");
    const uReveal = gl.getUniformLocation(prog, "uReveal");
    const uNightIs8k = gl.getUniformLocation(prog, "uNightIs8k");

    gl.uniform1i(gl.getUniformLocation(prog, "uDayTex"), 0);
    gl.uniform1i(gl.getUniformLocation(prog, "uNightTex"), 1);
    gl.uniform1i(gl.getUniformLocation(prog, "uCloudTex"), 2);
    gl.uniform1i(gl.getUniformLocation(prog, "uWaterTex"), 3);
    gl.uniform1i(gl.getUniformLocation(prog, "uMilkyWayTex"), 4);

    let disposed = false;
    const texSlots: (WebGLTexture | null)[] = [null, null, null, null, null];
    // Both earth_night_4k.webp and earth_night_8k.webp share the exact same 8K Black Marble master floor
    const nightIs8k = 1;
    let forceRedraw = false;
    let rafId = 0;
    let upgradeTimer = 0;
    let cleanupAssetsReady: (() => void) | null = null;
    let lastDrawMs = 0;
    const launchEpochMs = Date.now();
    const mat3Buf = new Float32Array(9);

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let menuMix = propsRef.current.inMenu ? 1 : 0;
    let lastTargetMenu = menuMix;
    let transFrom = menuMix;
    let transStartMs = 0;
    let revealStartMs = 0;
    // Skip artificial 640ms dark reveal when returning to Home (matches cached snapshot pixel-for-pixel)
    const skipInitialReveal = Boolean(readCachedHomeSnapshot()) || propsRef.current.inMenu;
    let lastSnapshotInMenu: boolean | null = null;
    let lastSnapshotCaptureMs = 0;
    let curLat = propsRef.current.observerLatDeg;
    let curLon = propsRef.current.observerLonDeg;

    const syncSize = () => {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
        forceRedraw = true;
      }
    };

    const uploadSlot = (
      slotIndex: number,
      src: DecodedTextureSource,
      singleChannel: boolean,
    ) => {
      gl.activeTexture(gl.TEXTURE0 + slotIndex);
      const nextTex = createGlTexture(
        gl,
        src,
        isWebGL2,
        singleChannel,
        anisoExt,
        maxAniso,
      );
      if (nextTex) {
        const prev = texSlots[slotIndex];
        texSlots[slotIndex] = nextTex;
        if (prev) gl.deleteTexture(prev);
        forceRedraw = true;
      }
    };

    syncSize();
    window.addEventListener("resize", syncSize);

    // PHASE 1 (Instant Crisp 4K Boot): Cached compressed blobs skip bridge fetches on return to Home
    const bootMaxDim = Math.min(gpuMaxTex, 4096);
    void Promise.all([
      loadDecodedTexture("/textures/planets/earth_day_4k.webp", bootMaxDim, true),
      loadDecodedTexture("/textures/planets/earth_night_4k.webp", bootMaxDim, true),
      loadDecodedTexture("/textures/planets/earth_clouds_4k.webp", bootMaxDim, true),
      loadDecodedTexture("/textures/planets/earth_water_mask.png", maskMaxDim, true),
      loadDecodedTexture("/textures/milkyway_4k.webp", bootMaxDim, true),
    ])
      .then((fastLoaded) => {
        if (disposed) {
          fastLoaded.forEach((item) => item.close?.());
          return;
        }

        const singleChannelFlags = [false, false, true, true, false];
        for (let i = 0; i < fastLoaded.length; i++) {
          uploadSlot(i, fastLoaded[i].source, singleChannelFlags[i]);
          fastLoaded[i].close?.();
        }

        revealStartMs = performance.now();

        const renderFrame = (nowPerf: number) => {
          if (disposed) return;
          rafId = requestAnimationFrame(renderFrame);
          if (document.hidden) return;

          const targetMenu = propsRef.current.inMenu ? 1 : 0;
          if (targetMenu !== lastTargetMenu) {
            lastTargetMenu = targetMenu;
            if (reducedMotion) {
              menuMix = targetMenu;
              transStartMs = 0;
            } else {
              transFrom = menuMix;
              transStartMs = nowPerf;
            }
          }

          let menuAnimating = false;
          if (transStartMs > 0) {
            const p = (nowPerf - transStartMs) / MENU_TRANSITION_MS;
            if (p >= 1) {
              menuMix = targetMenu;
              transStartMs = 0;
            } else {
              menuMix = transFrom + (targetMenu - transFrom) * easeOutPrestige(p);
              menuAnimating = true;
            }
          }

          const revealRaw =
            reducedMotion || skipInitialReveal
              ? 1
              : Math.min(1, Math.max(0, (nowPerf - revealStartMs) / SPLASH_REVEAL_MS));
          const reveal = easeOutPrestige(revealRaw);
          const revealAnimating = revealRaw < 1;

          const dLat = propsRef.current.observerLatDeg - curLat;
          const dLon = shortestAngleDiffDeg(curLon, propsRef.current.observerLonDeg);
          const geoAnimating = Math.abs(dLat) > 0.03 || Math.abs(dLon) > 0.03;

          if (
            !forceRedraw &&
            !menuAnimating &&
            !revealAnimating &&
            !geoAnimating &&
            nowPerf - lastDrawMs < 55
          ) {
            return;
          }
          forceRedraw = false;

          const dtSec =
            lastDrawMs > 0 ? Math.min(0.08, (nowPerf - lastDrawMs) / 1000) : 0.016;
          lastDrawMs = nowPerf;

          const geoDamp = 1 - Math.exp(-dtSec * 5.2);
          curLat += dLat * geoDamp;
          curLon = ((((curLon + dLon * geoDamp + 180) % 360) + 360) % 360) - 180;

          syncSize();
          const aspect = canvas.width / Math.max(canvas.height, 1);

          // Photographic ~60° continent span:
          // Landing (menuMix=0): sweeping horizon at 46% crest (top 54% open for 8K Milky Way + elevated brand)
          // Home    (menuMix=1): rises ~1 cm higher to 81.5% crest directly framing the 4 Quiet Prestige cards
          const ox = 0.0;
          const oy = -1.03 + (-0.74 - -1.03) * menuMix;
          const oz = 1.05 + (1.26 - 1.05) * menuMix;
          const R = 1.0;

          // Center user's country inside the open unobstructed window above the 4 navigation cards
          const focusX = 0.0;
          const focusY = -0.46 + (0.14 - -0.46) * menuMix;
          const nFocus = computeHitNormal(focusX, focusY, aspect, ox, oy, oz, R);

          const nowUtc = new Date();
          const elapsedSec = (nowUtc.getTime() - launchEpochMs) / 1000;
          const breathLon = Math.sin(elapsedSec * 0.11) * 0.95;
          const breathLat = Math.cos(elapsedSec * 0.075) * 0.38;

          buildViewToEcefMat3(
            nFocus,
            curLat + breathLat,
            curLon + breathLon,
            mat3Buf,
          );

          const sun = earthSunDirection(nowUtc);

          gl.uniform2f(uRes, canvas.width, canvas.height);
          gl.uniform3f(uSunEcef, sun.x, sun.y, sun.z);
          gl.uniformMatrix3fv(uViewToEcef, false, mat3Buf);
          gl.uniform3f(uSphereCenter, ox, oy, oz);
          gl.uniform1f(uSphereRadius, R);
          gl.uniform1f(uCloudShift, (elapsedSec * 0.00016) % 1);
          gl.uniform1f(uSkyDrift, (elapsedSec * 0.00006) % 1);
          gl.uniform1f(uMenuMix, menuMix);
          gl.uniform1f(uReveal, reveal);
          gl.uniform1f(uNightIs8k, nightIs8k);

          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          // Capture lightweight JPEG snapshot right after settled draw so returning to Home has 0ms black flash
          const settledInMenu = menuMix > 0.5;
          if (
            !menuAnimating &&
            !revealAnimating &&
            !geoAnimating &&
            (lastSnapshotInMenu !== settledInMenu || nowPerf - lastSnapshotCaptureMs > 20_000)
          ) {
            lastSnapshotInMenu = settledInMenu;
            lastSnapshotCaptureMs = nowPerf;
            try {
              const snap = canvas.toDataURL("image/jpeg", 0.84);
              if (snap.startsWith("data:image/")) {
                writeCachedHomeSnapshot({ dataUrl: snap, inMenu: settledInMenu });
              }
            } catch {
              // Ignore if canvas export is unavailable
            }
          }
        };

        // Paint Frame 0 immediately so Android Splash dissolves straight onto live Milky Way & Earth (0ms black gap!)
        renderFrame(performance.now());
        gl.flush();
        setReady(true);
        propsRef.current.onSceneReady?.();
        const bootBridge = (window as Window & { BumantaraBoot?: BumantaraBootBridge })
          .BumantaraBoot;
        bootBridge?.onSceneReady?.();

        // PHASE 2 (Imperceptible Background 8K Refinement on high-RAM GPUs):
        // Because Phase 1 is already razor-sharp 4K from the exact same 8K masters, swapping to 8K has zero pop or shift.
        // Also listens for "bumantara:assets-ready" so freshly downloaded on-demand 8K packs upgrade immediately!
        let upgraded8k = false;
        const run8kUpgrade = () => {
          if (disposed || upgraded8k || colorMaxDim < 8192) return;
          const hdJobs: {
            slot: number;
            src: string;
            maxDim: number;
            singleChannel: boolean;
          }[] = [
            { slot: 4, src: "/textures/milkyway_8k.webp", maxDim: colorMaxDim, singleChannel: false },
            { slot: 0, src: "/textures/planets/earth_day_8k.webp", maxDim: colorMaxDim, singleChannel: false },
            { slot: 1, src: "/textures/planets/earth_night_8k.webp", maxDim: colorMaxDim, singleChannel: false },
          ];

          void (async () => {
            let loadedCount = 0;
            for (const job of hdJobs) {
              if (disposed) return;
              try {
                const decoded = await loadDecodedTexture(job.src, job.maxDim);
                if (disposed) {
                  decoded.close?.();
                  return;
                }
                uploadSlot(job.slot, decoded.source, job.singleChannel);
                decoded.close?.();
                loadedCount += 1;
                await new Promise<void>((resolve) => {
                  requestAnimationFrame(() => resolve());
                });
              } catch {
                // Keep crisp 4K Phase 1 texture cleanly until 8K assets are installed
              }
            }
            if (loadedCount === hdJobs.length) {
              upgraded8k = true;
            }
          })();
        };

        const onAssetsReady = () => run8kUpgrade();
        window.addEventListener("bumantara:assets-ready", onAssetsReady);
        if (colorMaxDim >= 8192) {
          upgradeTimer = window.setTimeout(run8kUpgrade, 800);
        }

        // Clean up asset-ready listener on unmount
        cleanupAssetsReady = () => {
          window.removeEventListener("bumantara:assets-ready", onAssetsReady);
        };
      })
      .catch(() => {
        // Never block native splash if WebGL/assets fail
        propsRef.current.onSceneReady?.();
        const bootBridge = (window as Window & { BumantaraBoot?: BumantaraBootBridge })
          .BumantaraBoot;
        bootBridge?.onSceneReady?.();
      });

    return () => {
      disposed = true;
      window.clearTimeout(upgradeTimer);
      cleanupAssetsReady?.();
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", syncSize);
      texSlots.forEach((t) => {
        if (t) gl.deleteTexture(t);
      });
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#000104]"
      aria-hidden="true"
    >
      {/* Zero-flash cached Milky Way + Earth snapshot (0 MB GPU VRAM) kept opaque under fading live WebGL */}
      {backdropUrl && !backdropHidden && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={backdropUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-100"
        />
      )}
      <canvas
        ref={canvasRef}
        className={`relative block h-full w-full transition-opacity duration-200 ease-out motion-reduce:transition-none ${
          ready ? "opacity-100" : "opacity-0"
        }`}
      />
    </div>
  );
}
