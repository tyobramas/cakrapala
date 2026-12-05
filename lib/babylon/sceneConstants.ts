/**
 * Scene-level constants for the Cakrapala 3D Solar System Orrery.
 * All values are in dimensionless scene units unless noted.
 */

import { isCapacitorNative } from "@/lib/mobile/runtime";

const IS_MOBILE_BUILD = process.env.NEXT_PUBLIC_BUILD_TARGET === "mobile";

// ── Responsive Body Scale ─────────────────────────────────────────────────────

/** Visual scale multiplier for the Sun & all planets on compact mobile screens (+43% vs desktop; +10% above prior 1.3x). */
export const MOBILE_BODY_SCALE_FACTOR = 1.43;

/**
 * Single source of truth for Solar System body scaling.
 * Returns 1.3× on mobile builds / native Capacitor so the Sun, all 8 planets,
 * moons, atmospheres, rings, labels, and camera clearances scale proportionally
 * without affecting Desktop Web Cakrapala (1.0×).
 */
export function getSolarSystemBodyScale(): number {
  return IS_MOBILE_BUILD || isCapacitorNative() ? MOBILE_BODY_SCALE_FACTOR : 1.0;
}

/** Scales any base astronomical visualRadius by the active body scale factor. */
export function getScaledBodyRadius(baseVisualRadius: number): number {
  return baseVisualRadius * getSolarSystemBodyScale();
}

/** Minimum overview camera radius scaled proportionally with the Sun's visual radius. */
export function getCameraMinRadius(): number {
  return CAMERA_MIN_RADIUS * getSolarSystemBodyScale();
}

// ── Camera ────────────────────────────────────────────────────────────────────

/** Starting radial distance from heliocentric origin (frames inner + outer planets cleanly). */
export const CAMERA_INITIAL_RADIUS = 108;
/** Smallest allowed camera radius in overview mode (prevents clipping into the Sun). */
export const CAMERA_MIN_RADIUS = 7.5;
/** Largest allowed camera radius (wide galactic view of the full Solar System). */
export const CAMERA_MAX_RADIUS = 380;
/** Initial camera alpha angle (radians) — looks across the ecliptic toward the Galactic Core. */
export const CAMERA_INITIAL_ALPHA = -Math.PI * 0.42;
/** Initial camera beta angle (radians, from North Ecliptic Pole +Y). */
export const CAMERA_INITIAL_BETA = Math.PI * 0.34;

// ── Scene ─────────────────────────────────────────────────────────────────────

/** Background clear colour — deep obsidian space. */
export const SCENE_CLEAR_COLOR_HEX = "#01030a";

// ── Lighting ──────────────────────────────────────────────────────────────────

/** Subtle deep-space ambient fill so dark planetary hemispheres stay legible without washing out the terminator. */
export const AMBIENT_LIGHT_INTENSITY = 0.18;
/** Primary solar PointLight intensity illuminating all 8 planets. */
export const SUN_POINT_LIGHT_INTENSITY = 3.2;
/** Range of the Sun point light in scene units (reaches well past Neptune). */
export const SUN_POINT_LIGHT_RANGE = 1200;

// ── Starfield ─────────────────────────────────────────────────────────────────

/** Total number of crisp procedural star points layered over the HD Milky Way CubeMap. */
export const STAR_COUNT = 4500;
/** Radius of the procedural star sphere. */
export const STARFIELD_RADIUS = 1400;

// ── Orbits ────────────────────────────────────────────────────────────────────

/** Number of segments used to approximate each smooth orbital path. */
export const ORBIT_SEGMENTS = 192;
/** Default subtle architectural hairline orbit colour in RGBA (keeps overview calm & uncluttered). */
export const ORBIT_COLOR = { r: 0.56, g: 0.74, b: 0.96, a: 0.22 };
/** Base 3D orbital tube radius ratio relative to mean orbital radius. */
export const ORBIT_TUBE_BASE_RADIUS_RATIO = 0.00125;
/** Minimum 3D orbital tube radius (keeps inner planetary tracks Mercury–Mars crisp). */
export const ORBIT_TUBE_MIN_RADIUS = 0.048;
/** Maximum 3D orbital tube radius (keeps outer planetary tracks refined when zoomed in). */
export const ORBIT_TUBE_MAX_RADIUS = 0.19;
/** Refined hairline orbital thickness multiplier across high-DPI Web & Mobile displays. */
export const ORBIT_THICKNESS_MULTIPLIER = 0.98;

// ── Labels ────────────────────────────────────────────────────────────────────

/** Vertical offset above planet centre in scene units. */
export const LABEL_VERTICAL_OFFSET = 0.55;
/** Label font size in pixels. */
export const LABEL_FONT_SIZE = 14;

// ── Highlight ─────────────────────────────────────────────────────────────────

/** HighlightLayer outer glow intensity (subtle accent). */
export const HIGHLIGHT_INTENSITY = 0.4;
/** Highlight glow colour. */
export const HIGHLIGHT_COLOR = { r: 0.55, g: 0.82, b: 1.0 };

// ── Saturn Ring ───────────────────────────────────────────────────────────────

/** Ring diameter relative to Saturn's visual radius. */
export const RING_DIAMETER_MULTIPLIER = 2.45;
/** Saturn axial obliquity (26.73 degrees in radians). */
export const RING_TILT = (26.73 * Math.PI) / 180;
