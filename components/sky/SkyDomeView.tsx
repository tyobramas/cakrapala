"use client";

import { useEffect, useRef, useState, useMemo, useCallback, useSyncExternalStore } from "react";
import Link from "next/link";
import Image from "next/image";
import * as THREE from "three";
import uplandsHorizon from "./uplandsHorizon.json";
import {
  createSkyDomeVrController,
  type SkyDomeVrHandle,
  type SkyVrPickedObject,
} from "@/lib/sky/skyDomeVr";
import {
  BODY_PROFILES,
  STAR_PROFILES,
} from "@/lib/astronomy/celestialObjectProfiles";
import {
  GLSL_MOBIUS_SKY_ZOOM,
  mobiusZoomUnitVec,
  useWebXrAvailability,
} from "@/lib/vr/webxr";
import {
  TelemetryBackIcon as ArrowLeft,
  ChronoRewindIcon as Rewind,
  ChronoFastForwardIcon as FastForward,
  ChronoPlayIcon as Play,
  ChronoPauseIcon as Pause,
  EpochResetIcon as RotateCcw,
  EpochCalendarIcon as Calendar,
  SolarCoronaIcon as Sun,
  OpticalZoomInIcon as ZoomIn,
  OpticalZoomOutIcon as ZoomOut,
  ReticleCloseIcon as X,
  TelemetryAlertIcon as AlertTriangle,
  VisorShowHudIcon as Eye,
  VisorHideHudIcon as EyeOff,
  ScreenRotateIcon,
  TargetReticleIcon,
} from "@/components/mobile/BumantaraSpaceIcons";
import {
  AtmosphereRayleighIcon,
  AzimuthGridIcon,
  CelestialSearchIcon,
  CometOrbitIcon,
  ConstellationLinesIcon,
  DeepSkyNebulaIcon,
  EquatorialGridIcon,
  GyroAstrolabeIcon,
  HorizonLandscapeIcon,
  LiveMoonPhaseIcon,
  MeteorShowerIcon,
  MilkyWayGalaxyIcon,
  MythologyArtIcon,
  NightVisionApertureIcon,
  ObserverPinIcon,
  OrbitalSatelliteIcon,
  SkyLayersOpticsIcon,
  SolarPlanetsIcon,
  StarLabelsIcon,
} from "./SkyPremiumIcons";
import {
  computeSunPosition,
  computeTopocentricStars,
  computeTopocentricBodies,
  computeIAUConstellations,
  computeTopocentricNebulae,
  createEqjToHorMatrix,
  createHorToGalMatrix,
  projectJ2000ToHorizontal,
  formatObserverClock,
  getObserverLocalHourDate,
  getGMST,
  type ObserverLocation,
} from "@/lib/astronomy/topocentricSky";
import {
  computeSelectedSatellitePassArc,
  computeTopocentricSatellites,
} from "@/lib/astronomy/topocentricSatellites";
import {
  DEFAULT_SMALLSAT_SPRITE,
  resolveSatelliteSpritePath,
} from "@/lib/satellites/satelliteCatalog";
import {
  EYEPIECE_OPTICAL_PRESETS,
  projectAngularSpanPx,
} from "@/lib/astronomy/eyepieceFov";
import {
  computeAnalyticalPlanetMoonsTopocentric,
  computeJupiterGalileanMoons,
  computeSaturnRingGeometry,
  fetchHorizonsPlanetMoons,
  projectHorizonsMoonsTopocentric,
  readCachedHorizonsMoons,
  type PlanetaryMoonTelemetry,
} from "@/lib/astronomy/planetaryMoons";
import {
  computeTopocentricComets,
  type CometOrbitalElements,
} from "@/lib/astronomy/topocentricComets";
import {
  fetchOfficialCometCatalog,
  readCachedCometCatalog,
} from "@/lib/astronomy/cometCatalogClient";
import {
  computeTopocentricMeteorShowers,
  type TopocentricMeteorShower,
} from "@/lib/astronomy/topocentricMeteors";
import {
  projectCneosFireballTopocentric,
  type CneosFireballEvent,
} from "@/lib/astronomy/cneosFireballs";
import {
  fetchOfficialCneosFireballs,
  readCachedCneosFireballs,
} from "@/lib/astronomy/cneosFireballClient";
import {
  buildCompassTapeTicks,
  computeCompassTapeTranslateX,
  computeElevationMarkerPct,
  formatCompassHeading,
  formatElevationShort,
  COMPASS_TAPE_START_DEG,
  COMPASS_TAPE_END_DEG,
  ELEVATION_LADDER_TICKS,
} from "@/lib/astronomy/compassHeading";
import {
  getConstellationProfile,
  getArtworkMapper,
} from "@/lib/astronomy/constellationProfiles";
import type { ArtworkMapper } from "@/lib/astronomy/constellationArtworkSolver";
import {
  AdaptiveOrientationFilter,
  deviceEulerToSkyCameraPose,
  enuQuatToSkyCameraPose,
  isGyroCapableEnvironment,
  readScreenOrientationDeg,
  requestGyroPermission,
  type SkyCameraPose,
  type UnitQuaternion,
} from "@/lib/astronomy/deviceOrientation";
import { computeGyroTargetGuide } from "@/lib/astronomy/gyroTargetGuide";
import { useProEntitlement } from "@/components/subscription/ProEntitlementProvider";
import {
  FREE_TIME_WINDOW_MINUTES,
  isDateWithinFreeWindow,
} from "@/lib/subscription/proEntitlement";
import SkyLocationModal from "./SkyLocationModal";
import SkySearchModal, {
  type SkySearchFilter,
  type SkySearchItem,
} from "./SkySearchModal";
import SkyTelemetryPanel, { type SelectedSkyTarget } from "./SkyTelemetryPanel";
import SkyObservingModal from "./SkyObservingModal";
import SkyTimeModal from "./SkyTimeModal";
import SkyGyroCalibrationModal, { type CalibrationSkyTarget } from "./SkyGyroCalibrationModal";
import {
  loadGyroCalibration,
  saveGyroCalibration,
  type GyroCalibrationProfile,
  type GyroDiagnosticsSnapshot,
} from "@/lib/astronomy/gyroCalibration";
import { fetchCelestialObjectImage } from "@/lib/astronomy/nasaImageClient";
import SkyHudFrame from "./SkyHudFrame";
import { SkyRasterIcon, SkyRasterMoonPhase } from "./SkyRasterIcon";
import mobileStyles from "./SkyMobileControls.module.css";
import {
  configureMobileStatusBar,
  setScreenKeepAwake,
  setNativeScreenOrientation,
  startNativeSkyOrientation,
  triggerLightHaptic,
} from "@/lib/mobile/nativeBridge";
import { probeWebGLDeviceTier } from "@/lib/mobile/deviceTier";
import { isCapacitorNative } from "@/lib/mobile/runtime";
import { playSfx } from "@/lib/mobile/soundEngine";

// ═══════════════════════════════════════════════════════════════════════════════
// CONSTANTS & COORDINATE PROJECTION
// ═══════════════════════════════════════════════════════════════════════════════

const IS_MOBILE_BUILD = process.env.NEXT_PUBLIC_BUILD_TARGET === "mobile";

const SKY_SPHERE_RADIUS = 900;
const GRID_LAYER_RADIUS = 496;
const STAR_LAYER_RADIUS = 490;
const NEBULA_LAYER_RADIUS = 486;
const CONSTELLATION_LAYER_RADIUS = 484;
const CONSTELLATION_ART_RADIUS = 478;
const BODY_LAYER_RADIUS = 474;
const SATELLITE_LAYER_RADIUS = 470;
const GROUND_RADIUS = 465;

const DEG2RAD = Math.PI / 180;

// Silhouette sampled from bumantara-uplands.webp, starting at north and increasing eastward.
function getLandscapeHorizonAlt(azDeg: number): number {
  const azimuth = ((azDeg % 360) + 360) % 360;
  const index = azimuth * uplandsHorizon.length / 360;
  const left = Math.floor(index);
  return THREE.MathUtils.lerp(
    uplandsHorizon[left],
    uplandsHorizon[(left + 1) % uplandsHorizon.length],
    index - left,
  );
}

/**
 * Right-handed interior celestial sphere projection (Stellarium convention):
 * Camera sits at origin (0,0,0) looking outward:
 *   North (Az=0°)   = +Z
 *   East  (Az=90°)  = -X  (to the RIGHT when facing North)
 *   South (Az=180°) = -Z
 *   West  (Az=270°) = +X  (to the LEFT when facing North)
 *   Zenith (Alt=90°)= +Y
 */
function azAltToVec3(azDeg: number, altDeg: number, r: number): THREE.Vector3 {
  const az = azDeg * DEG2RAD;
  const alt = altDeg * DEG2RAD;
  const ca = Math.cos(alt);
  return new THREE.Vector3(
    -r * ca * Math.sin(az),
    r * Math.sin(alt),
    r * ca * Math.cos(az),
  );
}

const COMPASS_TAPE_TICKS = buildCompassTapeTicks();

// ── Landscape Silhouette Occlusion (comet tails, meteors, pass arcs must tuck behind the land) ──
const UPLANDS_ALT_MIN = Math.min(...(uplandsHorizon as number[]));
const UPLANDS_ALT_MAX = Math.max(...(uplandsHorizon as number[]));
const SKY_CLIP_AZ_STEP_DEG = 1.5;

type SkyClip =
  | { mode: "none" }
  | { mode: "all" }
  | { mode: "path"; path: Path2D };

/**
 * Builds a screen-space clip region that covers only the SKY above the landscape silhouette.
 * Everything painted on the 2D overlay (which sits above the WebGL landscape) can be clipped with it
 * so objects below the skyline are hidden exactly like real objects behind hills & trees.
 */
function buildLandscapeSkyClip(
  camera: THREE.PerspectiveCamera,
  scratch: THREE.Vector3,
  look: THREE.Vector3,
  w: number,
  h: number,
): SkyClip {
  camera.getWorldDirection(look);
  const lookAlt = Math.asin(THREE.MathUtils.clamp(look.y, -1, 1)) / DEG2RAD;
  const reach = camera.fov / 2 + 8;
  if (lookAlt - reach > UPLANDS_ALT_MAX) return { mode: "none" };
  if (lookAlt + reach < UPLANDS_ALT_MIN) return { mode: "all" };

  const runs: { x: number; y: number }[][] = [];
  let run: { x: number; y: number }[] = [];
  for (let az = 0; az < 360; az += SKY_CLIP_AZ_STEP_DEG) {
    scratch.copy(azAltToVec3(az, getLandscapeHorizonAlt(az), GROUND_RADIUS)).project(camera);
    const x = ((scratch.x + 1) / 2) * w;
    const y = ((-scratch.y + 1) / 2) * h;
    if (scratch.z > 1 || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 20000 || Math.abs(y) > 20000) {
      if (run.length) runs.push(run);
      run = [];
    } else {
      run.push({ x, y });
    }
  }
  if (run.length) {
    // Join the trailing run with the leading run across the 0°/360° seam
    if (runs.length && Math.abs(((runs[0][0].x - run[run.length - 1].x))) < 4000) {
      runs[0] = run.concat(runs[0]);
    } else {
      runs.push(run);
    }
  }
  let best: { x: number; y: number }[] = [];
  for (const r of runs) if (r.length > best.length) best = r;
  if (best.length < 2) return { mode: "none" };

  if (best[0].x > best[best.length - 1].x) best = best.slice().reverse();

  const top = -20000;
  const path = new Path2D();
  path.moveTo(best[0].x, top);
  for (const p of best) path.lineTo(p.x, p.y);
  path.lineTo(best[best.length - 1].x, top);
  path.closePath();
  return { mode: "path", path };
}
const COMPASS_TAPE_VIEWPORT_PX = 104;
const COMPASS_TAPE_PX_PER_DEG = 1.9;
const COMPASS_TAPE_TOTAL_PX =
  (COMPASS_TAPE_END_DEG - COMPASS_TAPE_START_DEG) * COMPASS_TAPE_PX_PER_DEG;
const ELEVATION_LADDER_HEIGHT_PX = 164;

function compassLabel(azDeg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round((((azDeg % 360) + 360) % 360) / 45) % 8];
}

function formatLST(date: Date, lonDeg: number): string {
  const gmstDeg = getGMST(date);
  const lstHours = ((((gmstDeg + lonDeg) % 360) + 360) % 360) / 15;
  const h = Math.floor(lstHours);
  const m = Math.floor((lstHours - h) * 60);
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
}

// Cached radial glow textures (zero per-frame allocations)
const glowTexCache = new Map<string, THREE.CanvasTexture>();
function getRadialGlowTexture(colorA: string, colorB: string, size = 128): THREE.CanvasTexture {
  const key = `${colorA}|${colorB}|${size}`;
  const cached = glowTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, colorA);
  grad.addColorStop(0.28, colorA + "aa");
  grad.addColorStop(0.65, colorB + "33");
  grad.addColorStop(1, "transparent");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  glowTexCache.set(key, tex);
  return tex;
}

function createBillboardSphereMaterial(
  tex: THREE.Texture,
  options: {
    size: number;
    glowColor: string;
    mode: "sun" | "moon" | "planet" | "saturn";
    glowStrength?: number;
  },
): THREE.ShaderMaterial {
  const modeVal =
    options.mode === "sun"
      ? 0.0
      : options.mode === "moon"
        ? 1.0
        : options.mode === "saturn"
          ? 3.0
          : 2.0;

  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uMap: { value: tex },
      uSize: { value: options.size },
      uGlowColor: { value: new THREE.Color(options.glowColor) },
      uGlowStrength: { value: options.glowStrength ?? 0.55 },
      uMode: { value: modeVal },
      uPhaseRad: { value: Math.PI }, // Moon phase (PI = full)
      uDayFade: { value: 1.0 },
    },
    vertexShader: `
      uniform float uSize;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        // View-space billboarding: guarantees 1:1 circular projection even at extreme screen corners
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvCenter.xy += position.xy * uSize;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uGlowColor;
      uniform float uGlowStrength;
      uniform float uMode;
      uniform float uPhaseRad;
      uniform float uDayFade;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Disc radius inside quad (rest of quad is seamless radial halo/corona or Saturn rings)
        float discR = (uMode < 0.5) ? 0.22 : (uMode > 2.5 ? 0.24 : 0.30);

        vec3 outCol = vec3(0.0);
        float outAlpha = 0.0;

        // 1. Soft radial optical glow / solar corona
        if (uMode < 0.5) {
          // Sun: seamless luminous white-gold corona
          float dOut = max(0.0, (r - discR) / (1.0 - discR));
          float corona = exp(-dOut * 4.2) * 0.85 + exp(-dOut * 1.8) * 0.25;
          float edgeFade = smoothstep(1.0, 0.55, r);
          vec3 coronaCol = mix(vec3(1.0, 0.96, 0.84), vec3(1.0, 0.72, 0.30), smoothstep(0.0, 0.7, dOut));
          outCol = coronaCol;
          outAlpha = corona * edgeFade * uGlowStrength;
        } else {
          float halo = exp(-r * 3.8) * uGlowStrength * uDayFade * smoothstep(1.0, 0.45, r);
          outCol = uGlowColor;
          outAlpha = halo;
        }

        // 2. Saturn tilted rings (behind sphere when ry > 0, in front when ry < 0)
        float ringAlpha = 0.0;
        vec3 ringCol = vec3(0.90, 0.83, 0.69);
        bool ringInFront = false;
        if (uMode > 2.5) {
          float ang = 0.32;
          float ca = cos(ang), sa = sin(ang);
          vec2 rp = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
          float ringR = length(vec2(rp.x, rp.y * 2.75));
          if (ringR > discR * 1.28 && ringR < discR * 2.45) {
            float band = smoothstep(discR * 1.28, discR * 1.42, ringR) * smoothstep(discR * 2.45, discR * 2.25, ringR);
            float cassini = 1.0 - 0.55 * exp(-pow((ringR - discR * 1.92) / (discR * 0.08), 2.0));
            ringAlpha = band * cassini * 0.82 * uDayFade;
            ringCol = mix(vec3(0.82, 0.74, 0.58), vec3(0.96, 0.91, 0.80), cassini);
            ringInFront = rp.y < 0.0;
          }
          if (!ringInFront && ringAlpha > 0.01) {
            outCol = mix(outCol, ringCol, ringAlpha);
            outAlpha = max(outAlpha, ringAlpha);
          }
        }

        // 3. Analytic 3D Sphere Surface inside discR
        if (r <= discR * 1.03) {
          vec2 sp = p / discR;
          float sr2 = dot(sp, sp);
          float edgeAA = smoothstep(1.03, 0.94, sqrt(sr2));
          if (sr2 < 1.04) {
            float z = sqrt(max(0.0, 1.0 - min(sr2, 1.0)));
            vec3 N = normalize(vec3(sp.x, sp.y, z));
            vec2 sphUv = vec2(atan(N.x, N.z) / 6.2831853 + 0.5, asin(clamp(N.y, -1.0, 1.0)) / 3.1415926 + 0.5);
            vec3 texCol = texture2D(uMap, sphUv).rgb;

            vec3 surfCol;
            if (uMode < 0.5) {
              // Sun photosphere: luminous white-gold center with subtle granulation + warm limb darkening
              float limb = pow(z, 0.42);
              vec3 hotSun = mix(vec3(1.0, 0.74, 0.32), vec3(1.0, 0.99, 0.94), limb);
              surfCol = mix(hotSun, hotSun * (0.82 + texCol * 0.45), 0.35);
            } else if (uMode < 1.5) {
              // Moon: exact astronomical phase shading
              vec3 sunL = normalize(vec3(sin(uPhaseRad), 0.06, -cos(uPhaseRad)));
              float ndl = dot(N, sunL);
              float lit = smoothstep(-0.08, 0.14, ndl);
              surfCol = texCol * mix(0.06, 1.22, lit);
            } else {
              // Planets: soft 3D shading + crisp texture
              vec3 keyLight = normalize(vec3(0.45, 0.35, 0.82));
              float diff = 0.35 + 0.75 * max(dot(N, keyLight), 0.0);
              float rim = pow(1.0 - z, 2.5) * 0.18;
              surfCol = texCol * diff + uGlowColor * rim;
            }

            outCol = mix(outCol, surfCol, edgeAA);
            outAlpha = max(outAlpha, edgeAA);
          }
        }

        // Front arc of Saturn's ring over the planet disc
        if (uMode > 2.5 && ringInFront && ringAlpha > 0.01) {
          outCol = mix(outCol, ringCol, ringAlpha);
          outAlpha = max(outAlpha, ringAlpha);
        }

        if (outAlpha < 0.005) discard;
        gl_FragColor = vec4(outCol, clamp(outAlpha, 0.0, 1.0));
        #include <colorspace_fragment>
      }
    `,
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// PROPS & COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════

interface Props {
  location: ObserverLocation;
  onSelectLocation: (loc: ObserverLocation) => void;
  /** Optional explicit override for Gyroscope control visibility (auto-detected on touch/Capacitor devices) */
  enableGyro?: boolean;
}

const subscribeNoop = () => () => {};

function subscribeViewport(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("resize", cb);
  window.addEventListener("orientationchange", cb);
  return () => {
    window.removeEventListener("resize", cb);
    window.removeEventListener("orientationchange", cb);
  };
}

function getIsPortraitViewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerHeight > window.innerWidth;
}

function getIsCompactMobileDeck(): boolean {
  if (typeof window === "undefined") return false;
  if (isCapacitorNative()) return true;
  return window.innerWidth < 900 || window.innerHeight <= 500;
}

export default function ThreeGroundSkyView({ location, onSelectLocation, enableGyro }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const { isMobileGated, requirePro } = useProEntitlement();
  const isMobileGatedRef = useRef(isMobileGated);
  const requireProRef = useRef(requirePro);
  useEffect(() => {
    isMobileGatedRef.current = isMobileGated;
    requireProRef.current = requirePro;
  }, [isMobileGated, requirePro]);

  // Compact mobile wrapped dock (active on Capacitor APK/iOS & compact mobile viewports; desktop web untouched)
  const isCompactMobileDeck = useSyncExternalStore(
    subscribeViewport,
    getIsCompactMobileDeck,
    () => false,
  );
  const [mobilePopover, setMobilePopover] = useState<"menu" | "layers" | "time" | null>(null);
  const mobileRestoreButtonRef = useRef<HTMLButtonElement>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const mobilePanelHeadingRef = useRef<HTMLHeadingElement>(null);
  const mobileMapTapRef = useRef<(() => void) | null>(null);

  // Portrait ↔ Landscape (native Bumantara only). Layout follows the real viewport aspect,
  // so the UI is always consistent with what the OS actually rendered.
  const isPortraitViewport = useSyncExternalStore(
    subscribeViewport,
    getIsPortraitViewport,
    () => false,
  );
  const canToggleOrientation = useSyncExternalStore(subscribeNoop, isCapacitorNative, () => false);
  /** Quiet Prestige Observatory HUD (Mobile / Capacitor only — Desktop Web UI stays 100% untouched). */
  const isPrestigeMobile = isCompactMobileDeck || IS_MOBILE_BUILD;
  /** Narrow portrait mobile layout (desktop web layout is never affected). */
  const isPortraitDeck = isCompactMobileDeck && isPortraitViewport;
  const [isRotating, setIsRotating] = useState(false);

  // Native WebXR VR mode (only visible on WebXR-capable headsets such as Meta Quest Browser)
  const { isSupported: isVrSupported } = useWebXrAvailability();
  const [isInVr, setIsInVr] = useState(false);
  const [vrError, setVrError] = useState<string | null>(null);
  const skyVrRef = useRef<SkyDomeVrHandle | null>(null);
  const vrActionRef = useRef<{
    jumpTonight: () => void;
    pickSkyAt: (azDeg: number, altDeg: number) => SkyVrPickedObject | null;
  }>({
    jumpTonight: () => {},
    pickSkyAt: () => null,
  });

  const handleToggleOrientation = useCallback(() => {
    if (isRotating) return;
    void triggerLightHaptic();
    setIsRotating(true);
    const next = isPortraitViewport ? "landscape" : "portrait";
    void setNativeScreenOrientation(next).finally(() => {
      window.setTimeout(() => setIsRotating(false), 450);
    });
  }, [isPortraitViewport, isRotating]);

  // Leaving the Sky Map always restores the app-wide landscape orientation
  useEffect(() => {
    return () => {
      if (isCapacitorNative()) void setNativeScreenOrientation("landscape");
    };
  }, []);

  // Gyroscope capability & live sensor state (strictly OFF by default; hidden on mouse-only desktop)
  const autoGyroCapable = useSyncExternalStore(
    subscribeNoop,
    isGyroCapableEnvironment,
    () => false,
  );
  const gyroSupported = enableGyro ?? autoGyroCapable;
  const [gyroEnabled, setGyroEnabled] = useState(false);
  const [gyroStatus, setGyroStatus] = useState<"idle" | "active" | "denied" | "no_signal">("idle");
  const [gyroHeadingSource, setGyroHeadingSource] = useState<
    "native" | "absolute" | "webkit-compass" | "relative" | null
  >(null);
  const [gyroCalibration, setGyroCalibration] = useState<GyroCalibrationProfile>(() =>
    loadGyroCalibration(),
  );
  const [isGyroCalibrationOpen, setIsGyroCalibrationOpen] = useState(false);

  const gyroEnabledRef = useRef(false);
  const gyroAzOffsetRef = useRef(gyroCalibration.azimuthOffsetDeg);
  const gyroAltOffsetRef = useRef(gyroCalibration.altitudeOffsetDeg);
  const gyroFilterRef = useRef(
    new AdaptiveOrientationFilter(gyroCalibration.smoothingMinAlpha, 0.68, 8),
  );
  const gyroPoseRef = useRef<SkyCameraPose | null>(null);
  const rawGyroPoseRef = useRef<SkyCameraPose | null>(null);
  const gyroDiagnosticsRef = useRef<GyroDiagnosticsSnapshot>({
    headingSource: null,
    magneticAccuracy: null,
    magneticFieldUt: null,
    magVectorUt: null,
    expectedMagneticFieldUt: null,
    magneticDeclinationDeg: 0,
  });
  const gyroHasSignalRef = useRef(false);
  const wasGyroTargetLockedRef = useRef(false);

  useEffect(() => {
    gyroEnabledRef.current = gyroEnabled;
    if (!gyroEnabled) {
      gyroFilterRef.current.reset();
      gyroPoseRef.current = null;
      rawGyroPoseRef.current = null;
      gyroHasSignalRef.current = false;
    }
  }, [gyroEnabled]);

  useEffect(() => {
    gyroAzOffsetRef.current = gyroCalibration.azimuthOffsetDeg;
    gyroAltOffsetRef.current = gyroCalibration.altitudeOffsetDeg;
    gyroFilterRef.current.setMinAlpha(gyroCalibration.smoothingMinAlpha);
  }, [gyroCalibration]);

  const handleSaveGyroCalibration = useCallback((next: GyroCalibrationProfile) => {
    setGyroCalibration(next);
    saveGyroCalibration(next);
    gyroAzOffsetRef.current = next.azimuthOffsetDeg;
    gyroAltOffsetRef.current = next.altitudeOffsetDeg;
    gyroFilterRef.current.setMinAlpha(next.smoothingMinAlpha);
  }, []);

  // Camera state (Azimuth 0=N, 90=E, 180=S, 270=W; Altitude -85..89; FOV 12..86)
  const camAzRef = useRef(135); // Southeast sky
  const camAltRef = useRef(26);
  const camFovRef = useRef(56);
  const camVelRef = useRef({ az: 0, alt: 0 });
  const cameraAnimRef = useRef<{
    startAz: number;
    targetAz: number;
    startAlt: number;
    targetAlt: number;
    startTime: number;
    duration: number;
  } | null>(null);

  // UI readout state (throttled updates for bottom-left HUD)
  const [hudTelemetry, setHudTelemetry] = useState({ az: 135, alt: 26, fov: 56 });
  // Non-blocking hardware advisory (ONLY populated on constrained "lite" GPUs; null on desktop/mid-high phones)
  const [deviceWarning, setDeviceWarning] = useState<string | null>(null);

  // Modals & Selection
  const [selectedTarget, setSelectedTarget] = useState<SelectedSkyTarget | null>(null);
  const selectedTargetRef = useRef<SelectedSkyTarget | null>(null);

  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isTimeModalOpen, setIsTimeModalOpen] = useState(false);
  const [isObservingModalOpen, setIsObservingModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchCategory, setSearchCategory] = useState<SkySearchFilter>("all");

  // NASA imagery for selected target (keyed by targetId to avoid synchronous setState in effect)
  const [nasaImage, setNasaImage] = useState<{
    targetId: string;
    loading: boolean;
    imageUrl: string;
    title: string;
    photographer: string;
  } | null>(null);

  // Layer toggles
  const [showConstellations, setShowConstellations] = useState(true);
  const [showNames, setShowNames] = useState(true);
  const [showArt, setShowArt] = useState(false);
  const [showMilkyWay, setShowMilkyWay] = useState(true);
  const [showAtmosphere, setShowAtmosphere] = useState(true);
  const [showGround, setShowGround] = useState(true);
  const [showAzimuthGrid, setShowAzimuthGrid] = useState(false);
  const [showEquatorialGrid, setShowEquatorialGrid] = useState(false);
  const [showNebulae, setShowNebulae] = useState(true);
  const [showBodies, setShowBodies] = useState(true);
  const [showSatellites, setShowSatellites] = useState(true);
  const [showComets, setShowComets] = useState(true);
  const [showMeteors, setShowMeteors] = useState(true);
  const [eyepieceId, setEyepieceId] = useState<string>("none");
  const [horizonsMoonsByKey, setHorizonsMoonsByKey] = useState<
    Record<string, import("@/lib/astronomy/planetaryMoons").CachedHorizonsMoonRecord[]>
  >({});
  const [horizonsMoonsLoadingKey, setHorizonsMoonsLoadingKey] = useState<string | null>(null);
  const [cometCatalog, setCometCatalog] = useState<CometOrbitalElements[]>(
    () => readCachedCometCatalog()?.comets ?? [],
  );
  const [cneosFireballs, setCneosFireballs] = useState<CneosFireballEvent[]>(
    () => readCachedCneosFireballs()?.fireballs ?? [],
  );
  const cometSpriteImgRef = useRef<HTMLImageElement | null>(null);
  const meteorSpriteImgRef = useRef<HTMLImageElement | null>(null);
  const [nightVision, setNightVision] = useState(false);
  const [viewMode, setViewMode] = useState(false);
  const [hasUsedImmersiveMode, setHasUsedImmersiveMode] = useState(false);
  const [showRestoreHint, setShowRestoreHint] = useState(false);

  useEffect(() => {
    if (!showRestoreHint) return;
    const timeout = window.setTimeout(() => setShowRestoreHint(false), 3200);
    return () => window.clearTimeout(timeout);
  }, [showRestoreHint]);

  useEffect(() => {
    mobileMapTapRef.current = !isCompactMobileDeck ? null : viewMode ? () => {
      setViewMode(false);
      setShowRestoreHint(false);
    } : mobilePopover ? () => setMobilePopover(null) : null;
  }, [isCompactMobileDeck, viewMode, mobilePopover]);

  useEffect(() => {
    if (viewMode && isCompactMobileDeck) mobileRestoreButtonRef.current?.focus({ preventScroll: true });
  }, [viewMode, isCompactMobileDeck]);

  useEffect(() => {
    if (mobilePopover) mobilePanelHeadingRef.current?.focus({ preventScroll: true });
  }, [mobilePopover]);
  const [gyroDragNotice, setGyroDragNotice] = useState(false);
  const gyroDragNoticeTimerRef = useRef<number | null>(null);
  const showGyroDragNoticeRef = useRef<() => void>(() => {});

  const showGyroDragNotice = useCallback(() => {
    setGyroDragNotice(true);
    if (gyroDragNoticeTimerRef.current !== null) {
      window.clearTimeout(gyroDragNoticeTimerRef.current);
    }
    gyroDragNoticeTimerRef.current = window.setTimeout(() => {
      setGyroDragNotice(false);
      gyroDragNoticeTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    showGyroDragNoticeRef.current = showGyroDragNotice;
    return () => {
      if (gyroDragNoticeTimerRef.current !== null) {
        window.clearTimeout(gyroDragNoticeTimerRef.current);
      }
    };
  }, [showGyroDragNotice]);

  // Direct 60fps DOM refs for the right-edge Dual-Axis Aerospace Attitude HUD (Azimuth + Elevation)
  // and left-edge Luminous Swiss-Dial Cardinal Compass (N · E · S · W · Z)
  const compassStripRef = useRef<HTMLDivElement | null>(null);
  const compassAzTextRef = useRef<HTMLSpanElement | null>(null);
  const compassAltTextRef = useRef<HTMLSpanElement | null>(null);
  const elevationMarkerRef = useRef<HTMLDivElement | null>(null);
  const cardinalBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const cardinalDotRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const lastActiveCardinalRef = useRef<string>("__init__");
  const lastCompassHudRef = useRef<{ az: number; alt: number }>({ az: -999, alt: -999 });

  const togglesRef = useRef({
    showConstellations: true,
    showNames: true,
    showArt: false,
    showMilkyWay: true,
    showAtmosphere: true,
    showGround: true,
    showAzimuthGrid: false,
    showEquatorialGrid: false,
    showNebulae: true,
    showBodies: true,
    showSatellites: true,
    showComets: true,
    showMeteors: true,
    nightVision: false,
    eyepieceId: "none",
  });

  const effectiveShowComets = isMobileGated ? false : showComets;
  const effectiveShowMeteors = isMobileGated ? false : showMeteors;
  const effectiveNightVision = isMobileGated ? false : nightVision;
  const effectiveEyepieceId = isMobileGated ? "none" : eyepieceId;

  useEffect(() => {
    togglesRef.current = {
      showConstellations,
      showNames,
      showArt,
      showMilkyWay,
      showAtmosphere,
      showGround,
      showAzimuthGrid,
      showEquatorialGrid,
      showNebulae,
      showBodies,
      showSatellites,
      showComets: effectiveShowComets,
      showMeteors: effectiveShowMeteors,
      nightVision: effectiveNightVision,
      eyepieceId: effectiveEyepieceId,
    };
  }, [
    showConstellations,
    showNames,
    showArt,
    showMilkyWay,
    showAtmosphere,
    showGround,
    showAzimuthGrid,
    showEquatorialGrid,
    showNebulae,
    showBodies,
    showSatellites,
    effectiveShowComets,
    effectiveShowMeteors,
    effectiveNightVision,
    effectiveEyepieceId,
  ]);

  // Preload glowing white PNG sprites (comets & 3-streak meteor showers) once for crisp 60fps overlay
  useEffect(() => {
    const cometImg = new window.Image();
    cometImg.src = "/textures/comet-sprite.png";
    cometImg.onload = () => {
      cometSpriteImgRef.current = cometImg;
    };
    const meteorImg = new window.Image();
    meteorImg.src = "/textures/meteor-sprite.png";
    meteorImg.onload = () => {
      meteorSpriteImgRef.current = meteorImg;
    };
  }, []);

  // Load live official NASA/JPL CNEOS observed fireball & bolide telemetry (offline-cached)
  useEffect(() => {
    let active = true;
    void fetchOfficialCneosFireballs(false).then((snap) => {
      if (active && snap && snap.fireballs.length > 0) {
        setCneosFireballs(snap.fireballs);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const cometCatalogYearRef = useRef<number>(new Date().getUTCFullYear());

  // Sync epoch-accurate official NASA/JPL SBDB + Horizons comet orbital elements for any target date
  const syncCometCatalogForDate = useCallback(async (targetDate: Date) => {
    const targetYear = targetDate.getUTCFullYear();
    cometCatalogYearRef.current = targetYear;
    const cached = readCachedCometCatalog(targetDate);
    if (cached && cached.comets.length > 0) {
      setCometCatalog(cached.comets);
    }
    const fetchPromise = fetchOfficialCometCatalog(targetDate, false);
    const snap = await Promise.race([
      fetchPromise,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 5500)),
    ]);
    if (snap && snap.comets.length > 0 && cometCatalogYearRef.current === targetYear) {
      setCometCatalog(snap.comets);
    } else if (!snap) {
      // Allow slower network response to still land cleanly in the background
      void fetchPromise.then((lateSnap) => {
        if (lateSnap && lateSnap.comets.length > 0 && cometCatalogYearRef.current === targetYear) {
          setCometCatalog(lateSnap.comets);
        }
      });
    }
  }, []);

  // Initial load of live official NASA/JPL SBDB + Horizons comet orbital elements for current year
  useEffect(() => {
    let active = true;
    void fetchOfficialCometCatalog(new Date(), false).then((snap) => {
      if (active && snap && snap.comets.length > 0) {
        setCometCatalog(snap.comets);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Temporal engine: 0 = realtime, else minutes per 100ms tick
  const [timeOffsetMinutes, setTimeOffsetMinutes] = useState(0);
  const [warpSpeed, setWarpSpeed] = useState<number>(0); // 0, 1 (10m/s), 6 (1h/s), 36 (6h/s)
  const [nowMs, setNowMs] = useState(() => Date.now());

  const stepOffsetMinutes = useCallback(
    (deltaMinutes: number) => {
      const next = timeOffsetMinutes + deltaMinutes;
      if (isMobileGated && Math.abs(next) > FREE_TIME_WINDOW_MINUTES) {
        setWarpSpeed(0);
        requirePro("time_machine");
        return;
      }
      setTimeOffsetMinutes(next);
    },
    [timeOffsetMinutes, isMobileGated, requirePro],
  );

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (warpSpeed === 0) return;
    const id = setInterval(() => {
      setTimeOffsetMinutes((prev) => {
        const next = prev + warpSpeed;
        if (isMobileGatedRef.current && Math.abs(next) > FREE_TIME_WINDOW_MINUTES) {
          return Math.sign(next) * FREE_TIME_WINDOW_MINUTES;
        }
        return next;
      });
    }, 100);
    return () => clearInterval(id);
  }, [warpSpeed]);

  useEffect(() => {
    if (!isMobileGated || warpSpeed === 0) return;
    if (Math.abs(timeOffsetMinutes) >= FREE_TIME_WINDOW_MINUTES) {
      queueMicrotask(() => {
        setWarpSpeed(0);
        requirePro("time_machine");
      });
    }
  }, [isMobileGated, warpSpeed, timeOffsetMinutes, requirePro]);

  const observationDate = useMemo(
    () => new Date(nowMs + timeOffsetMinutes * 60000),
    [nowMs, timeOffsetMinutes],
  );

  // ── Exact IAU Topocentric Ephemeris ────────────────────────────────────────
  const elev = location.elevationMeters ?? 10;

  const solarState = useMemo(
    () => computeSunPosition(observationDate, location.latitude, location.longitude, elev),
    [observationDate, location.latitude, location.longitude, elev],
  );

  const eqjToHorRot = useMemo(
    () => createEqjToHorMatrix(observationDate, location.latitude, location.longitude, elev),
    [observationDate, location.latitude, location.longitude, elev],
  );

  const horToGalRot = useMemo(
    () => createHorToGalMatrix(observationDate, location.latitude, location.longitude, elev),
    [observationDate, location.latitude, location.longitude, elev],
  );

  const topoStars = useMemo(
    () => computeTopocentricStars(observationDate, location.latitude, location.longitude, STAR_LAYER_RADIUS, elev),
    [observationDate, location.latitude, location.longitude, elev],
  );

  const { moon: topoMoon, planets: topoPlanets } = useMemo(
    () => computeTopocentricBodies(observationDate, location.latitude, location.longitude, BODY_LAYER_RADIUS, elev),
    [observationDate, location.latitude, location.longitude, elev],
  );

  const constellations = useMemo(
    () => computeIAUConstellations(observationDate, location.latitude, location.longitude, CONSTELLATION_LAYER_RADIUS, elev),
    [observationDate, location.latitude, location.longitude, elev],
  );

  const topoNebulae = useMemo(
    () => computeTopocentricNebulae(observationDate, location.latitude, location.longitude, NEBULA_LAYER_RADIUS, elev),
    [observationDate, location.latitude, location.longitude, elev],
  );

  // Decouple SGP4 satellite propagation cadence to 4-second buckets in real-time (75% less mobile CPU, zero lag)
  const satEpochMs =
    warpSpeed !== 0
      ? observationDate.getTime()
      : Math.floor(observationDate.getTime() / 4000) * 4000;

  const topoSats = useMemo(
    () =>
      computeTopocentricSatellites(
        new Date(satEpochMs),
        location.latitude,
        location.longitude,
        elev,
        SATELLITE_LAYER_RADIUS,
        selectedTarget?.id,
        {
          maxAboveHorizon: isCompactMobileDeck ? 65 : 130,
          maxTrails: isCompactMobileDeck ? 3 : 6,
          includeFlagshipsBelowHorizon: true,
          flagshipsOnly: isMobileGated,
        },
      ),
    [satEpochMs, location.latitude, location.longitude, elev, selectedTarget?.id, isCompactMobileDeck, isMobileGated],
  );

  // Comets move slowly across the sky; recompute every 30s in real-time or immediately during time-warp
  const cometEpochMs =
    warpSpeed !== 0
      ? observationDate.getTime()
      : Math.floor(observationDate.getTime() / 30000) * 30000;

  // Single canonical active NASA/JPL comet catalog (100% parity across Layers, Sky Dome, Picking & Search)
  // Using official NASA/JPL SBDB full-precision elements; observable down to mag 18.0 (naked eye, binoculars & smart telescopes).
  const topoComets = useMemo(
    () => computeTopocentricComets(cometCatalog, new Date(cometEpochMs), location),
    [cometCatalog, cometEpochMs, location],
  );

  // Official IAU MDC & IMO Working List meteor shower predictions (all 37 showers evaluated at selected epoch)
  const allTopoMeteors = useMemo(
    () =>
      computeTopocentricMeteorShowers(new Date(cometEpochMs), location, {
        domeRadius: BODY_LAYER_RADIUS,
        includeInactive: true,
      }),
    [cometEpochMs, location],
  );

  // Visible bright astronomical targets for real 1-Star / Celestial Boresight Gyro Calibration
  const calibrationTargets = useMemo<CalibrationSkyTarget[]>(() => {
    const out: CalibrationSkyTarget[] = [];
    if (topoMoon.altitudeDeg > 3) {
      out.push({
        id: "moon",
        name: "Moon",
        subtitle: `Phase ${Math.round((topoMoon.illuminationFraction ?? 0.5) * 100)}% · Easiest alignment target`,
        azDeg: topoMoon.azimuthDeg,
        altDeg: topoMoon.altitudeDeg,
      });
    }
    for (const p of topoPlanets) {
      if (p.altitudeDeg > 3) {
        out.push({
          id: p.id,
          name: p.name,
          subtitle: `Planet · Mag ${p.mag.toFixed(1)}`,
          azDeg: p.azimuthDeg,
          altDeg: p.altitudeDeg,
        });
      }
    }
    if (solarState.altitudeDeg > 5) {
      out.push({
        id: "sun",
        name: "Sun",
        subtitle: "Daylight only — point body shadow/direction without staring",
        azDeg: solarState.azimuthDeg,
        altDeg: solarState.altitudeDeg,
      });
    }
    for (const s of topoStars) {
      if (s.mag <= 1.25 && s.altitudeDeg > 5 && s.name) {
        out.push({
          id: s.id,
          name: s.name,
          subtitle: `Bright Star · Mag ${s.mag.toFixed(2)}`,
          azDeg: s.azimuthDeg,
          altDeg: s.altitudeDeg,
        });
      }
    }
    return out;
  }, [topoMoon, topoPlanets, solarState, topoStars]);

  // Only showers genuinely active on the selected date are plotted on the 3D Sky Dome
  const topoMeteors = useMemo(
    () => allTopoMeteors.filter((m) => m.status !== "inactive"),
    [allTopoMeteors],
  );

  // Official NASA/JPL CNEOS observed fireballs projected relative to observer & epoch
  const topoFireballs = useMemo(() => {
    const refDate = new Date(cometEpochMs);
    return cneosFireballs.map((fb) =>
      projectCneosFireballTopocentric(fb, location, refDate, BODY_LAYER_RADIUS),
    );
  }, [cneosFireballs, location, cometEpochMs]);

  // Observed CNEOS fireballs within ±24h of the selected epoch and geometrically above observer horizon
  const activeDayFireballs = useMemo(
    () => topoFireballs.filter((fb) => fb.hoursFromEpoch <= 24 && fb.isLineOfSight),
    [topoFireballs],
  );

  // Keep selectedTarget live coordinates synchronized as time advances
  const liveSelectedTarget = useMemo<SelectedSkyTarget | null>(() => {
    if (!selectedTarget) return null;
    if (selectedTarget.type === "sun") {
      return { ...selectedTarget, azimuthDeg: solarState.azimuthDeg, altitudeDeg: solarState.altitudeDeg };
    }
    if (selectedTarget.type === "moon") {
      return {
        ...selectedTarget,
        azimuthDeg: topoMoon.azimuthDeg,
        altitudeDeg: topoMoon.altitudeDeg,
        raDeg: topoMoon.raDeg,
        decDeg: topoMoon.decDeg,
        phaseDeg: topoMoon.phaseDeg,
        illuminationFraction: topoMoon.illuminationFraction,
      };
    }
    if (selectedTarget.type === "planet") {
      const p = topoPlanets.find((x) => x.id === selectedTarget.id);
      if (p) {
        return { ...selectedTarget, azimuthDeg: p.azimuthDeg, altitudeDeg: p.altitudeDeg, raDeg: p.raDeg, decDeg: p.decDeg, mag: p.mag };
      }
    }
    if (selectedTarget.type === "constellation") {
      const c = constellations.find(
        (x) =>
          x.abbreviation.toLowerCase() === selectedTarget.id.toLowerCase() ||
          x.name.toLowerCase() === selectedTarget.name.toLowerCase(),
      );
      if (c) {
        return {
          ...selectedTarget,
          azimuthDeg: c.centerAzDeg,
          altitudeDeg: c.centerAltDeg,
          raDeg: c.centerRaDeg,
          decDeg: c.centerDecDeg,
        };
      }
    }
    if (selectedTarget.type === "star") {
      const s = topoStars.find((x) => x.id === selectedTarget.id);
      if (s) {
        return { ...selectedTarget, azimuthDeg: s.azimuthDeg, altitudeDeg: s.altitudeDeg, raDeg: s.raDeg, decDeg: s.decDeg };
      }
    }
    if (selectedTarget.type === "nebula") {
      const n = topoNebulae.find((x) => x.id === selectedTarget.id);
      if (n) {
        return { ...selectedTarget, azimuthDeg: n.azimuthDeg, altitudeDeg: n.altitudeDeg, raDeg: n.raDeg, decDeg: n.decDeg, nebulaInfo: n };
      }
    }
    if (selectedTarget.type === "satellite") {
      const s = topoSats.satellites.find((x) => x.id === selectedTarget.id);
      if (s) {
        return { ...selectedTarget, azimuthDeg: s.azimuthDeg, altitudeDeg: s.altitudeDeg, satelliteInfo: s };
      }
    }
    if (selectedTarget.type === "comet") {
      const c = topoComets.find((x) => x.id === selectedTarget.id);
      if (c) {
        return {
          ...selectedTarget,
          azimuthDeg: c.azimuthDeg,
          altitudeDeg: c.altitudeDeg,
          raDeg: c.raHours * 15,
          decDeg: c.decDeg,
          mag: c.mag,
          cometInfo: c,
        };
      }
    }
    if (selectedTarget.type === "meteor") {
      const m = allTopoMeteors.find((x) => x.id === selectedTarget.id);
      if (m) {
        return {
          ...selectedTarget,
          azimuthDeg: m.azDeg,
          altitudeDeg: m.altDeg,
          raDeg: m.raDeg,
          decDeg: m.decDeg,
          meteorInfo: m,
        };
      }
    }
    if (selectedTarget.type === "fireball") {
      const fb = topoFireballs.find((x) => x.id === selectedTarget.id);
      if (fb) {
        return {
          ...selectedTarget,
          azimuthDeg: fb.azDeg,
          altitudeDeg: fb.altDeg,
          fireballInfo: fb,
        };
      }
    }
    if (selectedTarget.type === "planetary_moon") {
      return selectedTarget;
    }
    return selectedTarget;
  }, [
    selectedTarget,
    solarState,
    topoMoon,
    topoPlanets,
    constellations,
    topoStars,
    topoNebulae,
    topoSats,
    topoComets,
    allTopoMeteors,
    topoFireballs,
  ]);

  // ── Planetary Moons (Offline Galileans + On-Demand NASA/JPL Horizons Outer Moons) & Saturn Rings ──
  const planetMoonsDate = useMemo(() => new Date(cometEpochMs), [cometEpochMs]);

  const saturnRings = useMemo(() => {
    if (liveSelectedTarget?.type !== "planet" || liveSelectedTarget.id !== "saturn") {
      return null;
    }
    return computeSaturnRingGeometry(planetMoonsDate);
  }, [liveSelectedTarget, planetMoonsDate]);

  useEffect(() => {
    if (isMobileGated) return;
    const pid =
      liveSelectedTarget?.type === "planet"
        ? liveSelectedTarget.id
        : liveSelectedTarget?.type === "planetary_moon"
          ? liveSelectedTarget.planetaryMoonInfo?.parentId
          : null;
    if (pid !== "mars" && pid !== "saturn" && pid !== "uranus" && pid !== "neptune") return;

    const dayKey = `${pid}:${planetMoonsDate.toISOString().slice(0, 10)}`;
    if (horizonsMoonsByKey[dayKey]) return;

    const cached = readCachedHorizonsMoons(pid, planetMoonsDate);
    if (cached && cached.length > 0) {
      queueMicrotask(() => {
        setHorizonsMoonsByKey((prev) => (prev[dayKey] ? prev : { ...prev, [dayKey]: cached }));
      });
      return;
    }

    let active = true;
    queueMicrotask(() => {
      if (active) setHorizonsMoonsLoadingKey(dayKey);
    });
    void fetchHorizonsPlanetMoons(pid, planetMoonsDate).then((records) => {
      if (!active) return;
      setHorizonsMoonsLoadingKey((cur) => (cur === dayKey ? null : cur));
      if (records.length > 0) {
        setHorizonsMoonsByKey((prev) => ({ ...prev, [dayKey]: records }));
      }
    });
    return () => {
      active = false;
    };
  }, [isMobileGated, liveSelectedTarget, planetMoonsDate, horizonsMoonsByKey]);

  const visiblePlanetMoons = useMemo<PlanetaryMoonTelemetry[]>(() => {
    if (isMobileGated) return [];
    // Hybrid Moon Ephemeris:
    //   - Jupiter Galilean moons: exact offline `Astronomy.JupiterMoons`
    //   - Mars / Saturn / Uranus / Neptune: instant offline IAU/JPL J2000 analytical positions,
    //     automatically upgraded with live NASA/JPL Horizons coordinates when online/cached!
    const focusPlanetId =
      liveSelectedTarget?.type === "planet"
        ? liveSelectedTarget.id
        : liveSelectedTarget?.type === "planetary_moon"
          ? (liveSelectedTarget.planetaryMoonInfo?.parentId ?? null)
          : null;
    const isCloseZoom = hudTelemetry.fov <= 10;
    const moons: PlanetaryMoonTelemetry[] = [];

    if (focusPlanetId === "jupiter" || isCloseZoom) {
      moons.push(...computeJupiterGalileanMoons(planetMoonsDate, location, BODY_LAYER_RADIUS));
    }

    const outerTargets: Array<"mars" | "saturn" | "uranus" | "neptune"> = isCloseZoom
      ? ["mars", "saturn", "uranus", "neptune"]
      : focusPlanetId === "mars" ||
          focusPlanetId === "saturn" ||
          focusPlanetId === "uranus" ||
          focusPlanetId === "neptune"
        ? [focusPlanetId]
        : [];

    for (const pid of outerTargets) {
      const analytical = computeAnalyticalPlanetMoonsTopocentric(
        pid,
        planetMoonsDate,
        location,
        BODY_LAYER_RADIUS,
      );
      const parent = topoPlanets.find((p) => p.id === pid);
      const dayKey = `${pid}:${planetMoonsDate.toISOString().slice(0, 10)}`;
      const records = horizonsMoonsByKey[dayKey];
      if (
        parent &&
        typeof parent.raDeg === "number" &&
        typeof parent.decDeg === "number" &&
        records &&
        records.length > 0
      ) {
        const liveProjected = projectHorizonsMoonsTopocentric(
          pid,
          records,
          planetMoonsDate,
          location,
          parent.raDeg,
          parent.decDeg,
          BODY_LAYER_RADIUS,
        );
        const liveByCatalog = new Map(liveProjected.map((m) => [m.catalogId, m]));
        for (const a of analytical) {
          moons.push(liveByCatalog.get(a.catalogId) ?? a);
        }
      } else {
        moons.push(...analytical);
      }
    }
    return moons;
  }, [isMobileGated, liveSelectedTarget, hudTelemetry.fov, planetMoonsDate, location, topoPlanets, horizonsMoonsByKey]);

  const syncedSelectedTarget = useMemo<SelectedSkyTarget | null>(() => {
    if (!liveSelectedTarget) return null;
    if (liveSelectedTarget.type !== "planetary_moon") return liveSelectedTarget;
    const updated = visiblePlanetMoons.find(
      (m) =>
        m.id === liveSelectedTarget.id ||
        (liveSelectedTarget.planetaryMoonInfo &&
          m.catalogId === liveSelectedTarget.planetaryMoonInfo.catalogId),
    );
    if (!updated) return liveSelectedTarget;
    return {
      ...liveSelectedTarget,
      azimuthDeg: updated.azDeg,
      altitudeDeg: updated.altDeg,
      raDeg: updated.raDeg,
      decDeg: updated.decDeg,
      mag: updated.mag,
      planetaryMoonInfo: updated,
    };
  }, [liveSelectedTarget, visiblePlanetMoons]);

  // On-Click Full SGP4 Pass Arc (AOS -> Max El -> LOS with Sunlit vs Earth Shadow)
  const selectedSatArc = useMemo(() => {
    if (!liveSelectedTarget || liveSelectedTarget.type !== "satellite") return null;
    return computeSelectedSatellitePassArc(
      liveSelectedTarget.id,
      new Date(satEpochMs),
      location.latitude,
      location.longitude,
      elev,
      SATELLITE_LAYER_RADIUS,
    );
  }, [liveSelectedTarget, satEpochMs, location.latitude, location.longitude, elev]);

  useEffect(() => {
    selectedTargetRef.current = syncedSelectedTarget;
  }, [syncedSelectedTarget]);

  // Ref for RAF loop + dirty version counter (zero per-frame allocations!)
  const skyDataVersionRef = useRef(0);
  const astroRef = useRef({
    solarState,
    eqjToHorRot,
    horToGalRot,
    topoStars,
    topoMoon,
    topoPlanets,
    constellations,
    topoNebulae,
    topoSats,
    topoComets,
    topoMeteors,
    activeDayFireballs,
    visiblePlanetMoons,
    selectedSatArc,
    observationDate,
    location,
  });

  useEffect(() => {
    astroRef.current = {
      solarState,
      eqjToHorRot,
      horToGalRot,
      topoStars,
      topoMoon,
      topoPlanets,
      constellations,
      topoNebulae,
      topoSats,
      topoComets,
      topoMeteors,
      activeDayFireballs,
      visiblePlanetMoons,
      selectedSatArc,
      observationDate,
      location,
    };
    skyDataVersionRef.current += 1;
  }, [
    solarState,
    eqjToHorRot,
    horToGalRot,
    topoStars,
    topoMoon,
    topoPlanets,
    constellations,
    topoNebulae,
    topoSats,
    topoComets,
    topoMeteors,
    activeDayFireballs,
    visiblePlanetMoons,
    selectedSatArc,
    observationDate,
    location,
    showConstellations,
    showArt,
    showMilkyWay,
    showAtmosphere,
    showGround,
    showAzimuthGrid,
    showEquatorialGrid,
    showNebulae,
    showBodies,
    showSatellites,
    effectiveShowComets,
    effectiveShowMeteors,
    effectiveEyepieceId,
    selectedTarget,
  ]);

  // Fetch authentic NASA imagery when selected target changes (Web API -> Direct NASA Library -> Offline Planet Fallback)
  useEffect(() => {
    if (
      !selectedTarget ||
      selectedTarget.type === "moon" ||
      selectedTarget.type === "planetary_moon" ||
      selectedTarget.type === "constellation" ||
      selectedTarget.type === "satellite" ||
      selectedTarget.type === "comet" ||
      selectedTarget.type === "meteor" ||
      selectedTarget.type === "fireball"
    ) {
      return;
    }

    const controller = new AbortController();
    let active = true;
    const targetId = selectedTarget.id;
    const targetName = selectedTarget.name;
    const targetType = selectedTarget.type;
    const q =
      selectedTarget.nebulaInfo?.name ||
      (targetType === "planet" || targetType === "sun"
        ? selectedTarget.id
        : selectedTarget.name.replace(/\(.*?\)/g, "").trim());

    void fetchCelestialObjectImage({
      id: targetId,
      name: targetName,
      query: q,
      type: targetType,
      signal: controller.signal,
    })
      .then((d) => {
        if (!active) return;
        setNasaImage(
          d?.imageUrl
            ? {
                targetId,
                loading: false,
                imageUrl: d.imageUrl,
                title: d.title,
                photographer: d.photographer,
              }
            : null,
        );
      })
      .catch(() => {
        if (active) setNasaImage(null);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedTarget]);

  // Configure translucent dark native status bar once when running inside Capacitor shell
  useEffect(() => {
    void configureMobileStatusBar();
  }, []);

  // ── Live Gyroscope Sensor Subscription (W3C + Capacitor Native Bridge) ────
  const handleToggleGyro = useCallback(async () => {
    void triggerLightHaptic();
    if (gyroEnabledRef.current) {
      setGyroEnabled(false);
      setGyroStatus("idle");
      setGyroHeadingSource(null);
      return;
    }
    const perm = await requestGyroPermission();
    if (perm !== "granted") {
      setGyroStatus("denied");
      setGyroEnabled(false);
      return;
    }
    cameraAnimRef.current = null;
    camVelRef.current = { az: 0, alt: 0 };
    gyroFilterRef.current.reset();
    gyroHasSignalRef.current = false;
    setGyroStatus("active");
    setGyroEnabled(true);
  }, []);

  const handleOpenGyroCalibration = useCallback(async () => {
    void triggerLightHaptic();
    setMobilePopover(null);
    if (!gyroEnabledRef.current) {
      const perm = await requestGyroPermission();
      if (perm === "granted") {
        cameraAnimRef.current = null;
        camVelRef.current = { az: 0, alt: 0 };
        gyroFilterRef.current.reset();
        gyroHasSignalRef.current = false;
        setGyroStatus("active");
        setGyroEnabled(true);
      } else {
        setGyroStatus("denied");
      }
    }
    setIsGyroCalibrationOpen(true);
  }, []);

  useEffect(() => {
    if (!gyroEnabled) {
      void setScreenKeepAwake(false);
      return;
    }

    let active = true;
    let receivedAbsolute = false;
    let receivedNative = false;
    let stopNativePlugin: (() => Promise<void>) | null = null;

    void setScreenKeepAwake(true);

    // Start native iOS CoreMotion (True North) / Android RotationVector + WMM plugin when in Capacitor
    void startNativeSkyOrientation({
      latitude: location.latitude,
      longitude: location.longitude,
      elevationMeters: elev,
      hz: 60,
    }).then((cleanup) => {
      if (!active) {
        void cleanup?.();
      } else {
        stopNativePlugin = cleanup;
      }
    });

    const applyPose = (
      pose: SkyCameraPose,
      source: "native" | "absolute" | "webkit-compass" | "relative",
    ) => {
      const smoothedQ = gyroFilterRef.current.update(pose.cameraQuaternion);
      gyroPoseRef.current = {
        ...pose,
        cameraQuaternion: smoothedQ,
      };
      if (!gyroHasSignalRef.current) {
        gyroHasSignalRef.current = true;
        if (active) {
          setGyroStatus("active");
          setGyroHeadingSource(source);
        }
      }
    };

    // Phase 3 Capacitor Native True-North Quaternion Bridge
    const onNativeOrientation = (e: Event) => {
      const detail = (e as CustomEvent<{
        quaternion?: UnitQuaternion;
        magneticDeclinationDeg?: number;
        expectedMagneticFieldUt?: number;
        magneticFieldUt?: number;
        magVectorUt?: { x: number; y: number; z: number };
        magneticAccuracy?: number;
      }>).detail;
      if (!detail?.quaternion) return;
      receivedNative = true;
      const screenDeg = readScreenOrientationDeg();
      const magDec = detail.magneticDeclinationDeg ?? 0;

      // Capture raw uncalibrated boresight first so 1-Star Sky Sync & Cardinal Align remain exact
      rawGyroPoseRef.current = enuQuatToSkyCameraPose(detail.quaternion, {
        screenOrientationDeg: screenDeg,
        magneticDeclinationDeg: magDec,
      });
      gyroDiagnosticsRef.current = {
        headingSource: "native",
        magneticAccuracy:
          typeof detail.magneticAccuracy === "number" ? detail.magneticAccuracy : null,
        magneticFieldUt:
          typeof detail.magneticFieldUt === "number" ? detail.magneticFieldUt : null,
        magVectorUt: detail.magVectorUt ?? null,
        expectedMagneticFieldUt:
          typeof detail.expectedMagneticFieldUt === "number"
            ? detail.expectedMagneticFieldUt
            : null,
        magneticDeclinationDeg: magDec,
      };

      const pose = enuQuatToSkyCameraPose(detail.quaternion, {
        screenOrientationDeg: screenDeg,
        azimuthOffsetDeg: gyroAzOffsetRef.current,
        altitudeOffsetDeg: gyroAltOffsetRef.current,
        magneticDeclinationDeg: magDec,
      });
      applyPose(pose, "native");
    };

    const handleDeviceOrientation = (e: DeviceOrientationEvent, isAbsoluteEvent: boolean) => {
      if (receivedNative) return;
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      if (!isAbsoluteEvent && receivedAbsolute) return;
      if (isAbsoluteEvent) receivedAbsolute = true;

      const iosEvt = e as DeviceOrientationEvent & {
        webkitCompassHeading?: number;
        webkitCompassAccuracy?: number;
      };
      const screenDeg = readScreenOrientationDeg();
      const eulerInput = {
        alpha: e.alpha,
        beta: e.beta,
        gamma: e.gamma,
        absolute: isAbsoluteEvent || e.absolute === true,
        webkitCompassHeading: iosEvt.webkitCompassHeading ?? null,
        webkitCompassAccuracy: iosEvt.webkitCompassAccuracy ?? null,
      };

      const rawPose = deviceEulerToSkyCameraPose(eulerInput, {
        screenOrientationDeg: screenDeg,
      });
      rawGyroPoseRef.current = rawPose;
      gyroDiagnosticsRef.current = {
        headingSource: rawPose.headingSource,
        magneticAccuracy:
          typeof iosEvt.webkitCompassAccuracy === "number" && iosEvt.webkitCompassAccuracy >= 0
            ? iosEvt.webkitCompassAccuracy <= 15
              ? 3
              : iosEvt.webkitCompassAccuracy <= 30
                ? 2
                : 1
            : null,
        magneticFieldUt: null,
        magVectorUt: null,
        expectedMagneticFieldUt: null,
        magneticDeclinationDeg: 0,
      };

      const pose = deviceEulerToSkyCameraPose(eulerInput, {
        screenOrientationDeg: screenDeg,
        azimuthOffsetDeg: gyroAzOffsetRef.current,
        altitudeOffsetDeg: gyroAltOffsetRef.current,
      });
      applyPose(pose, pose.headingSource);
    };

    const onAbsolute = (e: Event) =>
      handleDeviceOrientation(e as DeviceOrientationEvent, true);
    const onStandard = (e: DeviceOrientationEvent) =>
      handleDeviceOrientation(e, false);

    window.addEventListener("cakrapala:native-orientation", onNativeOrientation);
    window.addEventListener("deviceorientationabsolute", onAbsolute, true);
    window.addEventListener("deviceorientation", onStandard, true);

    // Detect missing hardware sensor signal cleanly after 2.5s
    const signalTimer = window.setTimeout(() => {
      if (active && !gyroHasSignalRef.current) {
        setGyroStatus("no_signal");
      }
    }, 2500);

    return () => {
      active = false;
      window.clearTimeout(signalTimer);
      window.removeEventListener("cakrapala:native-orientation", onNativeOrientation);
      window.removeEventListener("deviceorientationabsolute", onAbsolute, true);
      window.removeEventListener("deviceorientation", onStandard, true);
      void stopNativePlugin?.();
      void setScreenKeepAwake(false);
    };
  }, [gyroEnabled, location.latitude, location.longitude, elev]);

  // ── Camera Smooth Fly-To Helper ────────────────────────────────────────────
  const flyCameraTo = useCallback((targetAz: number, targetAlt: number, duration = 850) => {
    if (gyroEnabledRef.current) {
      setGyroEnabled(false);
      setGyroStatus("idle");
    }
    const startAz = camAzRef.current;
    let deltaAz = ((((targetAz - startAz) % 360) + 540) % 360) - 180;
    if (Math.abs(deltaAz) < 0.01) deltaAz = 0;

    camVelRef.current = { az: 0, alt: 0 };
    cameraAnimRef.current = {
      startAz,
      targetAz: startAz + deltaAz,
      startAlt: camAltRef.current,
      targetAlt: Math.max(-80, Math.min(88, targetAlt)),
      startTime: performance.now(),
      duration,
    };
  }, []);

  // Clean Deep Link support (e.g. /sky?target=sat_25544 from Satellites console)
  const deepLinkAppliedRef = useRef(false);
  useEffect(() => {
    if (deepLinkAppliedRef.current || typeof window === "undefined") return;
    const rawTarget = new URLSearchParams(window.location.search).get("target");
    if (!rawTarget) {
      deepLinkAppliedRef.current = true;
      return;
    }
    const normalized = rawTarget.trim().toLowerCase().replace(/^sat-/, "sat_");
    const sat =
      topoSats.satellites.find(
        (s) =>
          s.id.toLowerCase() === normalized ||
          String(s.noradId) === normalized.replace(/^sat_/, ""),
      ) ??
      topoSats.flagshipSatellites.find(
        (s) =>
          s.id.toLowerCase() === normalized ||
          String(s.noradId) === normalized.replace(/^sat_/, ""),
      );
    if (sat) {
      deepLinkAppliedRef.current = true;
      queueMicrotask(() => {
        setShowSatellites(true);
        if (sat.altitudeDeg < 0) setShowGround(false);
        setSelectedTarget({
          id: sat.id,
          name: sat.name,
          type: "satellite",
          azimuthDeg: sat.azimuthDeg,
          altitudeDeg: sat.altitudeDeg,
          mag: 1,
          colorHex: sat.colorHex,
          satelliteInfo: sat,
        });
        flyCameraTo(sat.azimuthDeg, Math.max(8, sat.altitudeDeg), 800);
      });
    }
  }, [topoSats, flyCameraTo]);

  // ── Search Index ───────────────────────────────────────────────────────────
  const searchResults = useMemo<SkySearchItem[]>(() => {
    const items: SkySearchItem[] = [
      {
        id: "sun",
        name: "Sun",
        category: "planet",
        categoryLabel: "Star",
        subtitle: "Solar System Central Star · Mag -26.7",
        azimuthDeg: solarState.azimuthDeg,
        altitudeDeg: solarState.altitudeDeg,
        mag: -26.74,
        colorHex: "#fef08a",
        isAboveHorizon: solarState.altitudeDeg >= 0,
      },
      {
        id: "moon",
        name: "Moon",
        category: "planet",
        categoryLabel: "Natural Satellite",
        subtitle: `${Math.round((topoMoon.illuminationFraction ?? 0.5) * 100)}% Illuminated`,
        azimuthDeg: topoMoon.azimuthDeg,
        altitudeDeg: topoMoon.altitudeDeg,
        raDeg: topoMoon.raDeg,
        decDeg: topoMoon.decDeg,
        mag: topoMoon.mag,
        colorHex: "#f8fafc",
        isAboveHorizon: topoMoon.altitudeDeg >= 0,
      },
    ];

    for (const p of topoPlanets) {
      items.push({
        id: p.id,
        name: p.name,
        category: "planet",
        categoryLabel: "Planet",
        subtitle: `Solar System Planet · Mag ${p.mag.toFixed(1)}`,
        azimuthDeg: p.azimuthDeg,
        altitudeDeg: p.altitudeDeg,
        raDeg: p.raDeg,
        decDeg: p.decDeg,
        mag: p.mag,
        colorHex: p.colorHex,
        isAboveHorizon: p.altitudeDeg >= 0,
      });
    }

    for (const c of constellations) {
      const prof = getConstellationProfile(c.abbreviation || c.name);
      items.push({
        id: c.abbreviation.toLowerCase(),
        name: c.name,
        category: "constellation",
        categoryLabel: "IAU Constellation",
        subtitle: `${c.abbreviation} · ${prof?.englishName || `${c.segments.length} segments`}`,
        azimuthDeg: c.centerAzDeg,
        altitudeDeg: c.centerAltDeg,
        raDeg: c.centerRaDeg,
        decDeg: c.centerDecDeg,
        isAboveHorizon: c.centerAltDeg >= 0,
      });
    }

    for (const neb of topoNebulae) {
      items.push({
        id: neb.id,
        name: `${neb.name} (${neb.messierNgc})`,
        category: "nebula",
        categoryLabel: neb.typeLabel,
        subtitle: `${neb.constellation} · ${neb.distanceLy} · Mag ${neb.mag.toFixed(1)}`,
        azimuthDeg: neb.azimuthDeg,
        altitudeDeg: neb.altitudeDeg,
        raDeg: neb.raDeg,
        decDeg: neb.decDeg,
        mag: neb.mag,
        colorHex: neb.colorHex,
        isAboveHorizon: neb.altitudeDeg >= 0,
      });
    }

    for (const star of topoStars) {
      if (star.mag <= 3.5 || star.constellation) {
        items.push({
          id: star.id,
          name: star.name,
          category: "star",
          categoryLabel: "Star",
          subtitle: `${star.constellation ? `${star.constellation} · ` : ""}Mag ${star.mag.toFixed(2)}`,
          azimuthDeg: star.azimuthDeg,
          altitudeDeg: star.altitudeDeg,
          raDeg: star.raDeg,
          decDeg: star.decDeg,
          mag: star.mag,
          colorHex: star.colorHex,
          isAboveHorizon: star.altitudeDeg >= 0,
        });
      }
    }

    // Include flagship stations/telescopes (ISS, Tiangong, Hubble) even when below horizon so search always finds them
    const seenSatIds = new Set<string>();
    const searchableSats = [
      ...topoSats.flagshipSatellites,
      ...topoSats.satellites.slice(0, 60),
    ];
    for (const sat of searchableSats) {
      if (seenSatIds.has(sat.id)) continue;
      seenSatIds.add(sat.id);
      items.push({
        id: sat.id,
        name: sat.name,
        category: "satellite",
        categoryLabel: sat.categoryLabel,
        subtitle: `NORAD ${sat.noradId} · ${Math.round(sat.altitudeKm)} km · ${sat.speedKmS.toFixed(1)} km/s`,
        azimuthDeg: sat.azimuthDeg,
        altitudeDeg: sat.altitudeDeg,
        colorHex: sat.colorHex,
        isAboveHorizon: sat.altitudeDeg >= 0,
      });
    }

    if (!isMobileGated) {
      for (const comet of topoComets) {
        items.push({
          id: comet.id,
          name: comet.name,
          category: "comet",
          categoryLabel: `Comet (${comet.orbitClass})`,
          subtitle: `Mag ${comet.mag.toFixed(1)} · ${comet.geocentricAu.toFixed(2)} AU · Perihelion ${comet.perihelionDateIso}`,
          azimuthDeg: comet.azimuthDeg,
          altitudeDeg: comet.altitudeDeg,
          raDeg: comet.raHours * 15,
          decDeg: comet.decDeg,
          mag: comet.mag,
          colorHex: "#ffffff",
          isAboveHorizon: comet.altitudeDeg >= 0,
        });
      }

      // Meteor showers (IAU MDC & IMO Working List): include all 37 when searching/filtering Meteors,
      // or active showers in the "All" browse view so users can always locate any annual peak!
      const includeInactiveMeteors = searchCategory === "meteor" || searchQuery.trim().length > 0;
      const meteorsToList = includeInactiveMeteors ? allTopoMeteors : topoMeteors;
      for (const m of meteorsToList) {
        const rateStr =
          m.status === "inactive"
            ? `Peak ${m.peakDateIso.slice(0, 10)} · ZHR ${m.isVariable ? `${m.zhrMax}*` : m.zhrMax}`
            : `${m.visibilityLabel} · ${m.predictedHourlyRate >= 1 ? `~${Math.round(m.predictedHourlyRate)}/hr` : m.predictedHourlyRate > 0 ? "<1/hr" : "0/hr"} · ZHR ${Math.round(m.predictedZhrNow)}`;
        items.push({
          id: m.id,
          name: `${m.name} (${m.code})`,
          category: "meteor",
          categoryLabel: `Meteor Shower (IAU #${String(m.iauNumber).padStart(3, "0")})`,
          subtitle: `${rateStr} · ${m.velocityKmS} km/s`,
          azimuthDeg: m.azDeg,
          altitudeDeg: m.altDeg,
          raDeg: m.raDeg,
          decDeg: m.decDeg,
          colorHex: "#ffffff",
          isAboveHorizon: m.status !== "inactive" && m.altDeg >= 0,
        });
      }

      // Observed NASA JPL CNEOS Fireballs (shown under Meteors tab or explicit search)
      if (searchCategory === "meteor" || searchQuery.trim().length > 0) {
        for (const fb of topoFireballs.slice(0, 20)) {
          items.push({
            id: fb.id,
            name: `CNEOS Fireball · ${fb.dateLabel.slice(0, 10)}`,
            category: "fireball",
            categoryLabel: "NASA CNEOS Observed Bolide",
            subtitle: `${fb.impactEnergyKt.toFixed(2)} kt TNT · ${Math.abs(fb.latitude).toFixed(1)}°${fb.latitude >= 0 ? "N" : "S"}, ${Math.abs(fb.longitude).toFixed(1)}°${fb.longitude >= 0 ? "E" : "W"}${fb.altitudeKm !== null ? ` · ${fb.altitudeKm.toFixed(0)}km` : ""}`,
            azimuthDeg: fb.azDeg,
            altitudeDeg: fb.altDeg,
            colorHex: "#fcd34d",
            isAboveHorizon: fb.isLineOfSight,
          });
        }
      }
    }

    const q = searchQuery.trim().toLowerCase();
    return items
      .filter((it) => {
        if (searchCategory === "all") return true;
        if (searchCategory === "meteor") return it.category === "meteor" || it.category === "fireball";
        return it.category === searchCategory;
      })
      .filter(
        (it) =>
          !q ||
          it.name.toLowerCase().includes(q) ||
          it.subtitle.toLowerCase().includes(q) ||
          it.id.toLowerCase().includes(q),
      )
      .sort((a, b) => Number(b.isAboveHorizon) - Number(a.isAboveHorizon));
  }, [
    solarState,
    topoMoon,
    topoPlanets,
    constellations,
    topoNebulae,
    topoStars,
    topoSats,
    topoComets,
    topoMeteors,
    allTopoMeteors,
    topoFireballs,
    searchQuery,
    searchCategory,
    isMobileGated,
  ]);

  const handleSelectSearchItem = useCallback(
    (item: SkySearchItem) => {
      setIsSearchOpen(false);
      if (item.altitudeDeg < 0) {
        setShowGround(false);
      }

      if (item.id === "sun") {
        setSelectedTarget({
          id: "sun",
          name: "Sun",
          type: "sun",
          azimuthDeg: item.azimuthDeg,
          altitudeDeg: item.altitudeDeg,
          mag: -26.74,
          colorHex: "#fef08a",
        });
      } else if (item.id === "moon") {
        setSelectedTarget({
          id: "moon",
          name: "Moon",
          type: "moon",
          azimuthDeg: item.azimuthDeg,
          altitudeDeg: item.altitudeDeg,
          raDeg: item.raDeg,
          decDeg: item.decDeg,
          mag: topoMoon.mag,
          colorHex: "#f8fafc",
          phaseDeg: topoMoon.phaseDeg,
          illuminationFraction: topoMoon.illuminationFraction,
        });
      } else if (item.category === "constellation") {
        const prof = getConstellationProfile(item.id || item.name) ?? undefined;
        setSelectedTarget({
          id: item.id,
          name: item.name,
          type: "constellation",
          azimuthDeg: item.azimuthDeg,
          altitudeDeg: item.altitudeDeg,
          raDeg: item.raDeg,
          decDeg: item.decDeg,
          mag: NaN,
          colorHex: "#38bdf8",
          constellationProfile: prof,
        });
      } else if (item.category === "nebula") {
        const neb = topoNebulae.find((n) => n.id === item.id);
        setSelectedTarget({
          id: item.id,
          name: neb?.name || item.name,
          type: "nebula",
          azimuthDeg: item.azimuthDeg,
          altitudeDeg: item.altitudeDeg,
          raDeg: item.raDeg,
          decDeg: item.decDeg,
          mag: item.mag ?? 5,
          colorHex: item.colorHex ?? "#ec4899",
          nebulaInfo: neb,
        });
      } else if (item.category === "comet") {
        const comet = topoComets.find((c) => c.id === item.id);
        setShowComets(true);
        setSelectedTarget({
          id: item.id,
          name: comet?.name || item.name,
          type: "comet",
          azimuthDeg: comet?.azimuthDeg ?? item.azimuthDeg,
          altitudeDeg: comet?.altitudeDeg ?? item.altitudeDeg,
          raDeg: comet ? comet.raHours * 15 : item.raDeg,
          decDeg: comet?.decDeg ?? item.decDeg,
          mag: comet?.mag ?? item.mag ?? 14,
          colorHex: "#ffffff",
          cometInfo: comet,
        });
      } else if (item.category === "meteor") {
        const meteor = allTopoMeteors.find((m) => m.id === item.id);
        setShowMeteors(true);
        setSelectedTarget({
          id: item.id,
          name: meteor?.name || item.name,
          type: "meteor",
          azimuthDeg: meteor?.azDeg ?? item.azimuthDeg,
          altitudeDeg: meteor?.altDeg ?? item.altitudeDeg,
          raDeg: meteor?.raDeg ?? item.raDeg,
          decDeg: meteor?.decDeg ?? item.decDeg,
          mag: NaN,
          colorHex: "#ffffff",
          meteorInfo: meteor,
        });
      } else if (item.category === "fireball") {
        const fb = topoFireballs.find((f) => f.id === item.id);
        setShowMeteors(true);
        setSelectedTarget({
          id: item.id,
          name: fb ? `CNEOS Fireball (${fb.dateLabel.slice(0, 10)})` : item.name,
          type: "fireball",
          azimuthDeg: fb?.azDeg ?? item.azimuthDeg,
          altitudeDeg: fb?.altDeg ?? item.altitudeDeg,
          mag: NaN,
          colorHex: "#fcd34d",
          fireballInfo: fb,
        });
      } else if (item.category === "satellite") {
        const sat =
          topoSats.satellites.find((s) => s.id === item.id) ??
          topoSats.flagshipSatellites.find((s) => s.id === item.id);
        setShowSatellites(true);
        setSelectedTarget({
          id: item.id,
          name: item.name,
          type: "satellite",
          azimuthDeg: item.azimuthDeg,
          altitudeDeg: item.altitudeDeg,
          mag: 1,
          colorHex: item.colorHex ?? "#10b981",
          satelliteInfo: sat,
        });
      } else {
        setSelectedTarget({
          id: item.id,
          name: item.name,
          type: item.category === "planet" ? "planet" : "star",
          azimuthDeg: item.azimuthDeg,
          altitudeDeg: item.altitudeDeg,
          raDeg: item.raDeg,
          decDeg: item.decDeg,
          mag: item.mag ?? 1,
          colorHex: item.colorHex ?? "#ffffff",
        });
      }

      // If Live Gyro is ON, keep Gyro active and engage the 3D directional finder arrow!
      // When Gyro is OFF (desktop / manual mode), smoothly fly the camera directly to the target.
      if (!gyroEnabledRef.current) {
        flyCameraTo(item.azimuthDeg, item.altitudeDeg);
      } else {
        wasGyroTargetLockedRef.current = false;
        void triggerLightHaptic();
      }
    },
    [flyCameraTo, topoMoon, topoNebulae, topoSats, topoComets, allTopoMeteors, topoFireballs],
  );

  /** Locks onto the Moon (search target reticle + telemetry + camera/gyro guide) at any given timestamp. */
  const locateMoonAtDate = useCallback(
    (targetDate: Date, loc: ObserverLocation) => {
      const obsElev = loc.elevationMeters ?? 10;
      const computed = computeTopocentricBodies(targetDate, loc.latitude, loc.longitude, obsElev);
      const moon = computed.moon;
      if (moon.altitudeDeg < 0) setShowGround(false);
      setSelectedTarget({
        id: "moon",
        name: "Moon",
        type: "moon",
        azimuthDeg: moon.azimuthDeg,
        altitudeDeg: moon.altitudeDeg,
        raDeg: moon.raDeg,
        decDeg: moon.decDeg,
        mag: moon.mag,
        colorHex: "#f8fafc",
        phaseDeg: moon.phaseDeg,
        illuminationFraction: moon.illuminationFraction,
      });
      if (gyroEnabledRef.current) {
        wasGyroTargetLockedRef.current = false;
        void triggerLightHaptic();
      } else {
        flyCameraTo(moon.azimuthDeg, moon.altitudeDeg);
      }
    },
    [flyCameraTo],
  );

  // ── Native Android Hardware Back Button Modal/Popover Stack Handler ───────
  useEffect(() => {
    const onNativeBack = (e: Event) => {
      if (viewMode) {
        e.preventDefault();
        setShowRestoreHint(false);
        setViewMode(false);
        return;
      }
      if (isSearchOpen) {
        e.preventDefault();
        setIsSearchOpen(false);
        return;
      }
      if (isLocationModalOpen) {
        e.preventDefault();
        setIsLocationModalOpen(false);
        return;
      }
      if (isTimeModalOpen) {
        e.preventDefault();
        setIsTimeModalOpen(false);
        return;
      }
      if (isObservingModalOpen) {
        e.preventDefault();
        setIsObservingModalOpen(false);
        return;
      }
      if (isGyroCalibrationOpen) {
        e.preventDefault();
        setIsGyroCalibrationOpen(false);
        return;
      }
      if (mobilePopover) {
        e.preventDefault();
        setMobilePopover(mobilePopover === "menu" ? null : "menu");
        return;
      }
      if (selectedTarget) {
        e.preventDefault();
        setSelectedTarget(null);
      }
    };
    window.addEventListener("cakrapala:back", onNativeBack);
    return () => window.removeEventListener("cakrapala:back", onNativeBack);
  }, [
    mobilePopover,
    isSearchOpen,
    isLocationModalOpen,
    isTimeModalOpen,
    isObservingModalOpen,
    isGyroCalibrationOpen,
    selectedTarget,
    viewMode,
  ]);

  // ── Keyboard Shortcuts ─────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") {
        if (e.key === "Escape") {
          setIsSearchOpen(false);
          setIsLocationModalOpen(false);
          setIsTimeModalOpen(false);
          setIsObservingModalOpen(false);
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMobilePopover(null);
        setIsSearchOpen((p) => !p);
      } else if (e.key === "/") {
        e.preventDefault();
        setMobilePopover(null);
        setIsSearchOpen(true);
      } else if (e.key === "Escape") {
        setMobilePopover(null);
        setShowRestoreHint(false);
        setViewMode(false);
        setIsSearchOpen(false);
        setIsLocationModalOpen(false);
        setIsTimeModalOpen(false);
        setIsObservingModalOpen(false);
        setSelectedTarget(null);
      } else if (e.key.toLowerCase() === "a") {
        setShowAtmosphere((p) => !p);
      } else if (e.key.toLowerCase() === "c") {
        setShowConstellations((p) => !p);
      } else if (e.key.toLowerCase() === "g") {
        setShowGround((p) => !p);
      } else if (e.key.toLowerCase() === "z") {
        setShowAzimuthGrid((p) => !p);
      } else if (e.key.toLowerCase() === "e") {
        setShowEquatorialGrid((p) => !p);
      } else if (e.key === " " && tag !== "BUTTON" && tag !== "A") {
        e.preventDefault();
        setWarpSpeed((p) => (p === 0 ? 6 : 0));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ═══════════════════════════════════════════════════════════════════════════
  // PERSISTENT THREE.JS WEBGL OBSERVATORY SCENE (ZERO PER-FRAME LEAKS)
  // ═══════════════════════════════════════════════════════════════════════════
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    const skyWorldGroup = new THREE.Group();
    skyWorldGroup.name = "sky_world_group";
    scene.add(skyWorldGroup);

    // Shared VR conformal Möbius full-sky zoom & VR night-vision uniforms (no-op outside VR)
    const vrZoomUniforms = {
      uVrZoom: { value: 1.0 },
      uVrZoomAnchor: { value: new THREE.Vector3(0, 0.25, -0.968).normalize() },
      uVrNightVision: { value: 0.0 },
    };
    const attachVrZoomToMaterial = (mat: THREE.Material) => {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uVrZoom = vrZoomUniforms.uVrZoom;
        shader.uniforms.uVrZoomAnchor = vrZoomUniforms.uVrZoomAnchor;
        shader.vertexShader =
          `uniform float uVrZoom;\nuniform vec3 uVrZoomAnchor;\n${GLSL_MOBIUS_SKY_ZOOM}\n` +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            if (uVrZoom > 1.0001) {
              float rSky = length(transformed);
              if (rSky > 1.0) {
                transformed = mobiusZoomDir(transformed / rSky, uVrZoomAnchor, uVrZoom) * rSky;
              }
            }`,
          );
      };
      mat.customProgramCacheKey = () => "bumantara-vr-mobius-zoom-v1";
    };

    const camera = new THREE.PerspectiveCamera(camFovRef.current, width / height, 0.1, 2200);
    camera.position.set(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    const tierProfile = probeWebGLDeviceTier(renderer.getContext());
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, tierProfile.maxPixelRatio));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    if (tierProfile.advisoryWarning) {
      queueMicrotask(() => setDeviceWarning(tierProfile.advisoryWarning));
    }

    const texLoader = new THREE.TextureLoader();

    // 1. 8K ESO Milky Way Panorama + Physical Atmospheric Scattering Sky Dome (graceful 2K fallback if offline)
    const loadTexWithFallback = (
      primaryUrl: string,
      fallbackUrl: string,
      onApply: (tex: THREE.Texture) => void,
    ): THREE.Texture => {
      const tex = texLoader.load(
        primaryUrl,
        undefined,
        undefined,
        () => {
          const fb = texLoader.load(fallbackUrl);
          fb.colorSpace = THREE.SRGBColorSpace;
          fb.anisotropy = renderer.capabilities.getMaxAnisotropy();
          onApply(fb);
        },
      );
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      return tex;
    };

    const mwTex = loadTexWithFallback(
      "/textures/milkyway_8k.webp",
      "/textures/milkyway.jpg",
      (fb) => {
        fb.wrapS = THREE.RepeatWrapping;
        fb.wrapT = THREE.ClampToEdgeWrapping;
        skyDomeMat.uniforms.uMilkyWayTex.value = fb;
      },
    );
    mwTex.wrapS = THREE.RepeatWrapping;
    mwTex.wrapT = THREE.ClampToEdgeWrapping;

    const skyDomeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color("#02050d") },
        uMid: { value: new THREE.Color("#050b18") },
        uHorizon: { value: new THREE.Color("#0c1528") },
        uSunDir: { value: new THREE.Vector3(0, -1, 0) },
        uSunAlt: { value: -30.0 },
        uEclipseTotality: { value: 0.0 },
        uShowAtmosphere: { value: 1.0 },
        uShowMilkyWay: { value: 1.0 },
        uHorToGal: { value: new THREE.Matrix3() },
        uMilkyWayTex: { value: mwTex },
        uVrZoom: vrZoomUniforms.uVrZoom,
        uVrZoomAnchor: vrZoomUniforms.uVrZoomAnchor,
        uVrNightVision: vrZoomUniforms.uVrNightVision,
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform float uSunAlt;
        uniform float uEclipseTotality;
        uniform float uShowAtmosphere;
        uniform float uShowMilkyWay;
        uniform mat3 uHorToGal;
        uniform sampler2D uMilkyWayTex;
        uniform float uVrZoom;
        uniform vec3 uVrZoomAnchor;
        uniform float uVrNightVision;
        varying vec3 vDir;
        ${GLSL_MOBIUS_SKY_ZOOM}

        void main() {
          vec3 n = mobiusUnzoomDir(normalize(vDir), uVrZoomAnchor, uVrZoom);
          float y = clamp(n.y, 0.0, 1.0);

          // Linear deep-space baseline sky
          vec3 deepCol = mix(vec3(0.0018, 0.0038, 0.011), vec3(0.0005, 0.0012, 0.0035), pow(y, 0.6));

          // Physical atmospheric scattering gradient when Atmosphere is ON
          vec3 skyCol = deepCol;
          if (uShowAtmosphere > 0.5) {
            float yCurve = pow(y, 0.52);
            skyCol = mix(uHorizon, uMid, smoothstep(0.0, 0.40, yCurve));
            skyCol = mix(skyCol, uZenith, smoothstep(0.30, 0.96, yCurve));

            // Soft natural Rayleigh / Mie atmospheric solar scattering (no blown-out glare circle)
            if (uSunAlt > -18.0) {
              float sunDot = max(dot(n, normalize(uSunDir)), 0.0);
              float wideGlow = pow(sunDot, 3.2) * 0.14;
              float midGlow = pow(sunDot, 16.0) * 0.10;
              float altFactor = clamp((uSunAlt + 18.0) / 26.0, 0.0, 1.0);
              float twilightFactor = 1.0 - clamp(uSunAlt / 14.0, 0.0, 1.0);

              vec3 duskCol = mix(vec3(0.18, 0.03, 0.04), vec3(0.85, 0.24, 0.06), clamp((uSunAlt + 10.0) / 10.0, 0.0, 1.0));
              duskCol = mix(duskCol, vec3(0.92, 0.96, 1.0), clamp(uSunAlt / 12.0, 0.0, 1.0));

              float horizBelt = exp(-pow(y * 5.2, 2.0)) * (wideGlow + 0.08) * twilightFactor * 0.55;
              skyCol += (duskCol * (wideGlow + midGlow) * (1.0 - uEclipseTotality * 0.85) + vec3(0.85, 0.25, 0.06) * horizBelt) * altFactor;
            }

            // Total Solar Eclipse twilight darkening (360-degree sunset horizon glow + deep indigo zenith)
            if (uEclipseTotality > 0.01) {
              vec3 eclZenith = vec3(0.004, 0.010, 0.032);
              vec3 eclHorizon = vec3(0.16, 0.07, 0.05);
              vec3 eclSky = mix(eclHorizon, eclZenith, smoothstep(0.0, 0.35, y));
              skyCol = mix(skyCol, eclSky, uEclipseTotality);
            }
          }

          // Exact 8K ESO Milky Way via precessed IAU HOR -> GAL 3x3 matrix
          if (uShowMilkyWay > 0.5) {
            // Three.js interior dome (North=+Z, West=+X, Up=+Y) -> astronomy-engine HOR (x=North, y=West, z=Up)
            vec3 vHor = vec3(n.z, n.x, n.y);
            vec3 vGal = normalize(uHorToGal * vHor);

            float l = atan(vGal.y, vGal.x); // [-PI, PI], Galactic Center at l = 0
            float b = asin(clamp(vGal.z, -1.0, 1.0));

            // ESO panorama: Galactic Center at u=0.5, longitude l increases LEFTWARD
            float u = fract(0.5 - l / 6.28318530718);
            float v = clamp(b / 3.14159265359 + 0.5, 0.001, 0.999);

            vec3 mwTex = texture2D(uMilkyWayTex, vec2(u, v)).rgb;
            vec3 mwRGB = pow(mwTex, vec3(1.12)) * 0.88;

            // Fade Milky Way realistically in bright daytime when Atmosphere is ON (reappears in eclipse totality)
            float dayVis = 1.0;
            if (uShowAtmosphere > 0.5) {
              if (uSunAlt > 0.0) {
                dayVis = uEclipseTotality * 0.55;
              } else if (uSunAlt > -16.0) {
                dayVis = mix(1.0, 0.0, clamp((uSunAlt + 16.0) / 16.0, 0.0, 1.0));
              }
            }
            skyCol += mwRGB * dayVis;
          }

          // Subtle nadir tone below horizon when Ground is OFF
          if (n.y < 0.0) {
            skyCol = mix(skyCol, vec3(0.001, 0.002, 0.006), clamp(-n.y * 0.75, 0.0, 0.75));
          }
          if (uVrNightVision > 0.5) {
            float lum = dot(skyCol, vec3(0.2126, 0.7152, 0.0722));
            skyCol = vec3(lum * 1.15, lum * 0.12, lum * 0.06);
          }

          gl_FragColor = vec4(skyCol, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_SPHERE_RADIUS, 64, 48), skyDomeMat);
    skyWorldGroup.add(skyMesh);

    // 2. Bumantara volcanic uplands: cylindrical skyline and a planar foreground at the nadir.
    const landscapeGroup = new THREE.Group();
    const horizonTex = texLoader.load("/textures/bumantara-uplands.webp");
    horizonTex.colorSpace = THREE.SRGBColorSpace;
    horizonTex.wrapS = THREE.RepeatWrapping;
    horizonTex.wrapT = THREE.ClampToEdgeWrapping;
    // LinearFilter without mipmaps guarantees zero branch-cut seam artifact at any azimuth
    horizonTex.generateMipmaps = false;
    horizonTex.minFilter = THREE.LinearFilter;
    horizonTex.magFilter = THREE.LinearFilter;

    const groundCapTex = texLoader.load("/textures/bumantara-volcanic-soil.webp");
    groundCapTex.colorSpace = THREE.SRGBColorSpace;
    groundCapTex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

    const landscapeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uHorizonMap: { value: horizonTex },
        uGroundMap: { value: groundCapTex },
        uMoonlight: { value: 0.0 },
        uSunAlt: { value: 30.0 },
        uEclipseTotality: { value: 0.0 },
        uShowAtmosphere: { value: 1.0 },
        uHorizonCol: { value: new THREE.Color("#b8ddff") },
        uVrZoom: vrZoomUniforms.uVrZoom,
        uVrZoomAnchor: vrZoomUniforms.uVrZoomAnchor,
        uVrNightVision: vrZoomUniforms.uVrNightVision,
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uHorizonMap;
        uniform sampler2D uGroundMap;
        uniform float uMoonlight;
        uniform float uSunAlt;
        uniform float uEclipseTotality;
        uniform float uShowAtmosphere;
        uniform vec3 uHorizonCol;
        uniform float uVrZoom;
        uniform vec3 uVrZoomAnchor;
        uniform float uVrNightVision;
        varying vec3 vWorldDir;
        ${GLSL_MOBIUS_SKY_ZOOM}

        const float PI = 3.14159265359;
        const float TWO_PI = 6.28318530718;

        void main() {
          vec3 d = mobiusUnzoomDir(normalize(vWorldDir), uVrZoomAnchor, uVrZoom);
          float altDeg = degrees(asin(clamp(d.y, -1.0, 1.0)));
          if (altDeg > 23.5) discard;

          // The panorama spans -33.5° to +23.5°. North meets itself at the wrapped U edge.
          vec3 baseRgb;
          float alpha = 1.0;
          if (altDeg > -33.5) {
            float u = atan(-d.x, d.z) / TWO_PI;
            vec4 band = texture2D(uHorizonMap, vec2(u, (altDeg + 33.5) / 57.0));
            baseRgb = band.rgb;
            alpha = band.a;
            if (alpha < 0.01) discard;
          }

          // Project onto a horizontal plane so the soil keeps its scale through the pole.
          if (altDeg < -21.0) {
            vec2 groundUv = d.xz / -d.y;
            vec3 soil = texture2D(uGroundMap, vec2(0.5) + groundUv * 0.18).rgb;
            if (altDeg <= -33.5) {
              baseRgb = soil;
            } else {
              baseRgb = mix(soil, baseRgb, smoothstep(-33.5, -21.0, altDeg));
            }
          }

          // Recolour the ochre grasses while retaining neutral stone and distant blue ridges.
          float warmth = (baseRgb.r - baseRgb.b) / max(baseRgb.r, 0.015);
          float grass = smoothstep(0.10, 0.43, warmth)
                     * smoothstep(0.40, 0.73, baseRgb.g / max(baseRgb.r, 0.015));
          float luminance = dot(baseRgb, vec3(0.2126, 0.7152, 0.0722));
          vec3 meadow = luminance * vec3(0.60, 1.27, 0.37);
          baseRgb = mix(baseRgb, meadow, grass * 0.94);

          float daylight = smoothstep(-7.0, 8.0, uSunAlt);
          float dusk = smoothstep(-14.0, -3.0, uSunAlt) * (1.0 - smoothstep(1.0, 10.0, uSunAlt));
          float eclipseDim = 1.0 - uEclipseTotality * 0.78;
          float nightExposure = mix(0.42, 0.55, uMoonlight);
          float exposure = mix(nightExposure, 1.10, daylight) * eclipseDim;
          vec3 tint = mix(vec3(0.85, 0.94, 1.06), vec3(1.02, 1.0, 0.97), daylight);
          tint = mix(tint, vec3(1.06, 0.90, 0.78), dusk * 0.40);
          vec3 col = baseRgb * tint * exposure;
          // Diffuse night-sky light keeps the near terrain readable on dark displays.
          col += vec3(0.009, 0.013, 0.017) * (1.0 - daylight);
          float haze = smoothstep(-3.0, 6.0, altDeg) * uShowAtmosphere * eclipseDim;
          col = mix(col, uHorizonCol, haze * mix(0.01, 0.085, daylight));
          if (uVrNightVision > 0.5) {
            float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
            col = vec3(lum * 1.12, lum * 0.12, lum * 0.06);
          }

          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const landscapeMesh = new THREE.Mesh(
      new THREE.SphereGeometry(GROUND_RADIUS, 128, 64),
      landscapeMat,
    );
    landscapeMesh.renderOrder = 25;
    landscapeGroup.add(landscapeMesh);

    // Hairline Horizon Ring at exact Alt = 0° (visible when Ground is OFF or Azimuth grid is ON)
    const isMobileSkyPrestige = IS_MOBILE_BUILD || isCapacitorNative();
    const horizPts: number[] = [];
    for (let i = 0; i <= 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      horizPts.push(GROUND_RADIUS * Math.sin(a), 0, GROUND_RADIUS * Math.cos(a));
    }
    const horizGeom = new THREE.BufferGeometry();
    horizGeom.setAttribute("position", new THREE.Float32BufferAttribute(horizPts, 3));
    const horizRingMat = new THREE.LineBasicMaterial({
      color: isMobileSkyPrestige ? 0xe8c682 : 0x38bdf8,
      transparent: true,
      opacity: isMobileSkyPrestige ? 0.34 : 0.28,
    });
    attachVrZoomToMaterial(horizRingMat);
    const horizRing = new THREE.LineLoop(horizGeom, horizRingMat);
    skyWorldGroup.add(horizRing);
    skyWorldGroup.add(landscapeGroup);

    // 3A. Precision Azimuthal (Horizontal Az/Alt) Coordinate Grid + Local Meridian
    const azimuthGridGroup = new THREE.Group();
    azimuthGridGroup.visible = false;
    {
      const azGridPts: number[] = [];
      const meridianPts: number[] = [];
      // Altitude parallels every 15° from -75° to +75°
      for (let alt = -75; alt <= 75; alt += 15) {
        if (alt === 0) continue;
        for (let az = 0; az < 360; az += 3) {
          const p1 = azAltToVec3(az, alt, GRID_LAYER_RADIUS);
          const p2 = azAltToVec3(az + 3, alt, GRID_LAYER_RADIUS);
          azGridPts.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
        }
      }
      // Azimuth meridians every 15° (North-South Local Meridian 0°/180° highlighted separately)
      for (let az = 0; az < 360; az += 15) {
        const isLocalMeridian = az === 0 || az === 180;
        const target = isLocalMeridian ? meridianPts : azGridPts;
        for (let alt = -87; alt < 87; alt += 3) {
          const p1 = azAltToVec3(az, alt, GRID_LAYER_RADIUS);
          const p2 = azAltToVec3(az, alt + 3, GRID_LAYER_RADIUS);
          target.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
        }
      }
      const gGeom = new THREE.BufferGeometry();
      gGeom.setAttribute("position", new THREE.Float32BufferAttribute(azGridPts, 3));
      azimuthGridGroup.add(
        new THREE.LineSegments(
          gGeom,
          new THREE.LineBasicMaterial({
            color: isMobileSkyPrestige ? 0xcbdcf5 : 0x38bdf8,
            transparent: true,
            opacity: isMobileSkyPrestige ? 0.14 : 0.20,
          }),
        ),
      );

      const mGeom = new THREE.BufferGeometry();
      mGeom.setAttribute("position", new THREE.Float32BufferAttribute(meridianPts, 3));
      azimuthGridGroup.add(
        new THREE.LineSegments(
          mGeom,
          new THREE.LineBasicMaterial({
            color: isMobileSkyPrestige ? 0xe8c682 : 0x22d3ee,
            transparent: true,
            opacity: isMobileSkyPrestige ? 0.45 : 0.55,
          }),
        ),
      );
    }
    azimuthGridGroup.traverse((obj) => {
      if (obj instanceof THREE.Line && obj.material instanceof THREE.Material) {
        attachVrZoomToMaterial(obj.material);
      }
    });
    skyWorldGroup.add(azimuthGridGroup);

    // 3B. Precision Equatorial (RA/Dec) Coordinate Grid + Celestial Equator + Golden Ecliptic
    const equatorialGridGroup = new THREE.Group();
    equatorialGridGroup.visible = false;
    const eqGridGeom = new THREE.BufferGeometry();
    equatorialGridGroup.add(
      new THREE.LineSegments(
        eqGridGeom,
        new THREE.LineBasicMaterial({
          color: isMobileSkyPrestige ? 0xb7c9e8 : 0x818cf8,
          transparent: true,
          opacity: isMobileSkyPrestige ? 0.16 : 0.24,
        }),
      ),
    );
    const eqEquatorGeom = new THREE.BufferGeometry();
    equatorialGridGroup.add(
      new THREE.LineLoop(
        eqEquatorGeom,
        new THREE.LineBasicMaterial({
          color: isMobileSkyPrestige ? 0xdbeafe : 0x60a5fa,
          transparent: true,
          opacity: isMobileSkyPrestige ? 0.48 : 0.72,
        }),
      ),
    );
    const eclipticGeom = new THREE.BufferGeometry();
    equatorialGridGroup.add(
      new THREE.LineLoop(
        eclipticGeom,
        new THREE.LineBasicMaterial({
          color: isMobileSkyPrestige ? 0xe8c682 : 0xfbbf24,
          transparent: true,
          opacity: isMobileSkyPrestige ? 0.52 : 0.62,
        }),
      ),
    );
    equatorialGridGroup.traverse((obj) => {
      if (obj instanceof THREE.Line && obj.material instanceof THREE.Material) {
        attachVrZoomToMaterial(obj.material);
      }
    });
    skyWorldGroup.add(equatorialGridGroup);

    // 4. Persistent Yale BSC5 Starfield (2,887 Stars — updated in-place, zero GC)
    const starGeom = new THREE.BufferGeometry();
    const starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uBright: { value: 1.0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uVrZoom: vrZoomUniforms.uVrZoom,
        uVrZoomAnchor: vrZoomUniforms.uVrZoomAnchor,
      },
      vertexShader: `
        attribute float aMag;
        attribute vec3 aColor;
        varying vec3 vColor;
        varying float vMag;
        uniform float uBright;
        uniform float uPixelRatio;
        uniform float uVrZoom;
        uniform vec3 uVrZoomAnchor;
        ${GLSL_MOBIUS_SKY_ZOOM}
        void main() {
          vColor = aColor;
          vMag = aMag;
          vec3 pos = position;
          float zoomBoost = 1.0;
          if (uVrZoom > 1.0001) {
            float r = length(pos);
            if (r > 1.0) {
              pos = mobiusZoomDir(pos / r, uVrZoomAnchor, uVrZoom) * r;
            }
            zoomBoost = mix(1.0, 1.35, clamp((uVrZoom - 1.0) / 7.0, 0.0, 1.0));
          }
          float b = max(0.0, 5.8 - aMag);
          float ptSize = (3.45 + pow(b, 1.38) * 1.70) * uPixelRatio * zoomBoost;
          gl_PointSize = clamp(ptSize, 3.0 * uPixelRatio, 28.0 * uPixelRatio);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vMag;
        uniform float uBright;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float d = length(c);
          if (d > 0.5) discard;
          float core = smoothstep(0.42, 0.04, d);
          float pinpoint = exp(-d * d * 24.0);
          float halo = exp(-d * 5.0) * (vMag < 2.2 ? 0.58 : 0.22);
          // In daytime Atmosphere mode (uBright < 0.7), keep bright stars (mag < 3.6) crisp & legible on blue sky
          float dayMagMask = (uBright < 0.7) ? smoothstep(4.2, 1.6, vMag) : 1.0;
          float effectiveBright = mix(uBright * 0.45, max(uBright, 0.88), dayMagMask);
          float alpha = clamp((core * 0.90 + pinpoint * 0.62 + halo) * effectiveBright, 0.0, 1.0);
          vec3 col = mix(vColor, vec3(1.0), smoothstep(0.36, 0.0, d) * ${IS_MOBILE_BUILD ? "0.66" : "0.92"});
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const starPoints = new THREE.Points(starGeom, starMat);
    starPoints.frustumCulled = false;
    skyWorldGroup.add(starPoints);

    // 5. Persistent Constellation Lines (Normal + Highlighted)
    const normalLineGeom = new THREE.BufferGeometry();
    const normalLineMat = new THREE.LineBasicMaterial({
      color: isMobileSkyPrestige ? 0xd6e6ff : 0x7dd3fc,
      transparent: true,
      opacity: isMobileSkyPrestige ? 0.30 : 0.36,
    });
    attachVrZoomToMaterial(normalLineMat);
    const normalLines = new THREE.LineSegments(normalLineGeom, normalLineMat);
    normalLines.frustumCulled = false;
    skyWorldGroup.add(normalLines);

    const hlLineGeom = new THREE.BufferGeometry();
    const hlLineMat = new THREE.LineBasicMaterial({
      color: isMobileSkyPrestige ? 0xe8c682 : 0x38bdf8,
      transparent: true,
      opacity: 0.95,
    });
    attachVrZoomToMaterial(hlLineMat);
    const hlLines = new THREE.LineSegments(hlLineGeom, hlLineMat);
    hlLines.frustumCulled = false;
    skyWorldGroup.add(hlLines);

    // 6. Cached Constellation Mythological Artworks (Exact Precessed J2000 -> HOR)
    const artGroup = new THREE.Group();
    skyWorldGroup.add(artGroup);
    const artCache = new Map<
      string,
      {
        mesh: THREE.Mesh;
        geom: THREE.BufferGeometry;
        mat: THREE.MeshBasicMaterial;
        grid: { ra: number; dec: number }[];
      }
    >();
    const ART_SEGS = 10;

    function getOrCreateArtEntry(key: string, file: string, mapper: ArtworkMapper) {
      const existing = artCache.get(key);
      if (existing) return existing;
      const grid: { ra: number; dec: number }[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      for (let j = 0; j <= ART_SEGS; j++) {
        const v = j / ART_SEGS;
        for (let i = 0; i <= ART_SEGS; i++) {
          const u = i / ART_SEGS;
          grid.push(mapper.toRaDec(u, v));
          // Anchor UVs already use WebGL bottom-up convention (v = 1 - y/512)
          uvs.push(u, v);
        }
      }
      const stride = ART_SEGS + 1;
      for (let j = 0; j < ART_SEGS; j++) {
        for (let i = 0; i < ART_SEGS; i++) {
          const a = j * stride + i;
          const b = a + 1;
          const c = a + stride;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.BufferAttribute(new Float32Array(grid.length * 3), 3));
      geom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geom.setIndex(indices);

      const tex = texLoader.load(`/textures/constellations/${file}`);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        color: 0xbbeeff,
      });
      attachVrZoomToMaterial(mat);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.frustumCulled = false;
      const entry = { mesh, geom, mat, grid };
      artCache.set(key, entry);
      return entry;
    }

    // 7. Persistent Deep Sky Nebulae Group
    const nebulaeGroup = new THREE.Group();
    skyWorldGroup.add(nebulaeGroup);
    const nebulaSpriteMap = new Map<string, THREE.Sprite>();

    // 8. Persistent Distortion-Free Billboarded Solar System Bodies (1:1 Circle Everywhere)
    const bodiesGroup = new THREE.Group();
    skyWorldGroup.add(bodiesGroup);
    const unitPlane = new THREE.PlaneGeometry(1, 1);

    // Sun (unified photosphere + soft seamless corona — rendered behind Moon during eclipses)
    const sunTex = loadTexWithFallback(
      "/textures/planets/hd/sun.webp",
      "/textures/planets/sun.jpg",
      (fb) => {
        sunMat.uniforms.uMap.value = fb;
      },
    );
    const sunMat = createBillboardSphereMaterial(sunTex, {
      size: 62,
      glowColor: "#fde68a",
      mode: "sun",
      glowStrength: 0.85,
    });
    const sunMesh = new THREE.Mesh(unitPlane, sunMat);
    sunMesh.frustumCulled = false;
    sunMesh.renderOrder = 10;
    bodiesGroup.add(sunMesh);

    // Moon (real-time phase shader on distortion-free view-space billboard — renders IN FRONT of Sun for true eclipses!)
    // Angular disc parity: Sun 62 * 0.22 = 13.64 vs Moon 46 * 0.30 = 13.80 (matching ~0.52° real sky diameter)
    const moonTex = texLoader.load("/textures/planets/hd/moon.webp");
    moonTex.colorSpace = THREE.SRGBColorSpace;
    const moonMat = createBillboardSphereMaterial(moonTex, {
      size: 46,
      glowColor: "#e2e8f0",
      mode: "moon",
      glowStrength: 0.42,
    });
    const moonMesh = new THREE.Mesh(unitPlane, moonMat);
    moonMesh.frustumCulled = false;
    moonMesh.renderOrder = 12;
    bodiesGroup.add(moonMesh);

    // 7 Planets (+25% enlarged distortion-free 3D shaded billboards — zero stretching at screen edges!)
    const planetSpecs: Record<string, { size: number; tex: string; fallback: string; glow: string; saturn?: boolean }> = {
      mercury: { size: 19.25, tex: "/textures/planets/hd/mercury.webp", fallback: "/textures/planets/mercury.jpg", glow: "#cbd5e1" },
      venus: { size: 27.5, tex: "/textures/planets/hd/venus.webp", fallback: "/textures/planets/venus.jpg", glow: "#fef08a" },
      mars: { size: 23.4, tex: "/textures/planets/hd/mars.webp", fallback: "/textures/planets/mars.jpg", glow: "#f87171" },
      jupiter: { size: 33.0, tex: "/textures/planets/hd/jupiter.webp", fallback: "/textures/planets/jupiter.jpg", glow: "#fcd34d" },
      saturn: { size: 41.25, tex: "/textures/planets/hd/saturn.webp", fallback: "/textures/planets/saturn.jpg", glow: "#fed7aa", saturn: true },
      uranus: { size: 22.0, tex: "/textures/planets/hd/uranus.webp", fallback: "/textures/planets/uranus.jpg", glow: "#7dd3fc" },
      neptune: { size: 22.0, tex: "/textures/planets/hd/neptune.webp", fallback: "/textures/planets/neptune.jpg", glow: "#818cf8" },
    };
    const planetMeshes: Record<string, { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; baseSize: number }> = {};
    for (const [id, spec] of Object.entries(planetSpecs)) {
      const pTex = loadTexWithFallback(spec.tex, spec.fallback, (fb) => {
        pMat.uniforms.uMap.value = fb;
      });
      const pMat = createBillboardSphereMaterial(pTex, {
        size: spec.size,
        glowColor: spec.glow,
        mode: spec.saturn ? "saturn" : "planet",
        glowStrength: 0.42,
      });
      const pMesh = new THREE.Mesh(unitPlane, pMat);
      pMesh.frustumCulled = false;
      bodiesGroup.add(pMesh);
      planetMeshes[id] = { mesh: pMesh, mat: pMat, baseSize: spec.size };
    }

    // 9. Persistent Live Satellites Group (Distinct Photorealistic Spacecraft Sprites:
    // ISS, Tiangong, Hubble, NOAA, Terra, Starlink vs compact SmallSat silhouette)
    const satellitesGroup = new THREE.Group();
    skyWorldGroup.add(satellitesGroup);
    const satSpriteMatCache = new Map<string, { tex: THREE.Texture; mat: THREE.SpriteMaterial }>();
    const satSpritePool: THREE.Sprite[] = [];
    let lastSatVrNightTint = false;

    const getSatSpriteMaterial = (spritePath: string): THREE.SpriteMaterial => {
      const cached = satSpriteMatCache.get(spritePath);
      if (cached) return cached.mat;
      const tex = texLoader.load(spritePath);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      const isSmallSat = spritePath === DEFAULT_SMALLSAT_SPRITE;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        opacity: isSmallSat ? 0.88 : 1.0,
      });
      satSpriteMatCache.set(spritePath, { tex, mat });
      return mat;
    };

    const getSatBaseScale = (spritePath: string, isSelected: boolean): number => {
      let base = 10.5; // Compact SmallSat silhouette — visibly smaller than flagship spacecraft
      if (spritePath.endsWith("/iss.webp")) base = 27;
      else if (spritePath.endsWith("/tiangong.webp")) base = 25;
      else if (spritePath.endsWith("/hubble.webp")) base = 21.5;
      else if (spritePath.endsWith("/noaa.webp") || spritePath.endsWith("/terra.webp")) base = 19;
      else if (spritePath.endsWith("/starlink.webp")) base = 14.5;
      if (isMobileSkyPrestige) base *= 0.88;
      if (isSelected) base *= 1.32;
      return base;
    };

    const satTrailsGeom = new THREE.BufferGeometry();
    const satTrailsMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.35,
    });
    attachVrZoomToMaterial(satTrailsMat);
    const satTrails = new THREE.LineSegments(satTrailsGeom, satTrailsMat);
    satTrails.frustumCulled = false;
    satellitesGroup.add(satTrails);

    // 10. Stereoscopic VR 3D Comets Group (anti-solar tail oriented billboards; hidden outside VR)
    const vrCometsGroup = new THREE.Group();
    vrCometsGroup.name = "vr_comets_group";
    vrCometsGroup.visible = false;
    skyWorldGroup.add(vrCometsGroup);
    const vrCometTex = texLoader.load("/textures/comet-sprite.png");
    vrCometTex.colorSpace = THREE.SRGBColorSpace;
    const vrCometPlaneGeo = new THREE.PlaneGeometry(1, 224 / 512);
    // Align exact coma peak centroid (0.1428, 0.5016) to local origin so tail sweeps outward cleanly
    vrCometPlaneGeo.translate(0.5 - 0.1428, 0.5016 - 0.5, 0);
    const vrCometMeshMap = new Map<string, THREE.Mesh>();

    const orientVrCometMesh = (
      mesh: THREE.Mesh,
      headDir: THREE.Vector3,
      tailDir: THREE.Vector3,
      radius: number,
      widthScale: number,
    ) => {
      mesh.position.copy(headDir).multiplyScalar(radius);
      const toEye = headDir.clone().negate().normalize();
      const tangentTail = tailDir
        .clone()
        .sub(headDir.clone().multiplyScalar(tailDir.dot(headDir)));
      if (tangentTail.lengthSq() < 1e-6) {
        tangentTail.set(-headDir.z, 0, headDir.x);
      }
      tangentTail.normalize();
      const upVec = new THREE.Vector3().crossVectors(toEye, tangentTail).normalize();
      const basis = new THREE.Matrix4().makeBasis(tangentTail, upVec, toEye);
      mesh.quaternion.setFromRotationMatrix(basis);
      mesh.scale.set(widthScale, widthScale, 1);
    };

    // 11. Stereoscopic VR 3D Meteor Showers & CNEOS Fireballs Group (hidden outside VR)
    const vrMeteorsGroup = new THREE.Group();
    vrMeteorsGroup.name = "vr_meteors_group";
    vrMeteorsGroup.visible = false;
    skyWorldGroup.add(vrMeteorsGroup);
    const vrMeteorTex = texLoader.load("/textures/meteor-sprite.png");
    vrMeteorTex.colorSpace = THREE.SRGBColorSpace;
    const vrMeteorRingGeo = new THREE.RingGeometry(0.32, 0.36, 32);
    const vrMeteorNodeMap = new Map<string, THREE.Group>();

    // ── Sync Function (runs ONLY when skyDataVersionRef changes, NEVER 60x/s!) ──
    let lastSyncedVersion = -1;

    const syncSkyGeometry = () => {
      const {
        solarState: sol,
        eqjToHorRot: rot,
        horToGalRot: h2g,
        topoStars: stars,
        topoMoon: moon,
        topoPlanets: planets,
        constellations: cstl,
        topoNebulae: nebs,
        topoSats: sats,
        topoComets: comets,
        topoMeteors: meteors,
        activeDayFireballs: fireballs,
        visiblePlanetMoons: planetMoons,
      } = astroRef.current;
      const t = togglesRef.current;
      const sel = selectedTargetRef.current;

      // Sky dome uniforms (true sRGB colors converted to linear by THREE.Color & gamma-encoded in shader)
      const alt = sol.altitudeDeg;
      const zCol = new THREE.Color();
      const mCol = new THREE.Color();
      const hCol = new THREE.Color();

      if (alt <= -18) {
        zCol.set("#030712");
        mCol.set("#070f21");
        hCol.set("#0c172b");
      } else if (alt <= -12) {
        const k = (alt + 18) / 6;
        zCol.set("#030712").lerp(new THREE.Color("#071126"), k);
        mCol.set("#070f21").lerp(new THREE.Color("#102042"), k);
        hCol.set("#0c172b").lerp(new THREE.Color("#223257"), k);
      } else if (alt <= -6) {
        const k = (alt + 12) / 6;
        zCol.set("#071126").lerp(new THREE.Color("#0e2554"), k);
        mCol.set("#102042").lerp(new THREE.Color("#244c8a"), k);
        hCol.set("#223257").lerp(new THREE.Color("#734254"), k);
      } else if (alt <= 0) {
        const k = (alt + 6) / 6;
        zCol.set("#0e2554").lerp(new THREE.Color(isMobileSkyPrestige ? "#10326b" : "#1a4c9c"), k);
        mCol.set("#244c8a").lerp(new THREE.Color(isMobileSkyPrestige ? "#275ea3" : "#3c82d4"), k);
        hCol.set("#734254").lerp(new THREE.Color(isMobileSkyPrestige ? "#c9855a" : "#e08b5a"), k);
      } else if (alt <= 12) {
        const k = alt / 12;
        zCol
          .set(isMobileSkyPrestige ? "#10326b" : "#1a4c9c")
          .lerp(new THREE.Color(isMobileSkyPrestige ? "#0e356d" : "#1b60c2"), k);
        mCol
          .set(isMobileSkyPrestige ? "#275ea3" : "#3c82d4")
          .lerp(new THREE.Color(isMobileSkyPrestige ? "#2663a8" : "#4ca0ee"), k);
        hCol
          .set(isMobileSkyPrestige ? "#c9855a" : "#e08b5a")
          .lerp(new THREE.Color(isMobileSkyPrestige ? "#8ebde0" : "#b8ddff"), k);
      } else {
        zCol.set(isMobileSkyPrestige ? "#0e356d" : "#1b60c2");
        mCol.set(isMobileSkyPrestige ? "#2663a8" : "#4ca0ee");
        hCol.set(isMobileSkyPrestige ? "#8ebde0" : "#b8ddff");
      }

      // Real-time Total Solar Eclipse detection from exact topocentric Sun–Moon separation
      const dAltSm = sol.altitudeDeg - moon.altitudeDeg;
      const dAzSm = ((((sol.azimuthDeg - moon.azimuthDeg + 540) % 360) - 180)) * Math.cos(sol.altitudeDeg * DEG2RAD);
      const sunMoonSepDeg = Math.hypot(dAltSm, dAzSm);
      const eclipseTotality =
        sol.altitudeDeg > -1 && sunMoonSepDeg < 0.5
          ? Math.max(0, Math.min(1, (0.5 - sunMoonSepDeg) / 0.42))
          : 0;

      skyDomeMat.uniforms.uZenith.value.copy(zCol);
      skyDomeMat.uniforms.uMid.value.copy(mCol);
      skyDomeMat.uniforms.uHorizon.value.copy(hCol);
      skyDomeMat.uniforms.uSunDir.value.copy(azAltToVec3(sol.azimuthDeg, sol.altitudeDeg, 1).normalize());
      skyDomeMat.uniforms.uSunAlt.value = sol.altitudeDeg;
      skyDomeMat.uniforms.uEclipseTotality.value = eclipseTotality;
      skyDomeMat.uniforms.uShowAtmosphere.value = t.showAtmosphere ? 1.0 : 0.0;
      skyDomeMat.uniforms.uShowMilkyWay.value = t.showMilkyWay ? 1.0 : 0.0;
      // astronomy-engine RotationMatrix applies rot^T * v, so transpose into Matrix3.set (row-major)
      skyDomeMat.uniforms.uHorToGal.value.set(
        h2g[0][0], h2g[1][0], h2g[2][0],
        h2g[0][1], h2g[1][1], h2g[2][1],
        h2g[0][2], h2g[1][2], h2g[2][2],
      );

      // Landscape lighting (bright sunlit daytime even with Atmosphere OFF) & Dual Coordinate Grids visibility
      landscapeGroup.visible = t.showGround;
      landscapeMat.uniforms.uSunAlt.value = sol.altitudeDeg;
      landscapeMat.uniforms.uMoonlight.value =
        Math.max(0, Math.sin(moon.altitudeDeg * DEG2RAD)) * (moon.illuminationFraction ?? 0);
      landscapeMat.uniforms.uEclipseTotality.value = eclipseTotality;
      landscapeMat.uniforms.uShowAtmosphere.value = t.showAtmosphere ? 1.0 : 0.0;
      landscapeMat.uniforms.uHorizonCol.value.copy(hCol);
      horizRing.visible = !t.showGround;
      horizRingMat.opacity = 0.28;
      azimuthGridGroup.visible = t.showAzimuthGrid;
      equatorialGridGroup.visible = t.showEquatorialGrid;

      // Update Precision Equatorial Grid (RA/Dec + Celestial Equator + Golden Ecliptic) via exact Rotation_EQJ_HOR
      if (t.showEquatorialGrid) {
        const eqPts: number[] = [];
        // Declination parallels every 15° (-75°..+75°, excluding 0° Celestial Equator drawn separately)
        for (let dec = -75; dec <= 75; dec += 15) {
          if (dec === 0) continue;
          for (let ra = 0; ra < 360; ra += 4) {
            const p1 = projectJ2000ToHorizontal(ra, dec, rot, GRID_LAYER_RADIUS, true);
            const p2 = projectJ2000ToHorizontal(ra + 4, dec, rot, GRID_LAYER_RADIUS, true);
            eqPts.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
          }
        }
        // Right Ascension hour circles every 1h (15°), from -84° to +84°
        for (let ra = 0; ra < 360; ra += 15) {
          for (let dec = -84; dec < 84; dec += 4) {
            const p1 = projectJ2000ToHorizontal(ra, dec, rot, GRID_LAYER_RADIUS, true);
            const p2 = projectJ2000ToHorizontal(ra, dec + 4, rot, GRID_LAYER_RADIUS, true);
            eqPts.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
          }
        }
        eqGridGeom.setAttribute("position", new THREE.Float32BufferAttribute(eqPts, 3));

        // Highlighted Celestial Equator (Dec = 0°)
        const eqRingPts: number[] = [];
        for (let ra = 0; ra < 360; ra += 2) {
          const p = projectJ2000ToHorizontal(ra, 0, rot, GRID_LAYER_RADIUS, true);
          eqRingPts.push(p.x, p.y, p.z);
        }
        eqEquatorGeom.setAttribute("position", new THREE.Float32BufferAttribute(eqRingPts, 3));

        // Golden Ecliptic Plane (obliquity 23.439291° in J2000 -> HOR)
        const eps = 23.439291 * DEG2RAD;
        const eclPts: number[] = [];
        for (let lamDeg = 0; lamDeg < 360; lamDeg += 3) {
          const lam = lamDeg * DEG2RAD;
          const x = Math.cos(lam);
          const y = Math.sin(lam) * Math.cos(eps);
          const z = Math.sin(lam) * Math.sin(eps);
          const ra = (((Math.atan2(y, x) * 180) / Math.PI) % 360 + 360) % 360;
          const dec = (Math.asin(Math.max(-1, Math.min(1, z))) * 180) / Math.PI;
          const p = projectJ2000ToHorizontal(ra, dec, rot, GRID_LAYER_RADIUS, true);
          eclPts.push(p.x, p.y, p.z);
        }
        eclipticGeom.setAttribute("position", new THREE.Float32BufferAttribute(eclPts, 3));
      }

      // Daylight star dimming when atmosphere is enabled (bright constellation stars remain clearly visible!)
      const isBrightDay = t.showAtmosphere && sol.altitudeDeg > 0 && eclipseTotality < 0.7;
      starMat.uniforms.uBright.value = isBrightDay
        ? 0.52
        : t.showAtmosphere && sol.altitudeDeg > -12 && eclipseTotality < 0.7
          ? 0.78
          : 1.0;

      // Update Stars buffer in-place
      const sPos = new Float32Array(stars.length * 3);
      const sCol = new Float32Array(stars.length * 3);
      const sMag = new Float32Array(stars.length);
      const tmpColor = new THREE.Color();
      for (let i = 0; i < stars.length; i++) {
        const st = stars[i];
        sPos[i * 3] = st.pos3D.x;
        sPos[i * 3 + 1] = st.pos3D.y;
        sPos[i * 3 + 2] = st.pos3D.z;
        tmpColor.set(st.colorHex);
        sCol[i * 3] = tmpColor.r;
        sCol[i * 3 + 1] = tmpColor.g;
        sCol[i * 3 + 2] = tmpColor.b;
        sMag[i] = st.mag;
      }
      starGeom.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
      starGeom.setAttribute("aColor", new THREE.BufferAttribute(sCol, 3));
      starGeom.setAttribute("aMag", new THREE.BufferAttribute(sMag, 1));

      // Update Constellation Stick Figures (single clean 3D pass!) & Artworks
      artGroup.clear();
      if (t.showConstellations) {
        const normArr: number[] = [];
        const hlArr: number[] = [];
        const isSelConstel = sel?.type === "constellation";

        for (const con of cstl) {
          const isThisSel =
            isSelConstel &&
            (sel?.id.toLowerCase() === con.abbreviation.toLowerCase() ||
              sel?.name.toLowerCase() === con.name.toLowerCase());

          for (const seg of con.segments) {
            const targetArr = isThisSel ? hlArr : normArr;
            targetArr.push(
              seg[0].x, seg[0].y, seg[0].z,
              seg[1].x, seg[1].y, seg[1].z,
            );
          }

          // Constellation Artwork aligned via exact precessed J2000 -> HOR
          const isArgoSub = con.abbreviation === "Pup" || con.abbreviation === "Vel";
          if ((t.showArt || isThisSel) && (!isArgoSub || isThisSel)) {
            const artKey = isArgoSub ? "Car" : con.abbreviation || con.name;
            const prof = getConstellationProfile(artKey);
            const mapper = getArtworkMapper(artKey, prof);
            const artFile =
              prof?.artworkFile ||
              (isArgoSub ? "argonavis.webp" : `${con.name.toLowerCase().replace(/\s+/g, "-")}.webp`);
            if (mapper) {
              const entry = getOrCreateArtEntry(artKey.toLowerCase(), artFile, mapper);
              const posAttr = entry.geom.getAttribute("position") as THREE.BufferAttribute;
              for (let k = 0; k < entry.grid.length; k++) {
                const g = entry.grid[k];
                const p = projectJ2000ToHorizontal(g.ra, g.dec, rot, CONSTELLATION_ART_RADIUS, true);
                posAttr.setXYZ(k, p.x, p.y, p.z);
              }
              posAttr.needsUpdate = true;
              entry.mat.opacity = isThisSel ? 0.98 : isBrightDay ? 0.36 : 0.68;
              entry.mat.color.set(isThisSel ? 0xe0f7ff : 0xbbeeff);
              artGroup.add(entry.mesh);
            }
          }
        }

        normalLineGeom.setAttribute("position", new THREE.Float32BufferAttribute(normArr, 3));
        hlLineGeom.setAttribute("position", new THREE.Float32BufferAttribute(hlArr, 3));
        normalLineMat.color.set(
          isMobileSkyPrestige
            ? isBrightDay
              ? 0xe2eeff
              : 0xcbe0ff
            : isBrightDay
              ? 0xe0f2fe
              : 0x7dd3fc,
        );
        normalLineMat.opacity = isMobileSkyPrestige
          ? isBrightDay
            ? 0.34
            : 0.30
          : isBrightDay
            ? 0.44
            : 0.38;
        normalLines.visible = true;
        hlLines.visible = hlArr.length > 0;
      } else {
        normalLines.visible = false;
        hlLines.visible = false;
      }

      // Update Deep Sky Nebulae sprites (reused from map!)
      nebulaeGroup.visible = t.showNebulae;
      if (t.showNebulae) {
        for (const neb of nebs) {
          let spr = nebulaSpriteMap.get(neb.id);
          if (!spr) {
            spr = new THREE.Sprite(
              new THREE.SpriteMaterial({
                map: getRadialGlowTexture(neb.colorHex, neb.secondaryColorHex),
                blending: THREE.AdditiveBlending,
                transparent: true,
                depthWrite: false,
                opacity: 0.78,
              }),
            );
            const sc = neb.type === "galaxy" ? 34 : neb.type === "planetary_nebula" ? 20 : 28;
            spr.scale.set(sc, sc, 1);
            spr.userData.baseScale = sc;
            nebulaeGroup.add(spr);
            nebulaSpriteMap.set(neb.id, spr);
          }
          spr.position.set(neb.pos3D.x, neb.pos3D.y, neb.pos3D.z);
          spr.userData.basePos = new THREE.Vector3(neb.pos3D.x, neb.pos3D.y, neb.pos3D.z);
          (spr.material as THREE.SpriteMaterial).opacity = isBrightDay ? 0.2 : 0.78;
        }
      }

      // Update Solar System Bodies (distortion-free 1:1 circular billboards)
      bodiesGroup.visible = t.showBodies;
      if (t.showBodies) {
        moonMesh.position.set(moon.pos3D.x, moon.pos3D.y, moon.pos3D.z);
        moonMesh.userData.basePos = new THREE.Vector3(moon.pos3D.x, moon.pos3D.y, moon.pos3D.z);
        moonMesh.userData.baseSize = 46;
        moonMat.uniforms.uSize.value = 46;
        moonMat.uniforms.uPhaseRad.value = ((moon.phaseDeg ?? 180) * DEG2RAD);
        moonMat.uniforms.uGlowStrength.value = Math.max(0.15, (moon.illuminationFraction ?? 0.5) * 0.55);
        moonMat.uniforms.uDayFade.value = isBrightDay ? 0.45 : 1.0;

        const sunPos = azAltToVec3(sol.azimuthDeg, sol.altitudeDeg, BODY_LAYER_RADIUS);
        sunMesh.position.copy(sunPos);
        sunMesh.userData.basePos = sunPos.clone();
        sunMesh.userData.baseSize = 62;
        sunMat.uniforms.uSize.value = 62;
        sunMat.uniforms.uGlowStrength.value = t.showAtmosphere ? 0.92 : 0.72;

        for (const p of planets) {
          const entry = planetMeshes[p.id];
          if (entry) {
            entry.mesh.position.set(p.pos3D.x, p.pos3D.y, p.pos3D.z);
            entry.mesh.userData.basePos = new THREE.Vector3(p.pos3D.x, p.pos3D.y, p.pos3D.z);
            entry.mesh.userData.baseSize = entry.baseSize;
            entry.mat.uniforms.uSize.value = entry.baseSize;
            entry.mat.uniforms.uDayFade.value = isBrightDay ? 0.35 : 1.0;
          }
        }
      }

      // Update Live Satellites (Distinct photorealistic spacecraft sprites + orbital trails)
      satellitesGroup.visible = t.showSatellites;
      if (t.showSatellites && sats.satellites.length > 0) {
        const trailPos: number[] = [];

        while (satSpritePool.length < sats.satellites.length) {
          const spr = new THREE.Sprite(getSatSpriteMaterial(DEFAULT_SMALLSAT_SPRITE));
          spr.frustumCulled = false;
          spr.visible = false;
          satellitesGroup.add(spr);
          satSpritePool.push(spr);
        }

        for (let i = 0; i < sats.satellites.length; i++) {
          const s = sats.satellites[i];
          const v = azAltToVec3(s.azimuthDeg, s.altitudeDeg, SATELLITE_LAYER_RADIUS);
          const spritePath = resolveSatelliteSpritePath({
            noradId: s.noradId,
            id: s.id,
            name: s.name,
          });
          const isFlagshipIcon = spritePath !== DEFAULT_SMALLSAT_SPRITE;
          const isSelectedSat = sel?.id === s.id;
          const baseScale = getSatBaseScale(spritePath, isSelectedSat);

          const spr = satSpritePool[i];
          const mat = getSatSpriteMaterial(spritePath);
          if (spr.material !== mat) spr.material = mat;
          spr.visible = true;
          spr.renderOrder = isSelectedSat ? 18 : isFlagshipIcon ? 17 : 16;
          spr.position.copy(v);
          spr.scale.set(baseScale, baseScale, 1);
          spr.userData.basePos = v.clone();
          spr.userData.baseScale = baseScale;

          if (s.trail && s.trail.length >= 2) {
            for (let k = 0; k < s.trail.length - 1; k++) {
              const pA = azAltToVec3(s.trail[k].az, s.trail[k].alt, SATELLITE_LAYER_RADIUS);
              const pB = azAltToVec3(s.trail[k + 1].az, s.trail[k + 1].alt, SATELLITE_LAYER_RADIUS);
              trailPos.push(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z);
            }
          }
        }

        for (let i = sats.satellites.length; i < satSpritePool.length; i++) {
          satSpritePool[i].visible = false;
        }
        satTrailsGeom.setAttribute("position", new THREE.Float32BufferAttribute(trailPos, 3));
      } else {
        for (let i = 0; i < satSpritePool.length; i++) {
          satSpritePool[i].visible = false;
        }
      }

      // Update Stereoscopic VR 3D Comets (real JPL anti-solar tail billboards; shown only in VR)
      const activeCometIds = new Set<string>();
      for (const comet of comets) {
        if (t.showGround && comet.altitudeDeg < getLandscapeHorizonAlt(comet.azimuthDeg)) {
          continue;
        }
        activeCometIds.add(comet.id);
        let mesh = vrCometMeshMap.get(comet.id);
        const brightness = Math.max(0.45, Math.min(1.0, (18.5 - comet.mag) / 11.5));
        const baseWidth = 36 + brightness * 34;
        if (!mesh) {
          const mat = new THREE.MeshBasicMaterial({
            map: vrCometTex,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            opacity: Math.min(1, 0.78 + brightness * 0.22),
          });
          mesh = new THREE.Mesh(vrCometPlaneGeo, mat);
          mesh.frustumCulled = false;
          mesh.renderOrder = 14;
          vrCometsGroup.add(mesh);
          vrCometMeshMap.set(comet.id, mesh);
        }
        const headDir = new THREE.Vector3(comet.x, comet.y, comet.z).normalize();
        const tailDir = new THREE.Vector3(comet.tailX, comet.tailY, comet.tailZ).normalize();
        mesh.userData.headDir = headDir;
        mesh.userData.tailDir = tailDir;
        mesh.userData.baseWidth = baseWidth;
        mesh.visible = true;
        orientVrCometMesh(mesh, headDir, tailDir, BODY_LAYER_RADIUS, baseWidth);
      }
      vrCometMeshMap.forEach((mesh, id) => {
        if (!activeCometIds.has(id)) mesh.visible = false;
      });

      // Update Stereoscopic VR 3D Meteor Shower Radiants & NASA CNEOS Fireballs (shown only in VR)
      const activeMeteorIds = new Set<string>();
      const upsertMeteorNode = (
        id: string,
        x: number,
        y: number,
        z: number,
        isHighlight: boolean,
        ringHex: number,
      ) => {
        activeMeteorIds.add(id);
        let node = vrMeteorNodeMap.get(id);
        const baseScale = isHighlight ? 34 : 26;
        if (!node) {
          node = new THREE.Group();
          const spr = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: vrMeteorTex,
              transparent: true,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              opacity: isHighlight ? 0.98 : 0.88,
            }),
          );
          spr.scale.set(1, 1, 1);
          spr.renderOrder = 15;
          node.add(spr);

          const ring = new THREE.Mesh(
            vrMeteorRingGeo,
            new THREE.MeshBasicMaterial({
              color: ringHex,
              transparent: true,
              opacity: isHighlight ? 0.82 : 0.58,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          );
          ring.renderOrder = 14;
          node.add(ring);

          vrMeteorsGroup.add(node);
          vrMeteorNodeMap.set(id, node);
        }
        const dir = new THREE.Vector3(x, y, z).normalize();
        node.userData.baseDir = dir;
        node.userData.baseScale = baseScale;
        node.position.copy(dir).multiplyScalar(BODY_LAYER_RADIUS);
        node.lookAt(0, 0, 0);
        node.scale.set(baseScale, baseScale, 1);
        node.visible = true;
      };

      for (const m of meteors) {
        if (t.showGround && m.altDeg < getLandscapeHorizonAlt(m.azDeg)) continue;
        upsertMeteorNode(
          `meteor:${m.id}`,
          m.x,
          m.y,
          m.z,
          m.status === "peak",
          m.status === "peak" ? 0xfde047 : 0xbae6fd,
        );
      }
      for (const fb of fireballs) {
        if (t.showGround && fb.altDeg < getLandscapeHorizonAlt(fb.azDeg)) continue;
        upsertMeteorNode(`fireball:${fb.id}`, fb.x, fb.y, fb.z, true, 0xfbbf24);
      }
      vrMeteorNodeMap.forEach((node, id) => {
        if (!activeMeteorIds.has(id)) node.visible = false;
      });
    };

    // ── Unified Multi-Touch Pointer Drag / Pinch-to-Zoom / Wheel / Click Picking ──
    const dom = renderer.domElement;
    const activePointers = new Map<number, { x: number; y: number }>();
    let activeDragPointerId: number | null = null;
    let isDragging = false;
    let isPinching = false;
    let hadMultiTouchInGesture = false;
    let gyroDragNoticeShownForDrag = false;
    let movedDist = 0;
    let lastX = 0;
    let lastY = 0;
    let pinchStartDist = 0;
    let pinchStartFov = camFovRef.current;

    const onPointerDown = (e: PointerEvent) => {
      try {
        dom.setPointerCapture(e.pointerId);
      } catch {
        // Non-fatal on browsers/synthetic events without capture
      }
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      cameraAnimRef.current = null;
      camVelRef.current = { az: 0, alt: 0 };

      if (activePointers.size === 1 && !hadMultiTouchInGesture) {
        activeDragPointerId = e.pointerId;
        isDragging = true;
        isPinching = false;
        gyroDragNoticeShownForDrag = false;
        movedDist = 0;
        lastX = e.clientX;
        lastY = e.clientY;
      } else if (activePointers.size >= 2) {
        // Transition cleanly into rock-steady 2-finger pinch-to-zoom (cancel any 1-finger drag & inertia)
        isDragging = false;
        activeDragPointerId = null;
        isPinching = true;
        hadMultiTouchInGesture = true;
        camVelRef.current = { az: 0, alt: 0 };

        const pts = Array.from(activePointers.values());
        pinchStartDist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        pinchStartFov = camFovRef.current;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // 2-finger pinch-to-zoom (zero jumping, works smoothly even while Live Gyro is active!)
      if (isPinching && activePointers.size >= 2 && pinchStartDist > 0) {
        const pts = Array.from(activePointers.values());
        const currentDist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const nextFov = pinchStartFov * (pinchStartDist / currentDist);
        camFovRef.current = Math.max(0.5, Math.min(86, nextFov));
        return;
      }

      // Strictly only pan from the single tracked primary drag pointer (never cross-talk from a 2nd finger!)
      if (!isDragging || hadMultiTouchInGesture || e.pointerId !== activeDragPointerId) return;

      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      movedDist += Math.hypot(dx, dy);

      // Natural grab-the-sky Stellarium sensitivity scaled by FOV
      const sens = (camFovRef.current / 70) * 0.16;
      const dAz = -dx * sens;
      const dAlt = dy * sens;

      if (gyroEnabledRef.current) {
        // Lock manual pan while Live Gyroscope is active so True-North tracking stays true;
        // show a brief, non-intrusive toast reminding the user to turn off Gyro for manual panning.
        if (movedDist > 14 && !gyroDragNoticeShownForDrag) {
          gyroDragNoticeShownForDrag = true;
          void triggerLightHaptic();
          showGyroDragNoticeRef.current();
        }
        return;
      }

      camAzRef.current = (((camAzRef.current + dAz) % 360) + 360) % 360;
      const minAlt = togglesRef.current.showGround ? -22 : -88;
      camAltRef.current = Math.max(minAlt, Math.min(89, camAltRef.current + dAlt));
      camVelRef.current = { az: dAz * 0.65, alt: dAlt * 0.65 };
    };

    const pickTargetAt = (clientX: number, clientY: number) => {
      const rect = dom.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const w = rect.width;
      const h = rect.height;

      const project = (az: number, alt: number, r: number) => {
        if (t.showGround && alt < getLandscapeHorizonAlt(az)) return null;
        const v = azAltToVec3(az, alt, r);
        v.project(camera);
        if (v.z > 1) return null;
        return { x: ((v.x + 1) / 2) * w, y: ((-v.y + 1) / 2) * h };
      };

      const {
        solarState: sol,
        topoMoon: moon,
        topoPlanets: planets,
        topoStars: stars,
        topoNebulae: nebs,
        constellations: cstl,
        topoSats: sats,
        topoComets: comets,
        topoMeteors: meteors,
        activeDayFireballs: fireballs,
        visiblePlanetMoons: planetMoons,
      } = astroRef.current;
      const t = togglesRef.current;

      let bestDist = 30;
      let best: SelectedSkyTarget | null = null;

      // 1. Sun & Moon & Planets (highest priority)
      if (t.showBodies) {
        const pSun = project(sol.azimuthDeg, sol.altitudeDeg, BODY_LAYER_RADIUS);
        if (pSun) {
          const d = Math.hypot(pSun.x - sx, pSun.y - sy);
          if (d < bestDist) {
            bestDist = d;
            best = { id: "sun", name: "Sun", type: "sun", azimuthDeg: sol.azimuthDeg, altitudeDeg: sol.altitudeDeg, mag: -26.74, colorHex: "#fef08a" };
          }
        }
        const pMoon = project(moon.azimuthDeg, moon.altitudeDeg, BODY_LAYER_RADIUS);
        if (pMoon) {
          const d = Math.hypot(pMoon.x - sx, pMoon.y - sy);
          if (d < bestDist) {
            bestDist = d;
            best = {
              id: "moon",
              name: "Moon",
              type: "moon",
              azimuthDeg: moon.azimuthDeg,
              altitudeDeg: moon.altitudeDeg,
              raDeg: moon.raDeg,
              decDeg: moon.decDeg,
              mag: moon.mag,
              colorHex: "#f8fafc",
              phaseDeg: moon.phaseDeg,
              illuminationFraction: moon.illuminationFraction,
            };
          }
        }
        for (const p of planets) {
          const pp = project(p.azimuthDeg, p.altitudeDeg, BODY_LAYER_RADIUS);
          if (!pp) continue;
          const d = Math.hypot(pp.x - sx, pp.y - sy);
          if (d < bestDist) {
            bestDist = d;
            best = { id: p.id, name: p.name, type: "planet", azimuthDeg: p.azimuthDeg, altitudeDeg: p.altitudeDeg, raDeg: p.raDeg, decDeg: p.decDeg, mag: p.mag, colorHex: p.colorHex };
          }
        }
      }

      // 1A. Clickable Planetary Natural Satellites (when zoomed <= 10° or inspecting a planet/moon)
      if (
        t.showBodies &&
        planetMoons.length > 0 &&
        (camFovRef.current <= 10 ||
          selectedTargetRef.current?.type === "planet" ||
          selectedTargetRef.current?.type === "planetary_moon")
      ) {
        for (const pm of planetMoons) {
          const ppm = project(pm.azDeg, pm.altDeg, BODY_LAYER_RADIUS);
          if (!ppm) continue;
          const d = Math.hypot(ppm.x - sx, ppm.y - sy);
          if (d < 16 && d < bestDist) {
            bestDist = d;
            best = {
              id: pm.id,
              name: pm.name,
              type: "planetary_moon",
              azimuthDeg: pm.azDeg,
              altitudeDeg: pm.altDeg,
              raDeg: pm.raDeg,
              decDeg: pm.decDeg,
              mag: pm.mag,
              colorHex: pm.colorHex,
              planetaryMoonInfo: pm,
            };
          }
        }
      }

      // 1B. Active Comets (NASA/JPL SBDB)
      if (t.showComets && !best) {
        for (const comet of comets) {
          const pc = project(comet.azimuthDeg, comet.altitudeDeg, BODY_LAYER_RADIUS);
          if (!pc) continue;
          const d = Math.hypot(pc.x - sx, pc.y - sy);
          if (d < 24 && d < bestDist) {
            bestDist = d;
            best = {
              id: comet.id,
              name: comet.name,
              type: "comet",
              azimuthDeg: comet.azimuthDeg,
              altitudeDeg: comet.altitudeDeg,
              raDeg: comet.raHours * 15,
              decDeg: comet.decDeg,
              mag: comet.mag,
              colorHex: "#67e8f9",
              cometInfo: comet,
            };
          }
        }
      }

      // 1C. Active Meteor Shower Radiants (IAU MDC / IMO) & Same-Day CNEOS Fireballs
      if (t.showMeteors && !best) {
        for (const m of meteors) {
          const pm = project(m.azDeg, m.altDeg, BODY_LAYER_RADIUS);
          if (!pm) continue;
          const d = Math.hypot(pm.x - sx, pm.y - sy);
          if (d < 26 && d < bestDist) {
            bestDist = d;
            best = {
              id: m.id,
              name: m.name,
              type: "meteor",
              azimuthDeg: m.azDeg,
              altitudeDeg: m.altDeg,
              raDeg: m.raDeg,
              decDeg: m.decDeg,
              mag: NaN,
              colorHex: "#ffffff",
              meteorInfo: m,
            };
          }
        }
        for (const fb of fireballs) {
          const pf = project(fb.azDeg, fb.altDeg, BODY_LAYER_RADIUS);
          if (!pf) continue;
          const d = Math.hypot(pf.x - sx, pf.y - sy);
          if (d < 26 && d < bestDist) {
            bestDist = d;
            best = {
              id: fb.id,
              name: `CNEOS Fireball (${fb.dateLabel.slice(0, 10)})`,
              type: "fireball",
              azimuthDeg: fb.azDeg,
              altitudeDeg: fb.altDeg,
              mag: NaN,
              colorHex: "#fcd34d",
              fireballInfo: fb,
            };
          }
        }
      }

      // 2. Satellites
      if (t.showSatellites && !best) {
        for (const sat of sats.satellites) {
          const ps = project(sat.azimuthDeg, sat.altitudeDeg, SATELLITE_LAYER_RADIUS);
          if (!ps) continue;
          const d = Math.hypot(ps.x - sx, ps.y - sy);
          if (d < 20 && d < bestDist) {
            bestDist = d;
            best = { id: sat.id, name: sat.name, type: "satellite", azimuthDeg: sat.azimuthDeg, altitudeDeg: sat.altitudeDeg, mag: 1, colorHex: sat.colorHex, satelliteInfo: sat };
          }
        }
      }

      // 3. Nebulae / Deep Sky
      if (t.showNebulae && !best) {
        for (const neb of nebs) {
          const pn = project(neb.azimuthDeg, neb.altitudeDeg, NEBULA_LAYER_RADIUS);
          if (!pn) continue;
          const d = Math.hypot(pn.x - sx, pn.y - sy);
          if (d < 24 && d < bestDist) {
            bestDist = d;
            best = { id: neb.id, name: neb.name, type: "nebula", azimuthDeg: neb.azimuthDeg, altitudeDeg: neb.altitudeDeg, raDeg: neb.raDeg, decDeg: neb.decDeg, mag: neb.mag, colorHex: neb.colorHex, nebulaInfo: neb };
          }
        }
      }

      // 4. Bright Stars
      if (!best) {
        for (const st of stars) {
          if (st.mag > 3.8) continue;
          const ps = project(st.azimuthDeg, st.altitudeDeg, STAR_LAYER_RADIUS);
          if (!ps) continue;
          const d = Math.hypot(ps.x - sx, ps.y - sy);
          if (d < 18 && d < bestDist) {
            bestDist = d;
            best = { id: st.id, name: st.name, type: "star", azimuthDeg: st.azimuthDeg, altitudeDeg: st.altitudeDeg, raDeg: st.raDeg, decDeg: st.decDeg, mag: st.mag, colorHex: st.colorHex };
          }
        }
      }

      // 5. Constellations (label center or stick segments)
      if (t.showConstellations && !best) {
        let bestConDist = 34;
        for (const con of cstl) {
          const pc = project(con.centerAzDeg, con.centerAltDeg, CONSTELLATION_LAYER_RADIUS);
          if (pc) {
            const d = Math.hypot(pc.x - sx, pc.y - sy);
            if (d < bestConDist) {
              bestConDist = d;
              const prof = getConstellationProfile(con.abbreviation || con.name) ?? undefined;
              best = {
                id: con.abbreviation.toLowerCase(),
                name: con.name,
                type: "constellation",
                azimuthDeg: con.centerAzDeg,
                altitudeDeg: con.centerAltDeg,
                raDeg: con.centerRaDeg,
                decDeg: con.centerDecDeg,
                mag: NaN,
                colorHex: "#38bdf8",
                constellationProfile: prof,
              };
            }
          }
        }
      }

      setSelectedTarget(best);
    };

    const onPointerUpOrCancel = (e: PointerEvent) => {
      const wasPrimaryDrag = isDragging && e.pointerId === activeDragPointerId;
      activePointers.delete(e.pointerId);

      if (wasPrimaryDrag && !hadMultiTouchInGesture && movedDist < 7 && e.type === "pointerup") {
        const handleMobileTap = mobileMapTapRef.current;
        if (handleMobileTap) {
          handleMobileTap();
        } else {
          pickTargetAt(e.clientX, e.clientY);
        }
      }

      if (activePointers.size < 2) {
        isPinching = false;
        pinchStartDist = 0;
      }

      if (activePointers.size === 0) {
        // Full gesture completed: cleanly reset all multi-touch guards
        isDragging = false;
        activeDragPointerId = null;
        hadMultiTouchInGesture = false;
      } else {
        // One finger still down right after lifting 2nd pinch finger: suppress drag jump until full release
        isDragging = false;
        activeDragPointerId = null;
        camVelRef.current = { az: 0, alt: 0 };
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = Math.max(0.75, Math.min(1.35, 1 + e.deltaY * 0.0018));
      camFovRef.current = Math.max(0.5, Math.min(86, camFovRef.current * factor));
    };

    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUpOrCancel);
    window.addEventListener("pointercancel", onPointerUpOrCancel);
    dom.addEventListener("wheel", onWheel, { passive: false });

    const onResize = () => {
      const nw = container.clientWidth || window.innerWidth;
      const nh = container.clientHeight || window.innerHeight;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    // Android WebView reports final post-rotation dimensions slightly after the
    // `orientationchange` event, so resize again after layout settles.
    let orientationResizeTimer = 0;
    const onOrientationChange = () => {
      onResize();
      window.clearTimeout(orientationResizeTimer);
      orientationResizeTimer = window.setTimeout(onResize, 160);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onOrientationChange);

    // ── Main 60 FPS / 72-90 Hz WebXR Render Loop ─────────────────────────────
    const vrController = createSkyDomeVrController(renderer, scene, skyWorldGroup, {
      onToggle: (key) => {
        if (key === "lines") setShowConstellations((p) => !p);
        else if (key === "names") setShowNames((p) => !p);
        else if (key === "art") setShowArt((p) => !p);
        else if (key === "milkyway") setShowMilkyWay((p) => !p);
        else if (key === "atmosphere") setShowAtmosphere((p) => !p);
        else if (key === "ground") setShowGround((p) => !p);
        else if (key === "bodies") setShowBodies((p) => !p);
        else if (key === "nebulae") setShowNebulae((p) => !p);
        else if (key === "comets") {
          if (isMobileGatedRef.current) requireProRef.current("comets_fireballs");
          else setShowComets((p) => !p);
        } else if (key === "meteors") {
          if (isMobileGatedRef.current) requireProRef.current("comets_fireballs");
          else setShowMeteors((p) => !p);
        } else if (key === "satellites") setShowSatellites((p) => !p);
        else if (key === "azgrid") setShowAzimuthGrid((p) => !p);
        else if (key === "eqgrid") setShowEquatorialGrid((p) => !p);
        else if (key === "nightvision") {
          if (isMobileGatedRef.current) requireProRef.current("night_vision_red");
          else setNightVision((p) => !p);
        }
      },
      onStepHours: (deltaHours) =>
        setTimeOffsetMinutes((p) => {
          const next = p + Math.round(deltaHours * 60);
          if (isMobileGatedRef.current && Math.abs(next) > FREE_TIME_WINDOW_MINUTES) {
            return Math.sign(next) * FREE_TIME_WINDOW_MINUTES;
          }
          return next;
        }),
      onCycleWarp: () =>
        setWarpSpeed((p) => (p === 0 ? 1 : p === 1 ? 6 : p === 6 ? 36 : 0)),
      onJumpTonight: () => vrActionRef.current.jumpTonight(),
      onJumpLive: () => {
        setTimeOffsetMinutes(0);
        setWarpSpeed(0);
      },
      onPickRayDirection: (azDeg, altDeg) => vrActionRef.current.pickSkyAt(azDeg, altDeg),
      onVrStateChange: (presenting) => setIsInVr(presenting),
    });
    skyVrRef.current = vrController;

    let lastHudUpdate = 0;
    let wasVrZoomed = false;

    const applyVrZoomToBodiesAndNebulae = (zoom: number, anchor: THREE.Vector3) => {
      const updateBody = (mesh: THREE.Mesh, mat: THREE.ShaderMaterial) => {
        const bp = mesh.userData.basePos as THREE.Vector3 | undefined;
        const bs = mesh.userData.baseSize as number | undefined;
        if (!bp || !bs) return;
        if (zoom <= 1.001) {
          mesh.position.copy(bp);
          mat.uniforms.uSize.value = bs;
          return;
        }
        const r = bp.length();
        if (r < 1) return;
        const w = mobiusZoomUnitVec(
          bp.x / r,
          bp.y / r,
          bp.z / r,
          anchor.x,
          anchor.y,
          anchor.z,
          zoom,
        );
        mesh.position.set(w.x * r, w.y * r, w.z * r);
        mat.uniforms.uSize.value = bs * Math.min(6.5, Math.max(0.42, w.scale));
      };

      updateBody(sunMesh, sunMat);
      updateBody(moonMesh, moonMat);
      for (const entry of Object.values(planetMeshes)) {
        updateBody(entry.mesh, entry.mat);
      }

      nebulaSpriteMap.forEach((spr) => {
        const bp = spr.userData.basePos as THREE.Vector3 | undefined;
        const bs = spr.userData.baseScale as number | undefined;
        if (!bp || !bs) return;
        if (zoom <= 1.001) {
          spr.position.copy(bp);
          spr.scale.set(bs, bs, 1);
          return;
        }
        const r = bp.length();
        if (r < 1) return;
        const w = mobiusZoomUnitVec(
          bp.x / r,
          bp.y / r,
          bp.z / r,
          anchor.x,
          anchor.y,
          anchor.z,
          zoom,
        );
        spr.position.set(w.x * r, w.y * r, w.z * r);
        const sc = bs * Math.min(5.0, Math.max(0.45, w.scale));
        spr.scale.set(sc, sc, 1);
      });

      for (let i = 0; i < satSpritePool.length; i++) {
        const spr = satSpritePool[i];
        if (!spr.visible) continue;
        const bp = spr.userData.basePos as THREE.Vector3 | undefined;
        const bs = spr.userData.baseScale as number | undefined;
        if (!bp || !bs) continue;
        if (zoom <= 1.001) {
          spr.position.copy(bp);
          spr.scale.set(bs, bs, 1);
          continue;
        }
        const r = bp.length();
        if (r < 1) continue;
        const w = mobiusZoomUnitVec(
          bp.x / r,
          bp.y / r,
          bp.z / r,
          anchor.x,
          anchor.y,
          anchor.z,
          zoom,
        );
        spr.position.set(w.x * r, w.y * r, w.z * r);
        const sc = bs * Math.min(3.6, Math.max(0.5, w.scale));
        spr.scale.set(sc, sc, 1);
      }

      vrCometMeshMap.forEach((mesh) => {
        if (!mesh.visible) return;
        const headDir = mesh.userData.headDir as THREE.Vector3 | undefined;
        const tailDir = mesh.userData.tailDir as THREE.Vector3 | undefined;
        const baseWidth = mesh.userData.baseWidth as number | undefined;
        if (!headDir || !tailDir || !baseWidth) return;
        if (zoom <= 1.001) {
          orientVrCometMesh(mesh, headDir, tailDir, BODY_LAYER_RADIUS, baseWidth);
          return;
        }
        const wh = mobiusZoomUnitVec(
          headDir.x,
          headDir.y,
          headDir.z,
          anchor.x,
          anchor.y,
          anchor.z,
          zoom,
        );
        const wt = mobiusZoomUnitVec(
          tailDir.x,
          tailDir.y,
          tailDir.z,
          anchor.x,
          anchor.y,
          anchor.z,
          zoom,
        );
        orientVrCometMesh(
          mesh,
          new THREE.Vector3(wh.x, wh.y, wh.z),
          new THREE.Vector3(wt.x, wt.y, wt.z),
          BODY_LAYER_RADIUS,
          baseWidth * Math.min(4.5, Math.max(0.45, wh.scale)),
        );
      });

      vrMeteorNodeMap.forEach((node) => {
        if (!node.visible) return;
        const baseDir = node.userData.baseDir as THREE.Vector3 | undefined;
        const baseScale = node.userData.baseScale as number | undefined;
        if (!baseDir || !baseScale) return;
        if (zoom <= 1.001) {
          node.position.copy(baseDir).multiplyScalar(BODY_LAYER_RADIUS);
          node.lookAt(0, 0, 0);
          node.scale.set(baseScale, baseScale, 1);
          return;
        }
        const w = mobiusZoomUnitVec(
          baseDir.x,
          baseDir.y,
          baseDir.z,
          anchor.x,
          anchor.y,
          anchor.z,
          zoom,
        );
        node.position.set(w.x * BODY_LAYER_RADIUS, w.y * BODY_LAYER_RADIUS, w.z * BODY_LAYER_RADIUS);
        node.lookAt(0, 0, 0);
        const sc = baseScale * Math.min(4.0, Math.max(0.45, w.scale));
        node.scale.set(sc, sc, 1);
      });
    };

    const animate = () => {
      // Sync heavy astronomical geometry ONLY when data/toggles changed
      if (lastSyncedVersion !== skyDataVersionRef.current) {
        syncSkyGeometry();
        lastSyncedVersion = skyDataVersionRef.current;
      }

      // Stereoscopic WebXR path: headset drives camera pose directly; skip 2D HTML canvas for 90fps stereo
      if (renderer.xr.isPresenting) {
        vrCometsGroup.visible = togglesRef.current.showComets;
        vrMeteorsGroup.visible = togglesRef.current.showMeteors;
        vrZoomUniforms.uVrNightVision.value = togglesRef.current.nightVision ? 1.0 : 0.0;
        if (lastSatVrNightTint !== togglesRef.current.nightVision) {
          lastSatVrNightTint = togglesRef.current.nightVision;
          const tintHex = lastSatVrNightTint ? 0xff4433 : 0xffffff;
          satSpriteMatCache.forEach(({ mat }) => mat.color.setHex(tintHex));
        }
        const xrFrame = vrController.updateFrame();
        if (xrFrame) {
          camAzRef.current = xrFrame.azDeg;
          camAltRef.current = xrFrame.altDeg;
          vrZoomUniforms.uVrZoom.value = xrFrame.zoom;
          vrZoomUniforms.uVrZoomAnchor.value.copy(xrFrame.zoomAnchorLocal);
          if (xrFrame.zoom > 1.001) {
            applyVrZoomToBodiesAndNebulae(xrFrame.zoom, xrFrame.zoomAnchorLocal);
            wasVrZoomed = true;
          } else if (wasVrZoomed) {
            applyVrZoomToBodiesAndNebulae(1.0, xrFrame.zoomAnchorLocal);
            wasVrZoomed = false;
          }
        }
        renderer.render(scene, camera);
        return;
      }

      vrCometsGroup.visible = false;
      vrMeteorsGroup.visible = false;
      vrZoomUniforms.uVrNightVision.value = 0.0;
      if (lastSatVrNightTint) {
        lastSatVrNightTint = false;
        satSpriteMatCache.forEach(({ mat }) => mat.color.setHex(0xffffff));
      }
      if (wasVrZoomed) {
        vrZoomUniforms.uVrZoom.value = 1.0;
        applyVrZoomToBodiesAndNebulae(1.0, vrZoomUniforms.uVrZoomAnchor.value);
        wasVrZoomed = false;
      }

      // Smooth Fly-To Animation OR Inertial Damping
      if (cameraAnimRef.current) {
        const a = cameraAnimRef.current;
        const p = Math.min(1, (performance.now() - a.startTime) / a.duration);
        const ease = 1 - Math.pow(1 - p, 3);
        camAzRef.current = (((a.startAz + (a.targetAz - a.startAz) * ease) % 360) + 360) % 360;
        camAltRef.current = a.startAlt + (a.targetAlt - a.startAlt) * ease;
        if (p >= 1) cameraAnimRef.current = null;
      } else if (!isDragging && (Math.abs(camVelRef.current.az) > 0.004 || Math.abs(camVelRef.current.alt) > 0.004)) {
        camAzRef.current = (((camAzRef.current + camVelRef.current.az) % 360) + 360) % 360;
        const minAlt = togglesRef.current.showGround ? -22 : -88;
        camAltRef.current = Math.max(minAlt, Math.min(89, camAltRef.current + camVelRef.current.alt));
        camVelRef.current.az *= 0.88;
        camVelRef.current.alt *= 0.88;
      }

      // Update Three.js camera (Live Quaternion Gyro OR Classic Manual Az/Alt)
      camera.fov = camFovRef.current;
      camera.updateProjectionMatrix();
      if (satellitesGroup.visible) {
        // Sub-linear FOV scaling: crisp spacecraft proportions at wide sky (85°) while
        // revealing sharper detail when zooming into eyepiece magnification (1°–15°).
        const fovRatio = Math.tan(camera.fov * 0.5 * DEG2RAD) / Math.tan(30 * DEG2RAD);
        const satFovScale = Math.pow(Math.max(0.02, fovRatio), 0.72);
        for (let i = 0; i < satSpritePool.length; i++) {
          const spr = satSpritePool[i];
          if (!spr.visible) continue;
          const bs = spr.userData.baseScale as number | undefined;
          if (!bs) continue;
          const sc = bs * satFovScale;
          spr.scale.set(sc, sc, 1);
        }
      }
      if (gyroEnabledRef.current && gyroPoseRef.current) {
        const pose = gyroPoseRef.current;
        const q = pose.cameraQuaternion;
        camera.quaternion.set(q.x, q.y, q.z, q.w);
        camera.updateMatrixWorld();
        camAzRef.current = pose.azimuthDeg;
        camAltRef.current = pose.altitudeDeg;
      } else {
        camera.up.set(0, 1, 0);
        const lookTarget = azAltToVec3(camAzRef.current, camAltRef.current, 1);
        camera.lookAt(lookTarget);
      }

      // 60fps Right-Edge Dual-Axis Aerospace Attitude HUD (Azimuth + Vertical Elevation Ladder)
      const curAz = camAzRef.current;
      const curAlt = camAltRef.current;
      if (
        Math.abs(curAz - lastCompassHudRef.current.az) >= 0.08 ||
        Math.abs(curAlt - lastCompassHudRef.current.alt) >= 0.08
      ) {
        lastCompassHudRef.current = { az: curAz, alt: curAlt };
        const stripEl = compassStripRef.current;
        if (stripEl) {
          const tx = computeCompassTapeTranslateX(
            curAz,
            COMPASS_TAPE_VIEWPORT_PX,
            COMPASS_TAPE_PX_PER_DEG,
          );
          stripEl.style.transform = `translate3d(${tx.toFixed(1)}px, 0, 0)`;
        }
        const markerEl = elevationMarkerRef.current;
        if (markerEl) {
          const pct = computeElevationMarkerPct(curAlt);
          const py = (pct / 100) * ELEVATION_LADDER_HEIGHT_PX;
          markerEl.style.transform = `translate3d(0, ${py.toFixed(1)}px, 0)`;
        }
        const readout = formatCompassHeading(curAz, curAlt);
        if (compassAzTextRef.current) {
          compassAzTextRef.current.textContent = readout.azText;
        }
        if (compassAltTextRef.current) {
          compassAltTextRef.current.textContent = formatElevationShort(curAlt);
        }

        // Luminous Swiss-Dial active cardinal lock (N/E/S/W within ±28°, Z when alt >= 72°)
        const normAz = ((curAz % 360) + 360) % 360;
        let activeCardinal = "";
        if (curAlt >= 72) {
          activeCardinal = "Z";
        } else if (Math.min(normAz, 360 - normAz) <= 28) {
          activeCardinal = "N";
        } else if (Math.abs(normAz - 90) <= 28) {
          activeCardinal = "E";
        } else if (Math.abs(normAz - 180) <= 28) {
          activeCardinal = "S";
        } else if (Math.abs(normAz - 270) <= 28) {
          activeCardinal = "W";
        }

        if (activeCardinal !== lastActiveCardinalRef.current) {
          lastActiveCardinalRef.current = activeCardinal;
          for (const key of ["N", "E", "S", "W", "Z"]) {
            const btnEl = cardinalBtnRefs.current[key];
            const dotEl = cardinalDotRefs.current[key];
            const isAct = key === activeCardinal;
            if (btnEl) {
              if (isAct) {
                btnEl.style.color = key === "N" ? "#fb7185" : "#f6e4bc";
                btnEl.style.textShadow =
                  key === "N"
                    ? "0 0 12px rgba(251,113,133,0.92), 0 0 4px rgba(255,228,230,0.85), 0 1px 4px rgba(0,0,0,0.95)"
                    : "0 0 12px rgba(232,198,130,0.92), 0 0 4px rgba(255,248,230,0.85), 0 1px 4px rgba(0,0,0,0.95)";
                btnEl.style.transform = "scale(1.18)";
                btnEl.style.opacity = "1";
              } else {
                btnEl.style.color =
                  key === "N"
                    ? "rgba(251,113,133,0.62)"
                    : key === "Z"
                      ? "rgba(232,198,130,0.58)"
                      : "rgba(226,236,250,0.52)";
                btnEl.style.textShadow = "0 1px 6px rgba(0,0,0,0.95)";
                btnEl.style.transform = "scale(1)";
                btnEl.style.opacity = "0.75";
              }
            }
            if (dotEl) {
              dotEl.style.opacity = isAct ? "1" : "0";
              dotEl.style.transform = isAct ? "scale(1)" : "scale(0.35)";
            }
          }
        }
      }

      renderer.render(scene, camera);

      // Throttled HUD telemetry update (~10 Hz)
      const nowPerf = performance.now();
      if (nowPerf - lastHudUpdate > 100) {
        lastHudUpdate = nowPerf;
        setHudTelemetry({
          az: Math.round(camAzRef.current) % 360,
          alt: Math.round(camAltRef.current * 10) / 10,
          fov:
            camFovRef.current < 5
              ? Number(camFovRef.current.toFixed(1))
              : Math.round(camFovRef.current),
        });
      }

      // ── 2D Crisp Overlay Canvas (Typography, Compass, Reticle) ─────────────
      const ov = overlayRef.current;
      if (!ov) return;
      const ctx = ov.getContext("2d");
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = ov.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      if (ov.width !== Math.round(w * dpr) || ov.height !== Math.round(h * dpr)) {
        ov.width = Math.round(w * dpr);
        ov.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.clearRect(0, 0, ov.width, ov.height);
      ctx.scale(dpr, dpr);

      const proj = (az: number, alt: number, r: number) => {
        const v = azAltToVec3(az, alt, r);
        v.project(camera);
        if (v.z > 1) return null;
        const x = ((v.x + 1) / 2) * w;
        const y = ((-v.y + 1) / 2) * h;
        if (x < -80 || x > w + 80 || y < -80 || y > h + 80) return null;
        return { x, y };
      };

      const t = togglesRef.current;
      const {
        solarState: sol,
        topoMoon: moon,
        topoPlanets: planets,
        topoStars: stars,
        constellations: cstl,
        topoNebulae: nebs,
        topoSats: sats,
        topoComets: comets,
        topoMeteors: meteors,
        activeDayFireballs: fireballs,
        visiblePlanetMoons: planetMoons,
        selectedSatArc: satArc,
      } = astroRef.current;
      const sel = selectedTargetRef.current;

      // Lazily-built, once-per-frame sky region above the landscape silhouette (hides objects behind land)
      let skyClipCache: SkyClip | null = null;
      const clipScratch = new THREE.Vector3();
      const clipLook = new THREE.Vector3();
      const getSkyClip = (): SkyClip | null => {
        if (!t.showGround) return null;
        if (!skyClipCache) {
          skyClipCache = buildLandscapeSkyClip(camera, clipScratch, clipLook, w, h);
        }
        return skyClipCache;
      };
      const cardinals = [
        { az: 0, label: "N", primary: true },
        { az: 45, label: "NE", primary: false },
        { az: 90, label: "E", primary: true },
        { az: 135, label: "SE", primary: false },
        { az: 180, label: "S", primary: true },
        { az: 225, label: "SW", primary: false },
        { az: 270, label: "W", primary: true },
        { az: 315, label: "NW", primary: false },
      ];
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const c of cardinals) {
        const p = proj(c.az, 0.8, GROUND_RADIUS);
        if (!p) continue;
        ctx.font = c.primary
          ? "700 13px ui-monospace, SFMono-Regular, monospace"
          : "600 10px ui-monospace, SFMono-Regular, monospace";
        ctx.fillStyle = c.az === 0 ? "rgba(248, 113, 113, 0.98)" : c.primary ? "rgba(248, 250, 252, 0.95)" : "rgba(226, 232, 240, 0.78)";
        ctx.shadowColor = "rgba(0,0,0,0.95)";
        ctx.shadowBlur = 5;
        ctx.fillText(c.label, p.x, p.y);
      }

      // 1B. Precision Azimuthal Grid Labels (Degrees & Zenith)
      if (t.showAzimuthGrid) {
        ctx.font = "500 9px ui-monospace, SFMono-Regular, monospace";
        ctx.fillStyle = "rgba(56, 189, 248, 0.78)";
        ctx.textAlign = "center";
        for (let az = 0; az < 360; az += 30) {
          const p = proj(az, 2.6, GRID_LAYER_RADIUS);
          if (p) ctx.fillText(`${az}°`, p.x, p.y);
        }
        for (let alt = 15; alt <= 75; alt += 15) {
          for (const az of [0, 90, 180, 270]) {
            const p = proj(az, alt, GRID_LAYER_RADIUS);
            if (p) ctx.fillText(`+${alt}°`, p.x, p.y);
          }
        }
        const pZen = proj(0, 89.9, GRID_LAYER_RADIUS);
        if (pZen) {
          ctx.fillStyle = "rgba(34, 211, 238, 0.95)";
          ctx.fillText("ZENITH +90°", pZen.x, pZen.y);
        }
      }

      // 1C. Precision Equatorial Grid Labels (RA Hours, Celestial Equator, Dec, NCP/SCP)
      if (t.showEquatorialGrid) {
        const rot = astroRef.current.eqjToHorRot;
        ctx.font = "500 9px ui-monospace, SFMono-Regular, monospace";
        ctx.textAlign = "center";
        for (let hr = 0; hr < 24; hr += 2) {
          const eqPt = projectJ2000ToHorizontal(hr * 15, 0, rot, GRID_LAYER_RADIUS, true);
          if (t.showGround && eqPt.altDeg < 0) continue;
          const p = proj(eqPt.azDeg, eqPt.altDeg, GRID_LAYER_RADIUS);
          if (p) {
            ctx.fillStyle = "rgba(96, 165, 250, 0.92)";
            ctx.fillText(`${hr}h`, p.x, p.y - 6);
          }
        }
        for (const dec of [-60, -30, 30, 60]) {
          for (let hr = 0; hr < 24; hr += 6) {
            const eqPt = projectJ2000ToHorizontal(hr * 15, dec, rot, GRID_LAYER_RADIUS, true);
            if (t.showGround && eqPt.altDeg < 0) continue;
            const p = proj(eqPt.azDeg, eqPt.altDeg, GRID_LAYER_RADIUS);
            if (p) {
              ctx.fillStyle = "rgba(129, 140, 248, 0.78)";
              ctx.fillText(`${dec > 0 ? "+" : ""}${dec}°`, p.x, p.y);
            }
          }
        }
        for (const [label, dec] of [["NCP +90°", 89.95], ["SCP -90°", -89.95]] as const) {
          const pole = projectJ2000ToHorizontal(0, dec, rot, GRID_LAYER_RADIUS, true);
          if (t.showGround && pole.altDeg < -2) continue;
          const p = proj(pole.azDeg, pole.altDeg, GRID_LAYER_RADIUS);
          if (p) {
            ctx.fillStyle = "rgba(165, 180, 252, 0.96)";
            ctx.fillText(label, p.x, p.y);
          }
        }
      }

      // 2. Constellation Labels
      if (t.showConstellations && t.showNames) {
        ctx.font = isMobileSkyPrestige
          ? "500 10px system-ui, -apple-system, sans-serif"
          : "500 10.5px system-ui, -apple-system, sans-serif";
        ctx.shadowColor = "rgba(2, 6, 23, 0.94)";
        ctx.shadowBlur = isMobileSkyPrestige ? 6 : 4;
        for (const con of cstl) {
          if (t.showGround && con.centerAltDeg < getLandscapeHorizonAlt(con.centerAzDeg)) continue;
          const p = proj(con.centerAzDeg, con.centerAltDeg, CONSTELLATION_LAYER_RADIUS);
          if (!p) continue;
          const isSel =
            sel?.type === "constellation" &&
            sel.id.toLowerCase() === con.abbreviation.toLowerCase();
          ctx.fillStyle = isMobileSkyPrestige
            ? isSel
              ? "rgba(246, 228, 188, 0.98)"
              : "rgba(226, 238, 255, 0.72)"
            : isSel
              ? "rgba(56, 189, 248, 0.98)"
              : "rgba(148, 197, 240, 0.68)";
          ctx.fillText(con.name.toUpperCase(), p.x, p.y);
        }
      }

      // 3. Bright Named Star Labels (decluttered by FOV & occluded cleanly behind landscape treeline)
      if (t.showNames) {
        const magCutoff = camFovRef.current < 35 ? 2.8 : camFovRef.current < 60 ? 1.8 : 1.1;
        ctx.font = "500 10px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "left";
        for (const st of stars) {
          if (st.mag > magCutoff || !st.constellation) continue;
          if (t.showGround && st.altitudeDeg < getLandscapeHorizonAlt(st.azimuthDeg)) continue;
          const p = proj(st.azimuthDeg, st.altitudeDeg, STAR_LAYER_RADIUS);
          if (!p) continue;
          ctx.fillStyle = isMobileSkyPrestige ? "rgba(241, 246, 255, 0.88)" : "rgba(226, 232, 240, 0.86)";
          ctx.fillText(st.name.split(" (")[0], p.x + 7, p.y - 2);
        }
      }

      // 4. Deep Sky Symbols & Labels (Circular / Elliptical Astronomical Markers — Antique Gold on Mobile Prestige)
      if (t.showNebulae && t.showNames) {
        ctx.font = "500 9.5px ui-monospace, monospace";
        ctx.textAlign = "left";
        for (const neb of nebs) {
          if (t.showGround && neb.altitudeDeg < getLandscapeHorizonAlt(neb.azimuthDeg)) continue;
          const p = proj(neb.azimuthDeg, neb.altitudeDeg, NEBULA_LAYER_RADIUS);
          if (!p) continue;
          ctx.strokeStyle = isMobileSkyPrestige
            ? neb.type === "galaxy"
              ? "rgba(217, 179, 112, 0.86)"
              : "rgba(156, 196, 232, 0.82)"
            : neb.colorHex;
          ctx.lineWidth = isMobileSkyPrestige ? 1.0 : 1.1;
          ctx.beginPath();
          if (neb.type === "galaxy") {
            ctx.ellipse(p.x, p.y, 7, 3.5, -0.45, 0, Math.PI * 2);
          } else {
            ctx.setLineDash([2.5, 2.5]);
            ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
          }
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = isMobileSkyPrestige
            ? neb.type === "galaxy"
              ? "rgba(236, 212, 162, 0.86)"
              : "rgba(196, 222, 248, 0.84)"
            : "rgba(244, 180, 230, 0.82)";
          ctx.fillText(neb.name, p.x + 9, p.y + 1);
        }
      }

      // 5. Solar System Body Labels (occluded cleanly behind landscape treeline so no orphaned text sits on trees)
      if (t.showBodies && t.showNames) {
        ctx.font = isMobileSkyPrestige
          ? "600 10.5px system-ui, -apple-system, sans-serif"
          : "600 10.5px ui-monospace, monospace";
        ctx.textAlign = "left";

        const drawBodyLabel = (name: string, az: number, alt: number, col: string) => {
          if (t.showGround && alt < getLandscapeHorizonAlt(az)) return;
          const p = proj(az, alt, BODY_LAYER_RADIUS);
          if (!p) return;
          ctx.fillStyle = isMobileSkyPrestige ? "#f7e4bc" : col;
          ctx.fillText(isMobileSkyPrestige ? name.toUpperCase() : name, p.x + 12, p.y);
        };

        drawBodyLabel("Sun", sol.azimuthDeg, sol.altitudeDeg, "#fef08a");
        drawBodyLabel("Moon", moon.azimuthDeg, moon.altitudeDeg, "#f8fafc");
        for (const pl of planets) {
          drawBodyLabel(pl.name, pl.azimuthDeg, pl.altitudeDeg, pl.colorHex);
        }
      }

      // 6. Major Space Stations & Telescopes Labels
      if (t.showSatellites && t.showNames) {
        ctx.font = "600 9.5px ui-monospace, monospace";
        ctx.textAlign = "left";
        for (const sat of sats.satellites) {
          if (sat.category !== "station" && sat.category !== "telescope" && sel?.id !== sat.id) continue;
          if (t.showGround && sat.altitudeDeg < getLandscapeHorizonAlt(sat.azimuthDeg)) continue;
          const p = proj(sat.azimuthDeg, sat.altitudeDeg, SATELLITE_LAYER_RADIUS);
          if (!p) continue;
          ctx.fillStyle = isMobileSkyPrestige
            ? sat.category === "telescope"
              ? "#cfe4ff"
              : "#edd8ac"
            : sat.colorHex;
          const labelOffsetX =
            sat.category === "station" ? 20 : sat.category === "telescope" ? 16 : 13;
          ctx.fillText(sat.name, p.x + labelOffsetX, p.y);
        }
      }

      // 6B. Active Comets (Photorealistic Glowing White Long-Tail PNG Sprite aligned to 3D Anti-Solar Vector)
      if (t.showComets && comets.length > 0) {
        const spriteImg = cometSpriteImgRef.current;
        const tmpHead = new THREE.Vector3();
        const tmpTail = new THREE.Vector3();
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";

        for (const comet of comets) {
          // Head below the skyline: the head & label stay hidden, but a tail pointing up over the
          // ridge must still show — the sprite is clipped by the landscape silhouette below.
          const skyClip = getSkyClip();
          if (skyClip?.mode === "all") continue;
          const headHidden =
            t.showGround && comet.altitudeDeg < getLandscapeHorizonAlt(comet.azimuthDeg);
          tmpHead.set(
            comet.x * BODY_LAYER_RADIUS,
            comet.y * BODY_LAYER_RADIUS,
            comet.z * BODY_LAYER_RADIUS,
          );
          tmpHead.project(camera);
          if (tmpHead.z > 1) continue;
          const hx = ((tmpHead.x + 1) / 2) * w;
          const hy = ((-tmpHead.y + 1) / 2) * h;
          if (hx < -120 || hx > w + 120 || hy < -120 || hy > h + 120) continue;

          // Brightness scaling (brighter comets -> larger glowing white coma + longer sweeping tail)
          const brightness = Math.max(0.45, Math.min(1.0, (18.5 - comet.mag) / 11.5));
          const isSelectedComet = sel?.id === comet.id;

          // Project physical 3D anti-solar tail vector onto screen for true tail orientation
          tmpTail.set(
            comet.tailX * BODY_LAYER_RADIUS,
            comet.tailY * BODY_LAYER_RADIUS,
            comet.tailZ * BODY_LAYER_RADIUS,
          );
          tmpTail.project(camera);
          const txRaw = ((tmpTail.x + 1) / 2) * w;
          const tyRaw = ((-tmpTail.y + 1) / 2) * h;
          const dtx = txRaw - hx;
          const dty = tyRaw - hy;
          const tailAngle =
            Math.hypot(dtx, dty) > 0.25 && tmpTail.z <= 1
              ? Math.atan2(dty, dtx)
              : -Math.PI * 0.25;

          const drawW = (68 + brightness * 58) * (isSelectedComet ? 1.22 : 1.0);
          const drawH = drawW * (224 / 512);

          if (spriteImg && spriteImg.complete && spriteImg.naturalWidth > 0) {
            ctx.save();
            if (skyClip?.mode === "path") ctx.clip(skyClip.path);
            ctx.translate(hx, hy);
            ctx.rotate(tailAngle);
            ctx.globalCompositeOperation = "lighter";
            ctx.globalAlpha = Math.min(1, 0.78 + brightness * 0.22);
            // Measured exact peak coma centroid in public/textures/comet-sprite.png: (0.1428, 0.5016)
            ctx.drawImage(
              spriteImg,
              -drawW * 0.1428,
              -drawH * 0.5016,
              drawW,
              drawH,
            );
            ctx.restore();
          } else if (!headHidden) {
            // Instant fallback while PNG decodes on frame 0
            const rGlow = 5 + brightness * 4;
            const g = ctx.createRadialGradient(hx, hy, 0.5, hx, hy, rGlow * 2);
            g.addColorStop(0, "rgba(255, 255, 255, 0.98)");
            g.addColorStop(0.45, "rgba(255, 255, 255, 0.45)");
            g.addColorStop(1, "rgba(255, 255, 255, 0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(hx, hy, rGlow * 2, 0, Math.PI * 2);
            ctx.fill();
          }

          if (t.showNames && !headHidden) {
            ctx.font = isSelectedComet
              ? "600 10.5px ui-monospace, monospace"
              : "500 9.5px ui-monospace, monospace";
            ctx.fillStyle = isSelectedComet ? "#ffffff" : "rgba(248, 250, 252, 0.90)";
            ctx.shadowColor = "rgba(0, 0, 0, 0.92)";
            ctx.shadowBlur = 4;
            ctx.fillText(comet.name, hx + 12, hy + 2);
            ctx.shadowBlur = 0;
          }
        }
      }

      // 6C. Active Meteor Shower Radiants (IAU MDC & IMO) + Same-Day Observed NASA CNEOS Fireballs
      // Pure astronomical radiant & burst markers using glowing 3-streak PNG sprite (ZERO fake simulation!)
      if (t.showMeteors && (meteors.length > 0 || fireballs.length > 0)) {
        const meteorImg = meteorSpriteImgRef.current;
        const tmpPt = new THREE.Vector3();
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";

        for (const m of meteors) {
          if (t.showGround && m.altDeg < getLandscapeHorizonAlt(m.azDeg)) continue;
          tmpPt.set(m.x, m.y, m.z);
          tmpPt.project(camera);
          if (tmpPt.z > 1) continue;
          const mx = ((tmpPt.x + 1) / 2) * w;
          const my = ((-tmpPt.y + 1) / 2) * h;
          if (mx < -90 || mx > w + 90 || my < -90 || my > h + 90) continue;

          const isSelectedMeteor = sel?.id === m.id;
          const isPeak = m.status === "peak";
          const spriteSize = (isPeak ? 42 : 32) * (isSelectedMeteor ? 1.22 : 1.0);

          // Crisp subtle radiant crosshair ring around exact J2000 drifted radiant point
          ctx.save();
          const meteorClip = getSkyClip();
          if (meteorClip?.mode === "all") {
            ctx.restore();
            continue;
          }
          if (meteorClip?.mode === "path") ctx.clip(meteorClip.path);
          ctx.strokeStyle = isPeak
            ? "rgba(253, 224, 71, 0.58)"
            : "rgba(186, 230, 253, 0.42)";
          ctx.lineWidth = isSelectedMeteor ? 1.4 : 1.0;
          ctx.beginPath();
          ctx.arc(mx, my, isPeak ? 12 : 9.5, 0, Math.PI * 2);
          ctx.stroke();

          if (meteorImg && meteorImg.complete && meteorImg.naturalWidth > 0) {
            ctx.globalCompositeOperation = "lighter";
            ctx.globalAlpha = isPeak ? 0.98 : 0.85;
            ctx.drawImage(
              meteorImg,
              mx - spriteSize * 0.5,
              my - spriteSize * 0.5,
              spriteSize,
              spriteSize,
            );
          } else {
            ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
            ctx.beginPath();
            ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          if (t.showNames) {
            const rateTag =
              m.predictedHourlyRate >= 1
                ? ` · ~${Math.round(m.predictedHourlyRate)}/hr`
                : isPeak
                  ? ` · ZHR ${Math.round(m.predictedZhrNow)}`
                  : "";
            const label = `${isPeak ? "PEAK · " : ""}${m.name}${rateTag}`;
            ctx.font = isSelectedMeteor || isPeak
              ? "600 10px ui-monospace, monospace"
              : "500 9.2px ui-monospace, monospace";
            ctx.fillStyle = isPeak ? "#fef08a" : "rgba(241, 245, 249, 0.90)";
            ctx.shadowColor = "rgba(0, 0, 0, 0.92)";
            ctx.shadowBlur = 4;
            ctx.fillText(label, mx + 15, my + 1);
            ctx.shadowBlur = 0;
          }
        }

        // Same-day line-of-sight observed NASA JPL CNEOS atmospheric bolide bursts
        for (const fb of fireballs) {
          if (t.showGround && fb.altDeg < getLandscapeHorizonAlt(fb.azDeg)) continue;
          tmpPt.set(fb.x, fb.y, fb.z);
          tmpPt.project(camera);
          if (tmpPt.z > 1) continue;
          const fx = ((tmpPt.x + 1) / 2) * w;
          const fy = ((-tmpPt.y + 1) / 2) * h;
          if (fx < -90 || fx > w + 90 || fy < -90 || fy > h + 90) continue;

          const isSelectedFb = sel?.id === fb.id;
          ctx.save();
          const fireballClip = getSkyClip();
          if (fireballClip?.mode === "all") {
            ctx.restore();
            continue;
          }
          if (fireballClip?.mode === "path") ctx.clip(fireballClip.path);
          ctx.strokeStyle = "rgba(251, 191, 36, 0.85)";
          ctx.lineWidth = isSelectedFb ? 1.8 : 1.25;
          ctx.beginPath();
          ctx.arc(fx, fy, 11, 0, Math.PI * 2);
          ctx.stroke();
          if (meteorImg && meteorImg.complete && meteorImg.naturalWidth > 0) {
            ctx.globalCompositeOperation = "lighter";
            ctx.drawImage(meteorImg, fx - 18, fy - 18, 36, 36);
          }
          ctx.restore();

          if (t.showNames) {
            ctx.font = "600 9.5px ui-monospace, monospace";
            ctx.fillStyle = "#fde68a";
            ctx.shadowColor = "rgba(0, 0, 0, 0.92)";
            ctx.shadowBlur = 4;
            ctx.fillText(`CNEOS ${fb.impactEnergyKt.toFixed(2)}kt`, fx + 14, fy + 1);
            ctx.shadowBlur = 0;
          }
        }
      }

      // 7. Selected Target Precision Reticle
      if (sel) {
        const p = proj(sel.azimuthDeg, sel.altitudeDeg, BODY_LAYER_RADIUS);
        if (p) {
          ctx.strokeStyle = isMobileSkyPrestige ? "#e8c682" : "#38bdf8";
          ctx.lineWidth = isMobileSkyPrestige ? 1.25 : 1.4;
          ctx.shadowColor = isMobileSkyPrestige
            ? "rgba(232, 198, 130, 0.72)"
            : "rgba(56, 189, 248, 0.8)";
          ctx.shadowBlur = 8;
          const r = 15;
          const tick = 5;
          // Four precision corner arcs/ticks
          ctx.beginPath();
          if (isMobileSkyPrestige) ctx.setLineDash([12, 7]);
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(p.x - r - tick, p.y); ctx.lineTo(p.x - r + 2, p.y);
          ctx.moveTo(p.x + r - 2, p.y); ctx.lineTo(p.x + r + tick, p.y);
          ctx.moveTo(p.x, p.y - r - tick); ctx.lineTo(p.x, p.y - r + 2);
          ctx.moveTo(p.x, p.y + r - 2); ctx.lineTo(p.x, p.y + r + tick);
          ctx.stroke();
        }

        // 8. Live Gyro 3D Target Finder Guide Arrow (keeps Gyro ON while guiding phone to target!)
        if (gyroEnabledRef.current) {
          const camQ: UnitQuaternion = {
            x: camera.quaternion.x,
            y: camera.quaternion.y,
            z: camera.quaternion.z,
            w: camera.quaternion.w,
          };
          const guide = computeGyroTargetGuide(camQ, sel.azimuthDeg, sel.altitudeDeg);
          const cx = w * 0.5;
          const cy = h * 0.5;
          const ringR = Math.max(46, Math.min(82, Math.min(w, h) * 0.21));

          if (guide.lockState === "locked") {
            if (!wasGyroTargetLockedRef.current) {
              wasGyroTargetLockedRef.current = true;
              playSfx("lock");
              void triggerLightHaptic();
            }
            // Bold, high-contrast emerald target-acquired reticle at center
            ctx.save();
            // Dark contrast back-ring so emerald lock pops cleanly on both bright day & night skies
            ctx.strokeStyle = "rgba(0, 0, 0, 0.65)";
            ctx.lineWidth = 6.5;
            ctx.beginPath();
            ctx.arc(cx, cy, 34, 0, Math.PI * 2);
            ctx.stroke();

            ctx.strokeStyle = "#34d399";
            ctx.lineWidth = 3.8;
            ctx.shadowColor = "rgba(52, 211, 153, 0.95)";
            ctx.shadowBlur = 18;
            ctx.beginPath();
            ctx.arc(cx, cy, 34, 0, Math.PI * 2);
            ctx.stroke();

            // Bold outer acquisition tick brackets
            ctx.lineWidth = 2.8;
            const tickIn = 40;
            const tickOut = 48;
            ctx.beginPath();
            ctx.moveTo(cx, cy - tickIn); ctx.lineTo(cx, cy - tickOut);
            ctx.moveTo(cx, cy + tickIn); ctx.lineTo(cx, cy + tickOut);
            ctx.moveTo(cx - tickIn, cy); ctx.lineTo(cx - tickOut, cy);
            ctx.moveTo(cx + tickIn, cy); ctx.lineTo(cx + tickOut, cy);
            ctx.stroke();

            // High-contrast pill label
            const lockText = `LOCKED · ${sel.name.toUpperCase()}`;
            ctx.font = "700 12px ui-monospace, SFMono-Regular, monospace";
            const tw = ctx.measureText(lockText).width;
            ctx.shadowBlur = 0;
            ctx.fillStyle = "rgba(2, 8, 20, 0.84)";
            ctx.beginPath();
            ctx.roundRect(cx - tw * 0.5 - 12, cy + 52, tw + 24, 24, 12);
            ctx.fill();
            ctx.strokeStyle = "rgba(52, 211, 153, 0.7)";
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "#6ee7b7";
            ctx.fillText(lockText, cx, cy + 64);
            ctx.restore();
          } else {
            wasGyroTargetLockedRef.current = false;
            const accent = guide.lockState === "approaching" ? "#38bdf8" : "#fbbf24";
            const accentRing =
              guide.lockState === "approaching"
                ? "rgba(56, 189, 248, 0.92)"
                : "rgba(251, 191, 36, 0.90)";
            const accentSoft =
              guide.lockState === "approaching"
                ? "rgba(56, 189, 248, 0.55)"
                : "rgba(251, 191, 36, 0.55)";

            ctx.save();
            // Dark contrast back-ring so guide ring is unmistakably bold over bright skies or Milky Way
            ctx.strokeStyle = "rgba(0, 0, 0, 0.62)";
            ctx.lineWidth = 6.5;
            ctx.shadowBlur = 0;
            ctx.beginPath();
            ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
            ctx.stroke();

            // Bold luminous primary guide ring
            ctx.strokeStyle = accentRing;
            ctx.lineWidth = 3.8;
            ctx.shadowColor = accent;
            ctx.shadowBlur = 16;
            ctx.beginPath();
            ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
            ctx.stroke();

            // Inner precision crosshair (bold white + dark outline)
            ctx.shadowBlur = 0;
            ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(cx - 8, cy); ctx.lineTo(cx + 8, cy);
            ctx.moveTo(cx, cy - 8); ctx.lineTo(cx, cy + 8);
            ctx.stroke();

            // Bold dashed tether line when target enters viewport
            if (p && guide.isInFront) {
              ctx.save();
              ctx.strokeStyle = accentSoft;
              ctx.lineWidth = 2.4;
              ctx.setLineDash([6, 5]);
              ctx.beginPath();
              ctx.moveTo(cx + guide.screenDirX * (ringR + 14), cy + guide.screenDirY * (ringR + 14));
              ctx.lineTo(p.x, p.y);
              ctx.stroke();
              ctx.restore();
            }

            // Bold oversized directional chevron arrow orbiting the guide ring toward target
            const tipX = cx + guide.screenDirX * (ringR + 16);
            const tipY = cy + guide.screenDirY * (ringR + 16);
            ctx.save();
            ctx.translate(tipX, tipY);
            ctx.rotate(guide.screenAngleRad);
            ctx.fillStyle = accent;
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.6;
            ctx.shadowColor = accent;
            ctx.shadowBlur = 16;
            ctx.beginPath();
            ctx.moveTo(13, 0);
            ctx.lineTo(-12, -10.5);
            ctx.lineTo(-6, 0);
            ctx.lineTo(-12, 10.5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();

            // High-contrast badge pill below guide ring (target name + angular distance)
            const guideLabel = `${sel.name.toUpperCase()} · ${Math.round(guide.angularDistanceDeg)}°`;
            ctx.font = "700 12px ui-monospace, SFMono-Regular, monospace";
            const lw = ctx.measureText(guideLabel).width;
            ctx.shadowBlur = 0;
            ctx.fillStyle = "rgba(2, 6, 18, 0.84)";
            ctx.beginPath();
            ctx.roundRect(cx - lw * 0.5 - 12, cy + ringR + 24, lw + 24, 24, 12);
            ctx.fill();
            ctx.strokeStyle = accentRing;
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = accent;
            ctx.fillText(guideLabel, cx, cy + ringR + 36);

            if (sel.altitudeDeg < 0) {
              ctx.font = "600 10px ui-monospace, SFMono-Regular, monospace";
              ctx.fillStyle = "#fde68a";
              ctx.fillText("BELOW HORIZON", cx, cy + ringR + 58);
            }
            ctx.restore();
          }
        }
      }

      // 8B. On-Click Full SGP4 Satellite Pass Arc (AOS -> Peak -> LOS; Gold Sunlit vs Blue Shadow)
      if (t.showSatellites && satArc && satArc.points.length >= 2) {
        const tmpArc = new THREE.Vector3();
        ctx.save();
        const arcClip = getSkyClip();
        if (arcClip?.mode === "path") ctx.clip(arcClip.path);
        else if (arcClip?.mode === "all") {
          ctx.beginPath();
          ctx.rect(0, 0, 0, 0);
          ctx.clip();
        }
        ctx.lineCap = "round";
        for (let i = 0; i < satArc.points.length - 1; i++) {
          const pA = satArc.points[i];
          const pB = satArc.points[i + 1];
          tmpArc.set(pA.x, pA.y, pA.z).project(camera);
          if (tmpArc.z > 1) continue;
          const ax = ((tmpArc.x + 1) / 2) * w;
          const ay = ((-tmpArc.y + 1) / 2) * h;

          tmpArc.set(pB.x, pB.y, pB.z).project(camera);
          if (tmpArc.z > 1) continue;
          const bx = ((tmpArc.x + 1) / 2) * w;
          const by = ((-tmpArc.y + 1) / 2) * h;

          ctx.strokeStyle = pA.isSunlit
            ? "rgba(253, 224, 71, 0.85)"
            : "rgba(56, 189, 248, 0.55)";
          ctx.lineWidth = pA.isSunlit ? 2.2 : 1.4;
          ctx.setLineDash(pA.isSunlit ? [] : [5, 5]);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
        ctx.setLineDash([]);

        // Peak point marker along pass arc
        let maxPt = satArc.points[0];
        for (const pt of satArc.points) {
          if (pt.altDeg > maxPt.altDeg) maxPt = pt;
        }
        const pk = proj(maxPt.azDeg, maxPt.altDeg, SATELLITE_LAYER_RADIUS - 2);
        if (pk) {
          ctx.fillStyle = "#fde047";
          ctx.beginPath();
          ctx.arc(pk.x, pk.y, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = "600 9.5px ui-monospace, monospace";
          ctx.fillStyle = "#fef08a";
          ctx.textAlign = "left";
          ctx.fillText(`MAX ${satArc.maxAltDeg}°`, pk.x + 6, pk.y - 3);
        }
        ctx.restore();
      }

      // 8C. Planetary Moons in True Optical Separation on Sky Dome (when zoomed <= 10° or parent/moon selected)
      if (
        t.showBodies &&
        planetMoons.length > 0 &&
        (camFovRef.current <= 10 || sel?.type === "planet" || sel?.type === "planetary_moon")
      ) {
        ctx.save();
        const moonClip = getSkyClip();
        if (moonClip?.mode === "path") ctx.clip(moonClip.path);
        else if (moonClip?.mode === "all") {
          ctx.beginPath();
          ctx.rect(0, 0, 0, 0);
          ctx.clip();
        }
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        for (const pm of planetMoons) {
          const pp = proj(pm.azDeg, pm.altDeg, BODY_LAYER_RADIUS);
          if (!pp) continue;
          const isSelectedMoon =
            sel?.type === "planetary_moon" &&
            (sel.id === pm.id || sel.planetaryMoonInfo?.catalogId === pm.catalogId);
          ctx.fillStyle = pm.colorHex;
          ctx.beginPath();
          ctx.arc(pp.x, pp.y, isSelectedMoon ? 3.2 : 2.5, 0, Math.PI * 2);
          ctx.fill();
          if (isSelectedMoon) {
            ctx.strokeStyle = isMobileSkyPrestige ? "#f6e4bc" : "#7dd3fc";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(pp.x, pp.y, 7.5, 0, Math.PI * 2);
            ctx.stroke();
          }
          if (camFovRef.current <= 8 || isSelectedMoon) {
            ctx.font = isSelectedMoon ? "600 9.5px ui-monospace, monospace" : "500 9px ui-monospace, monospace";
            ctx.fillStyle = isSelectedMoon ? "#ffffff" : "rgba(241, 245, 249, 0.92)";
            ctx.shadowColor = "rgba(0,0,0,0.9)";
            ctx.shadowBlur = 3;
            ctx.fillText(pm.name, pp.x + (isSelectedMoon ? 10 : 6), pp.y);
            ctx.shadowBlur = 0;
          }
        }
        ctx.restore();
      }

      // 8D. Telescope Eyepiece / Optical Camera Sensor FOV Reticle Overlay
      if (t.eyepieceId !== "none") {
        const preset = EYEPIECE_OPTICAL_PRESETS.find((p) => p.id === t.eyepieceId);
        if (preset && preset.fovWidthDeg > 0) {
          const rx = projectAngularSpanPx(preset.fovWidthDeg, camFovRef.current, h) * 0.5;
          const ry = projectAngularSpanPx(preset.fovHeightDeg, camFovRef.current, h) * 0.5;
          const cx = w * 0.5;
          const cy = h * 0.5;
          ctx.save();
          ctx.strokeStyle = isMobileSkyPrestige
            ? "rgba(232, 198, 130, 0.78)"
            : "rgba(56, 189, 248, 0.78)";
          ctx.lineWidth = 1.3;
          ctx.setLineDash([6, 4]);
          if (preset.shape === "circle") {
            ctx.beginPath();
            ctx.arc(cx, cy, Math.max(8, rx), 0, Math.PI * 2);
            ctx.stroke();
          } else {
            const rw = Math.max(14, rx * 2);
            const rh = Math.max(10, ry * 2);
            ctx.strokeRect(cx - rw * 0.5, cy - rh * 0.5, rw, rh);
          }
          ctx.setLineDash([]);
          ctx.font = "600 9.5px ui-monospace, monospace";
          ctx.fillStyle = isMobileSkyPrestige
            ? "rgba(246, 228, 188, 0.94)"
            : "rgba(186, 230, 253, 0.92)";
          ctx.textAlign = "center";
          ctx.shadowColor = "rgba(0,0,0,0.9)";
          ctx.shadowBlur = 4;
          ctx.fillText(
            `${preset.shortLabel} (${preset.fovWidthDeg.toFixed(preset.fovWidthDeg < 2 ? 2 : 1)}° TFOV)`,
            cx,
            cy + Math.max(18, ry + 14),
          );
          ctx.restore();
        }
      }

      ctx.restore();
    };

    renderer.setAnimationLoop(animate);

    return () => {
      renderer.setAnimationLoop(null);
      vrController.dispose();
      skyVrRef.current = null;
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUpOrCancel);
      window.removeEventListener("pointercancel", onPointerUpOrCancel);
      dom.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onOrientationChange);
      window.clearTimeout(orientationResizeTimer);
      horizonTex.dispose();
      groundCapTex.dispose();
      vrCometTex.dispose();
      vrCometPlaneGeo.dispose();
      vrCometMeshMap.forEach((m) => (m.material as THREE.Material).dispose());
      vrMeteorTex.dispose();
      vrMeteorRingGeo.dispose();
      vrMeteorNodeMap.forEach((grp) => {
        grp.traverse((child) => {
          if (child instanceof THREE.Sprite || child instanceof THREE.Mesh) {
            (child.material as THREE.Material).dispose();
          }
        });
      });
      satSpriteMatCache.forEach(({ tex, mat }) => {
        tex.dispose();
        mat.dispose();
      });
      satTrailsGeom.dispose();
      satTrailsMat.dispose();
      landscapeMesh.geometry.dispose();
      landscapeMat.dispose();
      renderer.dispose();
      if (dom.parentNode) dom.parentNode.removeChild(dom);
    };
  }, []);

  // ── Formatted Observer Local Clock ─────────────────────────────────────────
  const localClock = useMemo(
    () => formatObserverClock(observationDate, location, true),
    [observationDate, location],
  );

  const skyPhaseLabel = solarState.isDaylight
    ? "Daylight"
    : solarState.isCivilTwilight
      ? "Civil Twilight"
      : solarState.isNauticalTwilight
        ? "Nautical Twilight"
        : solarState.isAstronomicalTwilight
          ? "Astro Twilight"
          : "Night Sky";

  const handleJumpTonight = useCallback(() => {
    const tonight = getObserverLocalHourDate(observationDate, location, 21);
    if (isMobileGated && !isDateWithinFreeWindow(tonight)) {
      requirePro("time_machine");
      return;
    }
    setTimeOffsetMinutes(Math.round((tonight.getTime() - Date.now()) / 60000));
    setWarpSpeed(0);
  }, [observationDate, location, isMobileGated, requirePro]);

  const handleJumpToRise = useCallback(
    (hoursFromNow: number) => {
      const targetOffset = timeOffsetMinutes + Math.round(hoursFromNow * 60);
      if (isMobileGated && Math.abs(targetOffset) > FREE_TIME_WINDOW_MINUTES) {
        requirePro("time_machine");
        return;
      }
      setTimeOffsetMinutes(targetOffset);
      setWarpSpeed(0);
      if (liveSelectedTarget) {
        setTimeout(() => flyCameraTo(liveSelectedTarget.azimuthDeg, 12), 120);
      }
    },
    [flyCameraTo, liveSelectedTarget, timeOffsetMinutes, isMobileGated, requirePro],
  );

  const isLive = timeOffsetMinutes === 0 && warpSpeed === 0;

  useEffect(() => {
    vrActionRef.current = {
      jumpTonight: handleJumpTonight,
      pickSkyAt: (azDeg, altDeg) => {
        const angularDistDeg = (az1: number, alt1: number, az2: number, alt2: number) => {
          const dAz = ((((az1 - az2 + 540) % 360) - 180) * Math.PI) / 180;
          const a1 = (alt1 * Math.PI) / 180;
          const a2 = (alt2 * Math.PI) / 180;
          const cosD = Math.max(
            -1,
            Math.min(1, Math.sin(a1) * Math.sin(a2) + Math.cos(a1) * Math.cos(a2) * Math.cos(dAz)),
          );
          return (Math.acos(cosD) * 180) / Math.PI;
        };

        let bestObj: SkyVrPickedObject | null = null;
        let bestDist = 9.0;

        // 1. Sun, Moon & 7 Planets
        if (showBodies) {
          const vrBodies = [
            {
              id: "sun",
              name: "Sun",
              category: "G2V Star",
              azimuthDeg: solarState.azimuthDeg,
              altitudeDeg: solarState.altitudeDeg,
              mag: -26.7,
            },
            {
              id: "moon",
              name: "Moon",
              category: `Natural Satellite · ${Math.round((topoMoon.illuminationFraction ?? 0.5) * 100)}% Lit`,
              azimuthDeg: topoMoon.azimuthDeg,
              altitudeDeg: topoMoon.altitudeDeg,
              mag: topoMoon.mag,
            },
            ...topoPlanets.map((p) => ({
              id: p.id,
              name: p.name,
              category: "Solar System Planet",
              azimuthDeg: p.azimuthDeg,
              altitudeDeg: p.altitudeDeg,
              mag: p.mag,
            })),
          ];

          for (const b of vrBodies) {
            if (showGround && b.altitudeDeg < -2) continue;
            const d = angularDistDeg(azDeg, altDeg, b.azimuthDeg, b.altitudeDeg);
            if (d < bestDist) {
              bestDist = d;
              const prof = BODY_PROFILES[b.id.toLowerCase()];
              bestObj = {
                id: `body:${b.id}`,
                name: b.name,
                category: b.category,
                azDeg: b.azimuthDeg,
                altDeg: b.altitudeDeg,
                magLabel: `${b.mag.toFixed(1)} mag`,
                distanceLabel: prof?.distanceLy ?? "Solar System",
                statusLabel: b.altitudeDeg >= 0 ? "Visible" : "Below Horizon",
                summary:
                  prof?.description ??
                  `${b.name} tracked live in topocentric sky coordinates from ${location.name}.`,
                funFact: prof?.funFact ?? null,
              };
            }
          }
        }

        // 2. Active Comets (NASA/JPL SBDB)
        if (showComets) {
          for (const comet of topoComets) {
            if (showGround && comet.altitudeDeg < -2) continue;
            const d = angularDistDeg(azDeg, altDeg, comet.azimuthDeg, comet.altitudeDeg);
            if (d < 8.0 && d < bestDist) {
              bestDist = d;
              const daysLabel =
                comet.daysFromPerihelion < 0
                  ? `${Math.abs(Math.round(comet.daysFromPerihelion))}d to perihelion`
                  : `${Math.round(comet.daysFromPerihelion)}d past perihelion`;
              bestObj = {
                id: `comet:${comet.id}`,
                name: comet.name,
                category: `NASA/JPL Comet · ${comet.orbitClass}`,
                azDeg: comet.azimuthDeg,
                altDeg: comet.altitudeDeg,
                metric1Title: "MAGNITUDE",
                metric2Title: "EARTH DIST",
                magLabel: `${comet.mag.toFixed(1)} mag`,
                distanceLabel: `${comet.geocentricAu.toFixed(3)} AU`,
                statusLabel: `${comet.heliocentricAu.toFixed(2)} AU Sun`,
                summary: `Designation ${comet.designation}. Heliocentric r = ${comet.heliocentricAu.toFixed(3)} AU, perihelion q = ${comet.perihelionAu.toFixed(3)} AU (${comet.perihelionDateIso}), eccentricity e = ${comet.eccentricity.toFixed(4)}, solar elongation ${comet.elongationDeg.toFixed(1)}°.`,
                funFact: `${daysLabel} · Anti-solar tail PA ${Math.round(comet.tailPaDeg)}°`,
              };
            }
          }
        }

        // 3. Active Meteor Showers (IAU MDC / IMO) & Same-Day NASA CNEOS Fireballs
        if (showMeteors) {
          for (const m of topoMeteors) {
            if (showGround && m.altDeg < -2) continue;
            const d = angularDistDeg(azDeg, altDeg, m.azDeg, m.altDeg);
            if (d < 8.5 && d < bestDist) {
              bestDist = d;
              const rateStr =
                m.predictedHourlyRate >= 1
                  ? `~${Math.round(m.predictedHourlyRate)}/hr (ZHR ${Math.round(m.predictedZhrNow)})`
                  : `ZHR ${Math.round(m.predictedZhrNow)} (max ${m.zhrMax})`;
              bestObj = {
                id: `meteor:${m.id}`,
                name: m.name,
                category: `IAU Meteor Shower · ${m.code}`,
                azDeg: m.azDeg,
                altDeg: m.altDeg,
                metric1Title: "EST. RATE",
                metric2Title: "ENTRY SPEED",
                magLabel: rateStr,
                distanceLabel: `${m.velocityKmS} km/s`,
                statusLabel: m.status === "peak" ? "PEAK ACTIVE" : "ACTIVE",
                summary: `${m.visibilityLabel}. ${m.note} Radiant J2000 RA ${m.raDeg.toFixed(1)}°, Dec ${m.decDeg >= 0 ? "+" : ""}${m.decDeg.toFixed(1)}°. Peak UTC: ${m.peakDateIso.slice(0, 10)}.`,
                funFact: `Parent body: ${m.parentBody}`,
              };
            }
          }

          for (const fb of activeDayFireballs) {
            if (showGround && fb.altDeg < -2) continue;
            const d = angularDistDeg(azDeg, altDeg, fb.azDeg, fb.altDeg);
            if (d < 8.5 && d < bestDist) {
              bestDist = d;
              bestObj = {
                id: `fireball:${fb.id}`,
                name: `CNEOS Fireball`,
                category: "NASA JPL Atmospheric Bolide",
                azDeg: fb.azDeg,
                altDeg: fb.altDeg,
                metric1Title: "IMPACT ENERGY",
                metric2Title: "SLANT RANGE",
                magLabel: `${fb.impactEnergyKt.toFixed(2)} kt TNT`,
                distanceLabel: `${Math.round(fb.slantRangeKm).toLocaleString()} km`,
                statusLabel: fb.dateLabel.slice(0, 10),
                summary: `Observed atmospheric bolide at ${fb.dateLabel} UTC (${fb.latitude.toFixed(2)}°, ${fb.longitude.toFixed(2)}°). Burst altitude: ${fb.altitudeKm !== null ? `${fb.altitudeKm.toFixed(1)} km` : "N/A"}, entry speed: ${fb.velocityKmS !== null ? `${fb.velocityKmS.toFixed(1)} km/s` : "N/A"}.`,
                funFact: `Ground distance ${Math.round(fb.groundDistanceKm).toLocaleString()} km · Radiated ${fb.radiatedEnergy10e10J.toFixed(1)}×10¹⁰ J`,
              };
            }
          }
        }

        // 4. Live Orbital Satellites (ISS, Tiangong, Hubble, Starlink, Weather, GNSS, Science)
        if (showSatellites) {
          for (const sat of topoSats.satellites) {
            if (showGround && sat.altitudeDeg < 0) continue;
            const d = angularDistDeg(azDeg, altDeg, sat.azimuthDeg, sat.altitudeDeg);
            if (d < 7.5 && d < bestDist) {
              bestDist = d;
              bestObj = {
                id: `sat:${sat.id}`,
                name: sat.name,
                category: `Satellite · ${sat.categoryLabel}`,
                azDeg: sat.azimuthDeg,
                altDeg: sat.altitudeDeg,
                metric1Title: "ORBIT ALT",
                metric2Title: "VELOCITY",
                magLabel: `${Math.round(sat.altitudeKm).toLocaleString()} km`,
                distanceLabel: `${sat.speedKmS.toFixed(2)} km/s`,
                statusLabel: sat.isSunlit ? "Sunlit" : "In Earth Shadow",
                summary: `NORAD #${sat.noradId}${sat.intlDesig ? ` (${sat.intlDesig})` : ""}. Live SGP4 propagation from ${location.name}: slant range ${Math.round(sat.rangeKm).toLocaleString()} km, orbital velocity ${Math.round(sat.speedKmH).toLocaleString()} km/h.`,
                funFact: sat.isSunlit
                  ? "Currently illuminated by sunlight above Earth's shadow — visible to naked eye/optics."
                  : "Currently passing through Earth's shadow cone (eclipsed).",
              };
            }
          }
        }

        // 5. Deep Sky Nebulae & Galaxies
        if (showNebulae) {
          for (const neb of topoNebulae) {
            if (showGround && neb.altitudeDeg < 0) continue;
            const d = angularDistDeg(azDeg, altDeg, neb.azimuthDeg, neb.altitudeDeg);
            if (d < 8.0 && d < bestDist) {
              bestDist = d;
              bestObj = {
                id: `nebula:${neb.id}`,
                name: `${neb.name} (${neb.messierNgc})`,
                category: `Deep Sky · ${neb.typeLabel}`,
                azDeg: neb.azimuthDeg,
                altDeg: neb.altitudeDeg,
                metric1Title: "MAGNITUDE",
                metric2Title: "DISTANCE",
                magLabel: `${neb.mag.toFixed(1)} mag`,
                distanceLabel: neb.distanceLy,
                statusLabel: neb.constellation,
                summary: neb.description,
                funFact: `Constellation: ${neb.constellation} · Catalog: ${neb.messierNgc}`,
              };
            }
          }
        }

        // 6. Bright Yale BSC5 Stars
        for (const s of topoStars) {
          if (!s.name || s.mag > 3.5) continue;
          if (showGround && s.altitudeDeg < 0) continue;
          const d = angularDistDeg(azDeg, altDeg, s.azimuthDeg, s.altitudeDeg);
          if (d < 6.8 && d < bestDist) {
            bestDist = d;
            const prof = STAR_PROFILES[s.name.toLowerCase()];
            bestObj = {
              id: `star:${s.name}`,
              name: s.name,
              category: prof?.spectralType ? `Star · ${prof.spectralType}` : "Bright Star",
              azDeg: s.azimuthDeg,
              altDeg: s.altitudeDeg,
              magLabel: `${s.mag.toFixed(2)} mag`,
              distanceLabel: prof?.distanceLy ?? "Milky Way",
              statusLabel: s.altitudeDeg >= 0 ? "Visible" : "Below Horizon",
              summary:
                prof?.description ??
                `Cataloged Yale BSC5 star visible at Azimuth ${Math.round(s.azimuthDeg)}° and Altitude ${s.altitudeDeg.toFixed(1)}°.`,
              funFact: prof?.funFact ?? null,
            };
          }
        }

        // 7. 88 IAU Constellations (fallback when pointing near constellation center)
        if (!bestObj && showConstellations) {
          let bestConDist = 13.0;
          for (const c of constellations) {
            if (showGround && c.centerAltDeg < 0) continue;
            const d = angularDistDeg(azDeg, altDeg, c.centerAzDeg, c.centerAltDeg);
            if (d < bestConDist) {
              bestConDist = d;
              const prof = getConstellationProfile(c.abbreviation || c.name);
              bestObj = {
                id: `con:${c.abbreviation}`,
                name: c.name,
                category: `IAU Constellation · ${c.abbreviation}`,
                azDeg: c.centerAzDeg,
                altDeg: c.centerAltDeg,
                metric1Title: "ALPHA STAR",
                metric2Title: "BEST MONTH",
                magLabel: prof?.brightestStar ?? "IAU 88",
                distanceLabel: prof?.monthBestSeen ?? "Deep Sky",
                statusLabel: c.centerAltDeg >= 0 ? "Visible" : "Below Horizon",
                summary:
                  prof?.mythology ??
                  prof?.englishName ??
                  `Official IAU constellation ${c.name} (${c.abbreviation}) centered at Az ${Math.round(c.centerAzDeg)}°, Alt ${c.centerAltDeg.toFixed(1)}°.`,
                funFact: prof?.englishName ? `Meaning: "${prof.englishName}"` : null,
              };
            }
          }
        }

        return bestObj;
      },
    };
  }, [
    handleJumpTonight,
    location.name,
    showBodies,
    showComets,
    showMeteors,
    showSatellites,
    showNebulae,
    showConstellations,
    showGround,
    solarState,
    topoMoon,
    topoPlanets,
    topoComets,
    topoMeteors,
    activeDayFireballs,
    topoSats,
    topoNebulae,
    topoStars,
    constellations,
  ]);

  useEffect(() => {
    // Prioritize space stations, telescopes, and high-elevation satellites for clean readable 3D labels
    const labeledSats = [
      ...topoSats.satellites.filter(
        (s) => s.category === "station" || s.category === "telescope",
      ),
      ...topoSats.satellites
        .filter((s) => s.category !== "station" && s.category !== "telescope" && s.altitudeDeg >= 12)
        .sort((a, b) => b.altitudeDeg - a.altitudeDeg)
        .slice(0, 12),
    ].slice(0, 18);

    skyVrRef.current?.syncState({
      locationName: location.name,
      clockLabel: `${localClock.dateStr} ${localClock.time} ${localClock.tzLabel}`,
      isLive,
      warpSpeed,
      showConstellations,
      showNames,
      showArt,
      showMilkyWay,
      showAtmosphere,
      showGround,
      showBodies,
      showNebulae,
      showComets,
      showMeteors,
      showSatellites,
      showAzimuthGrid,
      showEquatorialGrid,
      nightVision,
      bodyLabels: [
        {
          id: "sun",
          label: "Sun",
          azDeg: solarState.azimuthDeg,
          altDeg: solarState.altitudeDeg,
          color: "#fde68a",
          scale: 6.6,
        },
        {
          id: "moon",
          label: "Moon",
          azDeg: topoMoon.azimuthDeg,
          altDeg: topoMoon.altitudeDeg,
          color: "#f8fafc",
          scale: 6.4,
        },
        ...topoPlanets.map((b) => ({
          id: b.id,
          label: b.name,
          azDeg: b.azimuthDeg,
          altDeg: b.altitudeDeg,
          color: "#f6e4bc",
          scale: 5.4,
        })),
      ],
      cometLabels: topoComets.map((c) => ({
        id: c.id,
        label: `☄ ${c.name}`,
        azDeg: c.azimuthDeg,
        altDeg: c.altitudeDeg,
        color: "#e0f2fe",
        scale: 4.6,
      })),
      meteorLabels: [
        ...topoMeteors.map((m) => ({
          id: m.id,
          label: `${m.status === "peak" ? "PEAK · " : ""}${m.name}`,
          azDeg: m.azDeg,
          altDeg: m.altDeg,
          color: m.status === "peak" ? "#fef08a" : "#e2e8f0",
          scale: m.status === "peak" ? 5.0 : 4.4,
        })),
        ...activeDayFireballs.map((fb) => ({
          id: fb.id,
          label: `CNEOS ${fb.impactEnergyKt.toFixed(2)}kt`,
          azDeg: fb.azDeg,
          altDeg: fb.altDeg,
          color: "#fde68a",
          scale: 4.8,
        })),
      ],
      satelliteLabels: labeledSats.map((s) => ({
        id: s.id,
        label: s.name,
        azDeg: s.azimuthDeg,
        altDeg: s.altitudeDeg,
        color:
          s.category === "station"
            ? "#f5deb3"
            : s.category === "telescope"
              ? "#bae6fd"
              : "#86efac",
        scale: s.category === "station" || s.category === "telescope" ? 4.6 : 3.9,
      })),
      nebulaLabels: topoNebulae.map((neb) => ({
        id: neb.id,
        label: `${neb.name} (${neb.messierNgc})`,
        azDeg: neb.azimuthDeg,
        altDeg: neb.altitudeDeg,
        color: "rgba(216, 180, 254, 0.90)",
        scale: 4.0,
      })),
      constellationLabels: constellations.map((c) => ({
        id: c.abbreviation,
        label: c.name,
        azDeg: c.centerAzDeg,
        altDeg: c.centerAltDeg,
        color: "rgba(219, 234, 254, 0.88)",
      })),
    });
  }, [
    location.name,
    localClock.dateStr,
    localClock.time,
    localClock.tzLabel,
    isLive,
    warpSpeed,
    showConstellations,
    showNames,
    showArt,
    showMilkyWay,
    showAtmosphere,
    showGround,
    showBodies,
    showNebulae,
    showComets,
    showMeteors,
    showSatellites,
    showAzimuthGrid,
    showEquatorialGrid,
    nightVision,
    solarState,
    topoMoon,
    topoPlanets,
    topoComets,
    topoMeteors,
    activeDayFireballs,
    topoSats,
    topoNebulae,
    constellations,
  ]);

  const handleEnterVr = useCallback(async () => {
    setVrError(null);
    try {
      await skyVrRef.current?.enterVr();
    } catch {
      setVrError("Unable to start WebXR session on this browser.");
    }
  }, []);

  const openMobileControls = (panel: "menu" | "layers" | "time") => {
    void triggerLightHaptic();
    setMobilePopover(panel);
  };

  const closeMobileControls = () => {
    setMobilePopover(null);
    mobileMenuButtonRef.current?.focus({ preventScroll: true });
  };

  const openMobileGyroCalibration = () => {
    setMobilePopover(null);
    void handleOpenGyroCalibration();
  };

  const renderMobileZoom = (direction: "in" | "out") => (
    <button
      type="button"
      onClick={() => {
        void triggerLightHaptic();
        camFovRef.current = direction === "in"
          ? Math.max(0.5, camFovRef.current * 0.68)
          : Math.min(86, camFovRef.current * 1.45);
      }}
      aria-label={direction === "in" ? "Zoom In" : "Zoom Out"}
      title={direction === "in" ? "Zoom In" : "Zoom Out"}
      className={mobileStyles.control}
    >
      <SkyRasterIcon name={direction === "in" ? "plus" : "minus"} />
    </button>
  );

  return (
    <div
      className={`${mobileStyles.viewport} relative h-[100dvh] w-screen overflow-hidden bg-[#01030a] font-sans text-slate-100 select-none ${
        effectiveNightVision ? "sepia saturate-[400%] hue-rotate-[-50deg] brightness-[0.82]" : ""
      }`}
    >
      {/* ── Full-Viewport 3D WebGL Celestial Dome ─────────────────────────── */}
      <div ref={containerRef} className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing" />

      {/* ── Crisp 2D Typography & Reticle Overlay ─────────────────────────── */}
      <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 h-full w-full" />

      {isCompactMobileDeck ? (
        !viewMode && (
          <header className={mobileStyles.header}>
            <Link href="/" aria-label="Back to Home" title="Back to Home" className={mobileStyles.control}>
              <SkyRasterIcon name="back" />
            </Link>
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                setMobilePopover(null);
                setIsLocationModalOpen(true);
              }}
              title="Change Observer Location or Use GPS"
              className={`${mobileStyles.control} ${mobileStyles.location} min-w-0 text-sm`}
            >
              <span className="truncate">{location.name}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                setMobilePopover(null);
                setIsTimeModalOpen(true);
              }}
              aria-label={`Open Date & Time Controls: ${localClock.dateStr}, ${localClock.time}`}
              title={`${localClock.dateStr} · Open Date & Time Controls`}
              className={`${mobileStyles.control} shrink-0 font-mono text-xs whitespace-nowrap tabular-nums`}
            >
              <span className={mobileStyles.status} data-live={isLive} />
              {!isPortraitDeck && <span className="text-white/75">{localClock.dateStr}</span>}
              <span>{localClock.time}</span>
              <span className="text-white/75">{localClock.tzLabel}</span>
            </button>
            {canToggleOrientation && (
              <button
                type="button"
                onClick={handleToggleOrientation}
                disabled={isRotating}
                aria-label={isPortraitViewport ? "Switch to landscape" : "Switch to portrait"}
                title={isPortraitViewport ? "Switch to Landscape" : "Switch to Portrait"}
                className={mobileStyles.control}
              >
                <SkyRasterIcon name="rotate" />
              </button>
            )}
          </header>
        )
      ) : (
      <header
        className={`pointer-events-none fixed inset-x-0 top-0 z-30 px-safe pt-safe transition-opacity duration-300 sm:px-2.5 sm:pt-2.5 ${viewMode ? "opacity-0" : "opacity-100"}`}
        inert={viewMode}
      >
        <div
          className={`flex w-full items-center justify-between gap-2 ${
            isPortraitDeck ? "flex-wrap gap-y-1.5" : ""
          } ${viewMode ? "pointer-events-none" : "pointer-events-auto"}`}
        >
          {/* Top-Left Corner: Chamfered Aerospace HUD Brand Module */}
          <SkyHudFrame chamferPx={9} tone="default" className="h-10 shrink-0 lg:h-9">
            <div className="flex h-full items-center pr-3.5 pl-1">
              <Link
                href="/"
                aria-label="Back to Home"
                title="Back to Home"
                className="group inline-flex h-8 w-8 items-center justify-center text-slate-100 transition-colors hover:bg-sky-400/12 hover:text-white active:scale-90"
              >
                <ArrowLeft className="h-4.5 w-4.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] transition-transform group-hover:-translate-x-0.5" />
              </Link>

              <span className="mx-1.5 h-3.5 w-px bg-sky-200/20" />

              <div className="flex items-center gap-2 pl-0.5">
                {IS_MOBILE_BUILD || isCapacitorNative() ? (
                  <Image
                    src="/bumantara-icon.jpg"
                    alt="Bumantara"
                    width={22}
                    height={22}
                    className="h-[22px] w-[22px] rounded-full object-cover ring-1 ring-sky-300/45"
                  />
                ) : (
                  <Image
                    src="/cakrapala1.png"
                    alt="Cakrapala"
                    width={20}
                    height={20}
                    className="h-5 w-5 rounded-full object-contain opacity-95"
                  />
                )}
                <span className="font-[family-name:var(--font-orbitron)] text-[10.5px] font-medium tracking-[0.22em] text-white/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
                  SKY MAP
                </span>
              </div>
            </div>
          </SkyHudFrame>

          {/* Center: Unified Chamfered Aerospace Telemetry Bar (Location · Clock · Gyro Status)
              Portrait: drops to its own centered second row so nothing is hidden. */}
          <div className={isPortraitDeck ? "order-last flex w-full basis-full justify-center" : "contents"}>
          <SkyHudFrame
            chamferPx={10}
            tone={gyroEnabled ? "emerald" : "cyan"}
            accentNotches
            className={`h-10 lg:h-9 ${isPortraitDeck ? "max-w-full" : ""}`}
          >
            <div className={`flex h-full items-center ${isPortraitDeck ? "px-0.5" : "px-1.5"}`}>
              <button
                type="button"
                onClick={() => setIsLocationModalOpen(true)}
                className={`group flex h-8 min-w-0 cursor-pointer items-center gap-1.5 text-xs transition-colors hover:bg-sky-400/10 active:scale-95 ${
                  isPortraitDeck ? "px-2" : "px-3"
                }`}
                title="Change Observer Location or Use GPS"
              >
                <ObserverPinIcon className="h-3.5 w-3.5 shrink-0 text-sky-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]" />
                <span
                  className={`truncate font-medium text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] ${
                    isPortraitDeck ? "max-w-[92px]" : "max-w-[120px] sm:max-w-[180px]"
                  }`}
                >
                  {location.name}
                </span>
                <span className="hidden font-mono text-[10px] text-slate-300/80 lg:inline tabular-nums">
                  {Math.abs(location.latitude).toFixed(2)}°
                  {location.latitude >= 0 ? "N" : "S"},{" "}
                  {Math.abs(location.longitude).toFixed(2)}°
                  {location.longitude >= 0 ? "E" : "W"}
                </span>
              </button>

              <span
                className={`h-3.5 w-px bg-sky-200/20 ${isPortraitDeck ? "inline-block" : "hidden sm:inline-block"}`}
              />

              <button
                type="button"
                onClick={() => setIsTimeModalOpen(true)}
                className={`h-8 shrink-0 cursor-pointer items-center font-mono text-[11px] transition-colors hover:bg-sky-400/10 active:scale-95 ${
                  isPortraitDeck ? "flex gap-1.5 px-2" : "hidden gap-2 px-3 sm:flex"
                }`}
                title="Open Date & Time Controls"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isLive
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                      : "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]"
                  }`}
                />
                <span className="text-white tabular-nums whitespace-nowrap drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                  {localClock.time}
                </span>
                <span className="text-white/25">·</span>
                <span className="text-[10px] text-sky-200/90 tabular-nums whitespace-nowrap drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                  {localClock.dateStr}
                </span>
                <span className="hidden text-[10px] text-slate-300/80 md:inline">
                  {localClock.tzLabel}
                </span>
                <span className="hidden text-white/20 xl:inline">·</span>
                <span className="hidden items-center gap-1 text-[10px] text-sky-200/90 xl:inline-flex">
                  {solarState.isDaylight ? (
                    <Sun className="h-3.5 w-3.5 text-amber-300" />
                  ) : (
                    <LiveMoonPhaseIcon phaseDeg={topoMoon.phaseDeg ?? 120} className="h-3.5 w-3.5 text-sky-200" />
                  )}
                  {skyPhaseLabel}
                </span>
              </button>

              {/* Seamlessly Integrated Live Gyro Status & Calibration Segment */}
              {(gyroEnabled || gyroStatus === "denied") && (
                <>
                  <span className="h-3.5 w-px bg-sky-200/20" />
                  <div className="flex h-8 items-center gap-1.5 pr-1 pl-2.5 font-mono text-[10px] text-emerald-100">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        gyroStatus === "denied" || gyroStatus === "no_signal"
                          ? "bg-amber-400"
                          : "animate-pulse bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                      }`}
                    />
                    <span className="whitespace-nowrap drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                      {gyroStatus === "denied"
                        ? "Gyro Denied"
                        : gyroStatus === "no_signal"
                          ? "No IMU…"
                          : gyroHeadingSource === "native"
                            ? "True N"
                            : gyroHeadingSource === "absolute"
                              ? "Abs"
                              : gyroHeadingSource === "webkit-compass"
                                ? "Compass"
                                : "Gyro"}
                    </span>
                    {gyroEnabled && (
                      <button
                        type="button"
                        onClick={() => void handleOpenGyroCalibration()}
                        title="Open Gyro & Compass Calibration"
                        className="inline-flex cursor-pointer items-center gap-1 border border-sky-300/35 bg-sky-400/14 px-2 py-0.5 text-[9.5px] text-sky-100 hover:bg-sky-400/26 active:scale-95"
                      >
                        <TargetReticleIcon className="h-3 w-3 text-sky-300" />
                        <span>
                          {Math.abs(gyroCalibration.azimuthOffsetDeg) >= 0.5 ||
                          Math.abs(gyroCalibration.altitudeOffsetDeg) >= 0.5
                            ? `${gyroCalibration.azimuthOffsetDeg >= 0 ? "+" : ""}${gyroCalibration.azimuthOffsetDeg.toFixed(0)}°`
                            : "Cal"}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setGyroEnabled(false);
                        setGyroStatus("idle");
                      }}
                      aria-label="Exit live gyroscope mode"
                      className="flex h-6 w-6 cursor-pointer items-center justify-center text-slate-200/85 hover:bg-white/15 hover:text-white active:scale-90"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          </SkyHudFrame>
          </div>

          {/* Right: Chamfered Aerospace Gyro (Non-Compact), Orientation Toggle & Search Module */}
          <div className="flex shrink-0 items-center gap-2">
            {gyroSupported && !isCompactMobileDeck && (
              <SkyHudFrame
                chamferPx={9}
                tone={gyroEnabled ? "emerald" : "default"}
                className="h-10 shrink-0 lg:h-9"
              >
                <button
                  type="button"
                  onClick={handleToggleGyro}
                  aria-pressed={gyroEnabled}
                  className={`inline-flex h-full cursor-pointer items-center gap-2 px-3.5 text-xs font-medium transition-colors active:scale-95 ${
                    gyroEnabled
                      ? "bg-emerald-400/14 text-emerald-100"
                      : "text-white/90 hover:bg-sky-400/10"
                  }`}
                  title="Live Sky Gyroscope Tracking (Aim Device at Sky)"
                >
                  <GyroAstrolabeIcon className={`h-4 w-4 ${gyroEnabled ? "text-emerald-300" : "text-sky-300"}`} />
                  <span className="drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
                    {gyroEnabled ? "Gyro ON" : "Live Gyro"}
                  </span>
                </button>
              </SkyHudFrame>
            )}

            {canToggleOrientation && (
              <SkyHudFrame chamferPx={9} tone="default" className="h-10 shrink-0 lg:h-9">
                <button
                  type="button"
                  onClick={handleToggleOrientation}
                  disabled={isRotating}
                  aria-label={isPortraitViewport ? "Switch to landscape" : "Switch to portrait"}
                  title={isPortraitViewport ? "Switch to Landscape" : "Switch to Portrait"}
                  className="inline-flex h-full w-10 cursor-pointer items-center justify-center text-white/95 transition-colors hover:bg-sky-400/12 active:scale-95 disabled:opacity-60"
                >
                  <ScreenRotateIcon
                    className={`h-4.5 w-4.5 text-sky-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] transition-transform duration-500 ${
                      isPortraitViewport ? "rotate-90" : ""
                    } ${isRotating ? "animate-pulse" : ""}`}
                  />
                </button>
              </SkyHudFrame>
            )}

            <SkyHudFrame chamferPx={9} tone="cyan" className="h-10 shrink-0 lg:h-9">
              <button
                type="button"
                onClick={() => setIsSearchOpen(true)}
                className="inline-flex h-full cursor-pointer items-center gap-2 px-3.5 text-xs font-medium text-white/95 transition-colors hover:bg-sky-400/12 active:scale-95"
                title="Search Constellations, Stars, Planets, Deep Sky (⌘K)"
              >
                <CelestialSearchIcon className="h-4 w-4 text-sky-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
                <span className="hidden drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] sm:inline">Search</span>
                <kbd className="hidden border border-sky-300/25 bg-sky-400/[0.08] px-1.5 py-0.5 font-mono text-[9.5px] text-sky-200 lg:inline">
                  ⌘K
                </kbd>
              </button>
            </SkyHudFrame>
          </div>
        </div>
      </header>
      )}

      {/* ── Right-Edge Dual-Axis Aerospace Attitude HUD (Elevation Ladder + Azimuth Tape) ──
          Positioned along the right margin symmetrically opposite the left N/E/S/W/Z rail
          so the central sky dome stays 100% unobstructed. */}
      <aside
        aria-hidden="true"
        className={`pointer-events-none ${isCompactMobileDeck ? "absolute" : "fixed"} top-1/2 right-2.5 z-20 flex -translate-y-1/2 flex-col items-end gap-2 pr-safe transition-opacity duration-300 select-none sm:right-4 ${
          viewMode || liveSelectedTarget ? "opacity-0" : "opacity-100"
        }`}
      >
        {/* 1. Borderless Optical Vertical Elevation Pitch Ladder (+90° Zenith -> 0° Horizon -> -30°) */}
        <div className="flex flex-col items-end bg-transparent px-1 py-1">
          <span
            className={`mb-1.5 font-mono text-[8px] tracking-[0.22em] uppercase drop-shadow-[0_1px_4px_rgba(0,0,0,1)] ${
              isPrestigeMobile ? "text-[#e8c682]/90" : "text-sky-300/90"
            }`}
          >
            EL
          </span>

          <div
            style={{ height: `${ELEVATION_LADDER_HEIGHT_PX}px` }}
            className="relative w-10"
          >
            {/* Etched Vertical Spine */}
            <div className="absolute inset-y-0 right-1 w-px bg-white/28 shadow-[0_0_4px_rgba(0,0,0,0.9)]" />

            {/* Calibrated Elevation Ticks (+90° down to -30°) */}
            {ELEVATION_LADDER_TICKS.map((deg) => {
              const pct = computeElevationMarkerPct(deg);
              const isHorizon = deg === 0;
              const isMajor = deg === 90 || deg === 60 || deg === 30 || deg === 0 || deg === -30;
              return (
                <div
                  key={deg}
                  style={{ top: `${pct}%` }}
                  className="absolute right-1 flex -translate-y-1/2 items-center gap-1"
                >
                  {isMajor && (
                    <span
                      className={`font-mono text-[7.5px] leading-none tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,1)] ${
                        isHorizon
                          ? isPrestigeMobile
                            ? "font-semibold text-white"
                            : "font-semibold text-sky-300"
                          : deg === 90
                            ? "text-[#e8c682]"
                            : "text-white/75"
                      }`}
                    >
                      {deg === 90 ? "ZEN" : deg === 0 ? "0°" : deg}
                    </span>
                  )}
                  <span
                    className={
                      isHorizon
                        ? isPrestigeMobile
                          ? "h-[1.5px] w-3 bg-white/85 shadow-[0_0_5px_rgba(0,0,0,0.9)]"
                          : "h-[1.5px] w-3 bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)]"
                        : isMajor
                          ? "h-px w-2 bg-white/70"
                          : "h-px w-1.5 bg-white/35"
                    }
                  />
                </div>
              );
            })}

            {/* Live 60fps Elevation Pointer (Hardware-Accelerated translate3d) */}
            <div
              ref={elevationMarkerRef}
              style={{
                transform: `translate3d(0, ${((computeElevationMarkerPct(26) / 100) * ELEVATION_LADDER_HEIGHT_PX).toFixed(1)}px, 0)`,
              }}
              className="absolute top-0 right-0 flex -translate-y-1/2 items-center will-change-transform"
            >
              <div
                className={
                  isPrestigeMobile
                    ? "h-[1.5px] w-3.5 bg-[#e8c682] shadow-[0_0_8px_rgba(232,198,130,0.9)]"
                    : "h-[1.5px] w-3.5 bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.95)]"
                }
              />
              <div
                className={
                  isPrestigeMobile
                    ? "h-0 w-0 border-y-[3.5px] border-r-[4.5px] border-y-transparent border-r-[#e8c682]"
                    : "h-0 w-0 border-y-[3.5px] border-r-[4.5px] border-y-transparent border-r-sky-400"
                }
              />
            </div>
          </div>

          <span
            ref={compassAltTextRef}
            className={`mt-1.5 font-mono text-[10.5px] font-semibold tracking-wider tabular-nums drop-shadow-[0_1px_5px_rgba(0,0,0,1)] ${
              isPrestigeMobile ? "text-[#f6e4bc]" : "text-sky-200"
            }`}
          >
            +26°
          </span>
        </div>

        {/* 2. Borderless Optical Azimuth Compass Tape + Readout (100% Transparent Floating HUD) */}
        <div className="flex flex-col items-end bg-transparent px-1 py-0.5">
          <div className="flex w-full items-center justify-between gap-2 font-mono text-[10px] drop-shadow-[0_1px_5px_rgba(0,0,0,1)]">
            <span className="text-[8px] tracking-[0.20em] text-white/65 uppercase">AZ</span>
            <span
              ref={compassAzTextRef}
              className={`font-semibold tracking-wider tabular-nums ${
                isPrestigeMobile ? "text-white/95" : "text-sky-100"
              }`}
            >
              135° SE
            </span>
          </div>

          <div
            style={{ width: `${COMPASS_TAPE_VIEWPORT_PX}px` }}
            className="relative mt-1 h-4 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_18%,black_82%,transparent)]"
          >
            {/* Center Index Hairline */}
            <div
              className={`pointer-events-none absolute top-0 left-1/2 z-10 h-full w-px -translate-x-1/2 ${
                isPrestigeMobile ? "bg-[#e8c682]" : "bg-sky-400"
              }`}
            />

            {/* Seamless 720° Sliding Azimuth Strip */}
            <div
              ref={compassStripRef}
              style={{
                width: `${COMPASS_TAPE_TOTAL_PX}px`,
                transform: `translate3d(${computeCompassTapeTranslateX(135, COMPASS_TAPE_VIEWPORT_PX, COMPASS_TAPE_PX_PER_DEG).toFixed(1)}px, 0, 0)`,
              }}
              className="relative h-full will-change-transform"
            >
              {COMPASS_TAPE_TICKS.map((tick) => {
                const leftPx = (tick.stripDeg - COMPASS_TAPE_START_DEG) * COMPASS_TAPE_PX_PER_DEG;
                return (
                  <div
                    key={tick.stripDeg}
                    style={{ left: `${leftPx}px` }}
                    className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
                  >
                    <div
                      className={
                        tick.kind === "cardinal"
                          ? tick.isNorth
                            ? "h-2 w-[1.5px] bg-rose-400"
                            : "h-2 w-px bg-[#e8c682]/85"
                          : tick.kind === "intercardinal"
                            ? "h-1.5 w-px bg-white/55"
                            : tick.kind === "major"
                              ? "h-1 w-px bg-white/30"
                              : "h-0.5 w-px bg-white/15"
                      }
                    />
                    {tick.label && (
                      <span
                        className={`mt-0.5 font-mono text-[7px] leading-none ${
                          tick.isNorth
                            ? "font-bold text-rose-400"
                            : tick.kind === "cardinal"
                              ? "font-semibold text-[#f3dfb8]"
                              : "text-slate-300/80"
                        }`}
                      >
                        {tick.label}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </aside>

      {/* ── Daytime Helper Pill (Desktop only — mobile already has 21:00 in Time & Atmos in Layers) ── */}
      {!viewMode && !isCompactMobileDeck && solarState.isDaylight && showAtmosphere && !liveSelectedTarget && (
        <div className="pointer-events-auto fixed top-18 left-1/2 z-20 -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-full border border-white/[0.11] bg-[#040916]/78 py-1.5 pr-2 pl-3.5 text-[11px] text-slate-200 shadow-lg backdrop-blur-xl">
            <Sun className="h-3.5 w-3.5 text-amber-300" />
            <span className="hidden whitespace-nowrap sm:inline">
              Daylight at {location.name}
            </span>
            <button
              type="button"
              onClick={handleJumpTonight}
              className="cursor-pointer rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-slate-950 transition-colors hover:bg-slate-200"
            >
              Tonight 21:00
            </button>
            <button
              type="button"
              onClick={() => setShowAtmosphere(false)}
              className="cursor-pointer rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[10px] text-slate-200 transition-colors hover:bg-white/15"
            >
              Hide Atmosphere
            </button>
          </div>
        </div>
      )}

      {/* ── Left Cardinal & Optical Zoom Controls (Borderless Mobile Optical Ticks vs Desktop Rail) ── */}
      {isPrestigeMobile ? (
        <>
          {/* Borderless Floating N · E · S · W · Z Luminous Swiss-Dial Markers (zero heavy left slab!) */}
          <div
            inert={viewMode || Boolean(liveSelectedTarget)}
            className={`${isCompactMobileDeck ? "absolute" : "fixed"} top-1/2 left-2 z-20 -translate-y-1/2 pl-safe transition-opacity duration-300 sm:left-3 ${
              viewMode || liveSelectedTarget
                ? "pointer-events-none opacity-0"
                : "pointer-events-auto opacity-100"
            }`}
          >
            <div className="flex flex-col items-center gap-1.5 py-1">
              {[
                { label: "N", az: 0, alt: 24, tone: "rose" as const },
                { label: "E", az: 90, alt: 24, tone: "silver" as const },
                { label: "S", az: 180, alt: 24, tone: "silver" as const },
                { label: "W", az: 270, alt: 24, tone: "silver" as const },
                { label: "Z", az: hudTelemetry.az, alt: 86, tone: "gold" as const },
              ].map((dir) => (
                <button
                  key={dir.label}
                  ref={(el) => {
                    cardinalBtnRefs.current[dir.label] = el;
                  }}
                  type="button"
                  onClick={() => {
                    void triggerLightHaptic();
                    flyCameraTo(dir.az, dir.alt);
                  }}
                  title={dir.label === "Z" ? "Look at Zenith (90°)" : `Face ${dir.label}`}
                  className={`relative flex h-7 w-8 cursor-pointer items-center justify-center rounded-full font-mono text-[11px] font-semibold [text-shadow:0_1px_6px_rgba(0,0,0,0.95)] transition-[transform,opacity,color,text-shadow] duration-200 ease-out active:scale-90 ${
                    dir.tone === "rose"
                      ? "text-rose-400/65"
                      : dir.tone === "gold"
                        ? "text-[#e8c682]/60"
                        : "text-slate-200/55"
                  }`}
                >
                  <span
                    ref={(el) => {
                      cardinalDotRefs.current[dir.label] = el;
                    }}
                    aria-hidden="true"
                    style={{ opacity: 0, transform: "scale(0.35)" }}
                    className={`pointer-events-none absolute left-0.5 h-1.5 w-1.5 rounded-full transition-[transform,opacity] duration-200 ease-out ${
                      dir.tone === "rose"
                        ? "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.95)]"
                        : "bg-[#e8c682] shadow-[0_0_8px_rgba(232,198,130,0.95)]"
                    }`}
                  />
                  {dir.label}
                </button>
              ))}
            </div>
          </div>

        </>
      ) : (
      <div
        className={`fixed top-1/2 left-2.5 z-20 -translate-y-1/2 pl-safe transition-opacity duration-300 sm:left-3.5 ${
          isPortraitDeck ? "block" : "hidden md:block"
        } ${
          viewMode ? "pointer-events-none opacity-0" : "pointer-events-auto opacity-100"
        }`}
      >
        <SkyHudFrame chamferPx={10} tone="default">
          <div className="flex flex-col items-center gap-1 px-1 py-2">
            {[
              { label: "N", az: 0, alt: 24, red: true },
              { label: "E", az: 90, alt: 24 },
              { label: "S", az: 180, alt: 24 },
              { label: "W", az: 270, alt: 24 },
              { label: "Z", az: hudTelemetry.az, alt: 86 },
            ].map((dir) => (
              <button
                key={dir.label}
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  flyCameraTo(dir.az, dir.alt);
                }}
                title={dir.label === "Z" ? "Look at Zenith (90°)" : `Face ${dir.label}`}
                className={`flex h-8 w-9 cursor-pointer items-center justify-center font-mono text-[11px] font-semibold drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] transition-colors hover:bg-white/12 active:scale-90 ${
                  dir.red ? "text-rose-400" : "text-white/85 hover:text-white"
                }`}
              >
                {dir.label}
              </button>
            ))}

            <div className="my-1 h-px w-6 bg-white/18" />

            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                camFovRef.current = Math.max(0.5, camFovRef.current * 0.68);
              }}
              aria-label="Zoom In"
              title="Zoom In"
              className="flex h-10 w-10 cursor-pointer items-center justify-center border border-sky-300/22 bg-sky-400/[0.06] text-sky-200 transition-colors hover:border-sky-300/55 hover:bg-sky-400/16 hover:text-white active:scale-90"
            >
              <ZoomIn className="h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                camFovRef.current = Math.min(86, camFovRef.current * 1.45);
              }}
              aria-label="Zoom Out"
              title="Zoom Out"
              className="flex h-10 w-10 cursor-pointer items-center justify-center border border-sky-300/22 bg-sky-400/[0.06] text-sky-200 transition-colors hover:border-sky-300/55 hover:bg-sky-400/16 hover:text-white active:scale-90"
            >
              <ZoomOut className="h-4.5 w-4.5" />
            </button>
          </div>
        </SkyHudFrame>
      </div>
      )}

      {/* ── Bottom-Left Live Coordinate Telemetry Strip ───────────────────── */}
      <div
        className={`pointer-events-none fixed bottom-20 left-4 z-20 hidden items-center gap-3 rounded-full border border-white/[0.08] bg-[#040916]/62 px-3.5 py-1.5 font-mono text-[10px] text-slate-400 backdrop-blur-xl transition-opacity duration-300 sm:left-6 ${isCompactMobileDeck ? "" : "lg:flex"} ${
          viewMode ? "opacity-0" : "opacity-100"
        }`}
      >
        <span>
          AZ{" "}
          <strong className="text-slate-200">
            {hudTelemetry.az}° {compassLabel(hudTelemetry.az)}
          </strong>
        </span>
        <span className="text-white/15">·</span>
        <span>
          ALT{" "}
          <strong className="text-slate-200">
            {hudTelemetry.alt >= 0 ? "+" : ""}
            {hudTelemetry.alt.toFixed(1)}°
          </strong>
        </span>
        <span className="text-white/15">·</span>
        <span>
          FOV <strong className="text-slate-200">{hudTelemetry.fov}°</strong>
        </span>
        <span className="text-white/15">·</span>
        <span>
          LST{" "}
          <strong className="text-sky-300">
            {formatLST(observationDate, location.longitude)}
          </strong>
        </span>
        <span className="text-white/15">·</span>
        <span>
          ELEV <strong className="text-slate-200">{Math.round(elev)}m</strong>
        </span>
      </div>

      {/* ── Subtle Auto-Dismissing Notice When Trying to Drag While Gyro Is Active ── */}
      {gyroDragNotice && gyroEnabled && !viewMode && (
        <div className="pointer-events-none fixed bottom-18 left-1/2 z-35 -translate-x-1/2 px-4">
          <div className="pointer-events-auto">
            {isPrestigeMobile ? (
              <div className="flex items-center gap-2.5 rounded-full border border-white/[0.14] bg-[#030710]/84 py-1.5 pr-1.5 pl-3.5 text-[11px] text-slate-100 shadow-[0_12px_30px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-xl">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                <span className="whitespace-nowrap">Gyro active — turn off to pan manually</span>
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightHaptic();
                    setGyroEnabled(false);
                    setGyroStatus("idle");
                    setGyroDragNotice(false);
                  }}
                  className="cursor-pointer rounded-full border border-[#e8c682]/45 bg-[#e8c682]/18 px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#f6e4bc] transition-colors hover:bg-[#e8c682]/28 active:scale-95"
                >
                  Turn Off
                </button>
              </div>
            ) : (
              <SkyHudFrame chamferPx={8} tone="cyan" density="frosted">
                <div className="flex items-center gap-2.5 py-1.5 pr-2 pl-3.5 text-[11px] text-slate-100">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                  <span className="whitespace-nowrap">
                    Gyro active — turn off to pan manually
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      setGyroEnabled(false);
                      setGyroStatus("idle");
                      setGyroDragNotice(false);
                    }}
                    className="cursor-pointer border border-sky-300/40 bg-sky-400/18 px-2.5 py-0.5 font-mono text-[10px] font-medium text-sky-100 transition-colors hover:bg-sky-400/30 active:scale-95"
                  >
                    Turn Off
                  </button>
                </div>
              </SkyHudFrame>
            )}
          </div>
        </div>
      )}

      {/* ── Non-Blocking Device Hardware Advisory (Constrained "Lite" GPUs Only) ── */}
      {deviceWarning && !viewMode && (
        <div className="pointer-events-auto fixed bottom-20 left-1/2 z-30 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2">
          <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-amber-400/30 bg-[#040916]/90 px-3.5 py-2 text-[11px] text-amber-100 shadow-xl backdrop-blur-xl">
            <div className="flex items-center gap-2">
              {isCompactMobileDeck ? <SkyRasterIcon name="warning" /> : <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
              <span>{deviceWarning}</span>
            </div>
            <button
              type="button"
              onClick={() => setDeviceWarning(null)}
              aria-label="Dismiss hardware advisory"
              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/[0.08] text-slate-300 hover:bg-white/15 hover:text-white"
            >
              {isCompactMobileDeck ? <SkyRasterIcon name="close" /> : <X className="h-3 w-3" />}
            </button>
          </div>
        </div>
      )}

      {/* Mobile control panels and toolbar */}
      {isCompactMobileDeck ? (
        !viewMode && (
        <>
          {mobilePopover === "menu" && (
            <section
              id="sky-controls-menu"
              aria-labelledby="sky-controls-title"
              className={`${mobileStyles.panel} ${isPortraitDeck ? mobileStyles.menuPortrait : ""}`}
            >
              <div className={mobileStyles.panelHeading}>
                <h2 ref={mobilePanelHeadingRef} tabIndex={-1} id="sky-controls-title" className="flex-1 text-sm font-semibold">Controls</h2>
                <button type="button" onClick={closeMobileControls} aria-label="Close menu" className={mobileStyles.control}>
                  <SkyRasterIcon name="close" />
                </button>
              </div>
              {gyroSupported && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleToggleGyro()}
                    aria-pressed={gyroEnabled}
                    className={mobileStyles.row}
                  >
                    <SkyRasterIcon name="gyro" />
                    <span className="flex-1">Gyroscope</span>
                    <span className="text-xs text-white/80">
                      {gyroStatus === "denied" ? "Permission denied"
                        : gyroStatus === "no_signal" ? "No signal"
                        : gyroEnabled ? `Active · ${gyroHeadingSource === "native" ? "True N"
                          : gyroHeadingSource === "absolute" ? "Abs"
                          : gyroHeadingSource === "webkit-compass" ? "Compass" : "Gyro"}`
                        : "Off"}
                    </span>
                  </button>
                  {gyroEnabled && (
                    <button type="button" onClick={openMobileGyroCalibration} className={mobileStyles.row}>
                      <SkyRasterIcon name="gyro" />
                      <span className="flex-1">Gyroscope calibration</span>
                      {Math.abs(gyroCalibration.azimuthOffsetDeg) >= 0.5 && (
                        <span className="text-xs text-[#ecd4a4] tabular-nums">{formatElevationShort(gyroCalibration.azimuthOffsetDeg)}</span>
                      )}
                      <SkyRasterIcon name="next" />
                    </button>
                  )}
                </>
              )}
              <button type="button" onClick={() => openMobileControls("layers")} className={mobileStyles.row}>
                <SkyRasterIcon name="layers" />
                <span className="flex-1">Layers</span>
                <SkyRasterIcon name="next" />
              </button>
              <button type="button" onClick={() => openMobileControls("time")} className={mobileStyles.row}>
                <SkyRasterIcon name="time" />
                <span className="flex-1">Time</span>
                {!isLive && <span className="text-xs text-[#ecd4a4]">{warpSpeed ? "Warp" : "Sim"}</span>}
                <SkyRasterIcon name="next" />
              </button>
              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setMobilePopover(null);
                  setIsObservingModalOpen(true);
                }}
                className={mobileStyles.row}
              >
                <SkyRasterMoonPhase phaseDeg={topoMoon.phaseDeg ?? 120} />
                <span className="flex-1">Observing conditions</span>
                <span className="text-xs text-[#ecd4a4] tabular-nums" title="Moon illumination">
                  {Math.round((topoMoon.illuminationFraction ?? 0.5) * 100)}%
                </span>
                <SkyRasterIcon name="next" />
              </button>
            </section>
          )}

          {mobilePopover === "layers" && (
            <section id="sky-controls-layers" aria-labelledby="sky-controls-title-layers" className={`${mobileStyles.panel} ${mobileStyles.widePanel}`}>
              <div className={mobileStyles.panelHeading}>
                <button type="button" onClick={() => openMobileControls("menu")} aria-label="Back to menu" className={mobileStyles.control}>
                  <SkyRasterIcon name="back" />
                </button>
                <h2 id="sky-controls-title-layers" ref={mobilePanelHeadingRef} tabIndex={-1} className="min-w-0 flex-1 text-sm font-semibold">Layers</h2>
                {gyroSupported && (
                  <button type="button" onClick={openMobileGyroCalibration} className={`${mobileStyles.control} text-xs`}>
                    <SkyRasterIcon name="gyro" />
                    <span>Calibrate</span>
                  </button>
                )}
                <button type="button" onClick={closeMobileControls} aria-label="Close menu" className={mobileStyles.control}>
                  <SkyRasterIcon name="close" />
                </button>
              </div>
              <div className="p-2.5">
                <div className={mobileStyles.layerGrid}>
                  {[
                    { label: "Lines", active: showConstellations, toggle: () => setShowConstellations((p) => !p), icon: <SkyRasterIcon name="lines" />, accent: "gold" as const },
                    { label: "Names", active: showNames, toggle: () => setShowNames((p) => !p), icon: <SkyRasterIcon name="names" />, accent: "gold" as const },
                    { label: "Artwork", active: showArt, toggle: () => setShowArt((p) => !p), icon: <SkyRasterIcon name="art" />, accent: "gold" as const },
                    { label: "Milky Way", active: showMilkyWay, toggle: () => setShowMilkyWay((p) => !p), icon: <SkyRasterIcon name="galaxy" />, accent: "gold" as const },
                    { label: "Atmos", active: showAtmosphere, toggle: () => setShowAtmosphere((p) => !p), icon: <SkyRasterIcon name="atmosphere" />, accent: "gold" as const },
                    { label: "Ground", active: showGround, toggle: () => setShowGround((p) => !p), icon: <SkyRasterIcon name="ground" />, accent: "gold" as const },
                    { label: "Azimuth", active: showAzimuthGrid, toggle: () => setShowAzimuthGrid((p) => !p), icon: <SkyRasterIcon name="azimuth" />, accent: "gold" as const },
                    { label: "Equator", active: showEquatorialGrid, toggle: () => setShowEquatorialGrid((p) => !p), icon: <SkyRasterIcon name="equator" />, accent: "gold" as const },
                    { label: "Planets", active: showBodies, toggle: () => setShowBodies((p) => !p), icon: <SkyRasterIcon name="planets" />, accent: "gold" as const },
                    {
                      label: `Comets${!isMobileGated && topoComets.length > 0 ? ` (${topoComets.length})` : ""}`,
                      active: effectiveShowComets,
                      toggle: () => {
                        if (isMobileGated) {
                          requirePro("comets_fireballs");
                          return;
                        }
                        setShowComets((p) => !p);
                      },
                      icon: <SkyRasterIcon name="comet" />,
                      accent: "gold" as const,
                    },
                    {
                      label: `Meteors${!isMobileGated && topoMeteors.length > 0 ? ` (${topoMeteors.length})` : ""}`,
                      active: effectiveShowMeteors,
                      toggle: () => {
                        if (isMobileGated) {
                          requirePro("comets_fireballs");
                          return;
                        }
                        setShowMeteors((p) => !p);
                      },
                      icon: <SkyRasterIcon name="meteor" />,
                      accent: "gold" as const,
                    },
                    { label: "Deep Sky", active: showNebulae, toggle: () => setShowNebulae((p) => !p), icon: <SkyRasterIcon name="deep-sky" />, accent: "gold" as const },
                    { label: `Sats (${topoSats.satellites.length})`, active: showSatellites, toggle: () => setShowSatellites((p) => !p), icon: <SkyRasterIcon name="satellite" />, accent: "emerald" as const },
                    {
                      label: isMobileGated ? "Night Red · PRO" : "Night Red",
                      active: effectiveNightVision,
                      toggle: () => {
                        if (isMobileGated) {
                          requirePro("night_vision_red");
                          return;
                        }
                        setNightVision((p) => !p);
                      },
                      icon: <SkyRasterIcon name="night" />,
                      accent: "rose" as const,
                    },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        void triggerLightHaptic();
                        item.toggle();
                      }}
                      aria-pressed={item.active}
                      className={`relative flex cursor-pointer flex-col items-center justify-center min-h-11 gap-1 border px-1.5 py-2 text-[10.5px] font-medium transition-all active:scale-95 ${
                        item.active
                          ? item.accent === "emerald"
                            ? "border-emerald-400/42 bg-emerald-400/15 text-emerald-100 shadow-[inset_0_1px_0_rgba(52,211,153,0.22)]"
                            : item.accent === "rose"
                              ? "border-rose-400/45 bg-rose-500/18 text-rose-100 shadow-[inset_0_1px_0_rgba(251,113,133,0.22)]"
                              : "border-[#e8c682]/42 bg-[#e8c682]/15 text-[#f6e4bc] shadow-[inset_0_1px_0_rgba(232,198,130,0.25)]"
                          : "border-white/[0.08] bg-white/[0.03] text-slate-300/85 hover:bg-white/[0.07]"
                      }`}
                    >
                      {item.icon}
                      <span className="leading-tight text-center">{item.label}</span>
                    </button>
                  ))}
                </div>

                {/* Telescope Eyepiece / Optical FOV Simulator Strip */}
                <div className="mt-2.5 border-t border-white/[0.08] pt-2.5">
                  <div className="mb-1.5 flex items-center justify-between font-mono text-[9.5px] text-slate-400">
                    <span className="tracking-[0.16em] uppercase">
                      Eyepiece FOV Reticle{isMobileGated ? " · PRO" : ""}
                    </span>
                    <span className="text-[#f3dfb8]/85">
                      {EYEPIECE_OPTICAL_PRESETS.find((p) => p.id === effectiveEyepieceId)?.specLabel ?? ""}
                    </span>
                  </div>
                  <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 font-mono text-[10px]">
                    {EYEPIECE_OPTICAL_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          void triggerLightHaptic();
                          if (isMobileGated && preset.id !== "none") {
                            requirePro("eyepiece_fov");
                            return;
                          }
                          setEyepieceId(preset.id);
                          if (preset.id !== "none") {
                            camFovRef.current = preset.recommendedCameraFovDeg;
                          }
                        }}
                        aria-pressed={effectiveEyepieceId === preset.id}
                        className={`min-h-11 shrink-0 cursor-pointer border px-3 py-1 font-medium transition-colors active:scale-95 ${
                          effectiveEyepieceId === preset.id
                            ? "border-[#e8c682]/55 bg-[#e8c682]/18 text-[#f6e4bc]"
                            : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.09]"
                        }`}
                      >
                        {preset.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {mobilePopover === "time" && (
            <section id="sky-controls-time" aria-labelledby="sky-controls-title-time" className={`${mobileStyles.panel} ${mobileStyles.timePanel}`}>
              <div className={mobileStyles.panelHeading}>
                <button type="button" onClick={() => openMobileControls("menu")} aria-label="Back to menu" className={mobileStyles.control}>
                  <SkyRasterIcon name="back" />
                </button>
                <h2 id="sky-controls-title-time" ref={mobilePanelHeadingRef} tabIndex={-1} className="min-w-0 flex-1 text-sm font-semibold">Time</h2>
                <button type="button" onClick={closeMobileControls} aria-label="Close menu" className={mobileStyles.control}>
                  <SkyRasterIcon name="close" />
                </button>
              </div>
              <div className="p-2.5">
                <div className="mb-3 flex items-center justify-between border-b border-white/[0.08] px-0.5 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isLive ? "bg-emerald-400" : "bg-[#e8c682]"
                      }`}
                    />
                    <span className="font-mono text-xs text-white tabular-nums">
                      {localClock.time} · <span className="text-slate-400">{localClock.dateStr}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobilePopover(null);
                      setIsTimeModalOpen(true);
                    }}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 border border-[#e8c682]/42 bg-[#e8c682]/16 px-3 font-mono text-[10.5px] font-medium text-[#f6e4bc] transition-colors hover:bg-[#e8c682]/26 active:scale-95"
                  >
                    <SkyRasterIcon name="calendar" />
                    <span>Pick date</span>
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-1 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => stepOffsetMinutes(-60)}
                    className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-white/[0.1] bg-white/[0.04] py-2.5 text-slate-200 transition-colors hover:bg-white/[0.09] active:scale-95"
                  >
                    <SkyRasterIcon name="rewind" />
                    <span>-1h</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setWarpSpeed((p) => (p === 0 ? 1 : p === 1 ? 6 : p === 6 ? 36 : 0))
                    }
                    className={`flex cursor-pointer flex-col items-center justify-center min-h-11 gap-1 border py-2 font-semibold transition-all active:scale-95 ${
                      warpSpeed !== 0
                        ? "border-[#e8c682] bg-[#e8c682] text-[#050811]"
                        : "border-white/[0.14] bg-white/[0.07] text-white hover:bg-white/[0.12]"
                    }`}
                  >
                    {warpSpeed !== 0 ? <SkyRasterIcon name="pause" /> : <SkyRasterIcon name="play" />}
                    <span>
                      {warpSpeed === 0 ? "Play" : warpSpeed === 1 ? "10m/s" : warpSpeed === 6 ? "1h/s" : "6h/s"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => stepOffsetMinutes(60)}
                    className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-white/[0.1] bg-white/[0.04] py-2.5 text-slate-200 transition-colors hover:bg-white/[0.09] active:scale-95"
                  >
                    <SkyRasterIcon name="forward" />
                    <span>+1h</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleJumpTonight}
                    className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-[#e8c682]/28 bg-[#e8c682]/[0.08] py-2.5 text-[#f6e4bc] transition-colors hover:bg-[#e8c682]/16 active:scale-95"
                  >
                    <SkyRasterIcon name="moon" />
                    <span>21:00</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimeOffsetMinutes(0);
                      setWarpSpeed(0);
                    }}
                    className={`flex cursor-pointer flex-col items-center justify-center min-h-11 gap-1 border py-2 transition-colors active:scale-95 ${
                      isLive
                        ? "border-emerald-400/42 bg-emerald-400/15 text-emerald-200"
                        : "border-white/[0.1] bg-white/[0.04] text-slate-200 hover:bg-white/[0.09]"
                    }`}
                  >
                    <SkyRasterIcon name="live" />
                    <span>Live</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          <nav aria-label="Sky map controls" className={`${mobileStyles.dock} ${isPortraitDeck ? mobileStyles.dockPortrait : ""}`}>
            <button
              ref={mobileMenuButtonRef}
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                setMobilePopover((panel) => panel ? null : "menu");
              }}
              aria-expanded={mobilePopover !== null}
              aria-controls={mobilePopover ? `sky-controls-${mobilePopover}` : undefined}
              className={`${mobileStyles.control} ${mobileStyles.menuTrigger}`}
            >
              <SkyRasterIcon name="menu" />
              <span>Menu</span>
              {gyroEnabled && <span className={mobileStyles.status} data-live={gyroStatus !== "no_signal"} title="Gyroscope active" />}
            </button>
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                setMobilePopover(null);
                setIsSearchOpen(true);
              }}
              title="Search Constellations, Stars, Planets, Deep Sky"
              className={`${mobileStyles.control} ${mobileStyles.searchTrigger}`}
            >
              <SkyRasterIcon name="search" />
              <span>Search</span>
            </button>
            {(!isPortraitDeck || !mobilePopover) && (
              <div className={`${mobileStyles.coordinates} ${isPortraitDeck ? mobileStyles.coordinatesPortrait : ""}`}>
                <span title="Azimuth"><SkyRasterIcon name="bearing" />{formatCompassHeading(hudTelemetry.az, hudTelemetry.alt).azText}</span>
                <span title="Elevation"><SkyRasterIcon name="altitude" />{formatElevationShort(hudTelemetry.alt)}</span>
              </div>
            )}
            {isPortraitDeck ? (
              <div className={mobileStyles.zoomPortrait}>
                {renderMobileZoom("in")}
                {renderMobileZoom("out")}
              </div>
            ) : (
              <>
                {renderMobileZoom("out")}
                {renderMobileZoom("in")}
              </>
            )}
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                setMobilePopover(null);
                setSelectedTarget(null);
                setViewMode(true);
                if (!hasUsedImmersiveMode) {
                  setHasUsedImmersiveMode(true);
                  setShowRestoreHint(true);
                }
              }}
              aria-label="Hide controls"
              title="Hide controls"
              className={`${mobileStyles.control} ${mobileStyles.dockEnd}`}
            >
              <SkyRasterIcon name="hide" />
            </button>
          </nav>
        </>
        )
      ) : (
        <div
          className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-safe pb-safe transition-opacity duration-300 ${
            viewMode ? "opacity-0" : "opacity-100"
          }`}
        >
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className={`no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto border border-white/[0.14] bg-black/24 px-2.5 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_12px_32px_rgba(0,0,0,0.32)] backdrop-blur-xl ${
              viewMode ? "pointer-events-none" : "pointer-events-auto"
            }`}
            style={{
              clipPath:
                "polygon(12px 0%, calc(100% - 12px) 0%, 100% 12px, 100% calc(100% - 12px), calc(100% - 12px) 100%, 12px 100%, 0% calc(100% - 12px), 0% 12px)",
            }}
          >
          {/* Sky Layers */}
          <DockToggle
            active={showConstellations}
            onClick={() => setShowConstellations((p) => !p)}
            icon={<ConstellationLinesIcon className="h-4 w-4" />}
            label="Lines"
            title="Constellation Lines (C)"
          />
          <DockToggle
            active={showNames}
            onClick={() => setShowNames((p) => !p)}
            icon={<StarLabelsIcon className="h-4 w-4" />}
            label="Names"
            title="Star & Constellation Labels"
          />
          <DockToggle
            active={showArt}
            onClick={() => setShowArt((p) => !p)}
            icon={<MythologyArtIcon className="h-4 w-4" />}
            label="Art"
            title="Constellation Mythological Artwork"
          />
          <DockToggle
            active={showMilkyWay}
            onClick={() => setShowMilkyWay((p) => !p)}
            icon={<MilkyWayGalaxyIcon className="h-4 w-4" />}
            label="Galaxy"
            title="8K ESO Milky Way Panorama"
          />
          <DockToggle
            active={showAtmosphere}
            onClick={() => setShowAtmosphere((p) => !p)}
            icon={<AtmosphereRayleighIcon className="h-4 w-4" />}
            label="Atmos"
            title="Atmospheric Daylight Scattering (A)"
          />
          <DockToggle
            active={showGround}
            onClick={() => setShowGround((p) => !p)}
            icon={<HorizonLandscapeIcon className="h-4 w-4" />}
            label="Ground"
            title="Horizon Landscape (G)"
          />
          <DockToggle
            active={showAzimuthGrid}
            onClick={() => setShowAzimuthGrid((p) => !p)}
            icon={<AzimuthGridIcon className="h-4 w-4" />}
            label="Azimuth"
            title="Azimuth / Altitude Grid & Local Meridian (Z)"
          />
          <DockToggle
            active={showEquatorialGrid}
            onClick={() => setShowEquatorialGrid((p) => !p)}
            icon={<EquatorialGridIcon className="h-4 w-4" />}
            label="Equator"
            title="Equatorial Grid (RA/Dec), Celestial Equator & Ecliptic (E)"
          />
          <DockToggle
            active={showBodies}
            onClick={() => setShowBodies((p) => !p)}
            icon={<SolarPlanetsIcon className="h-4 w-4" />}
            label="Planets"
            title="Sun, Moon & Planets"
          />
          <DockToggle
            active={effectiveShowComets}
            onClick={() => {
              if (isMobileGated) {
                requirePro("comets_fireballs");
                return;
              }
              setShowComets((p) => !p);
            }}
            icon={<CometOrbitIcon className="h-4.5 w-4.5" />}
            label={`Comets${!isMobileGated && topoComets.length > 0 ? ` (${topoComets.length})` : ""}`}
            title="Active NASA/JPL Comets & Anti-Solar Tails"
          />
          <DockToggle
            active={effectiveShowMeteors}
            onClick={() => {
              if (isMobileGated) {
                requirePro("comets_fireballs");
                return;
              }
              setShowMeteors((p) => !p);
            }}
            icon={<MeteorShowerIcon className="h-4.5 w-4.5" />}
            label={`Meteors${!isMobileGated && topoMeteors.length > 0 ? ` (${topoMeteors.length})` : ""}`}
            title="Predicted Meteor Shower Radiants (IAU MDC / IMO) & NASA CNEOS Fireballs"
          />
          <DockToggle
            active={showNebulae}
            onClick={() => setShowNebulae((p) => !p)}
            icon={<DeepSkyNebulaIcon className="h-4 w-4 text-fuchsia-300" />}
            label="DSO"
            title="Deep Sky Nebulae & Galaxies"
          />
          <DockToggle
            active={showSatellites}
            onClick={() => setShowSatellites((p) => !p)}
            icon={<OrbitalSatelliteIcon className="h-4 w-4" />}
            label={`Sats (${topoSats.satellites.length})`}
            title="Live SGP4 Satellites"
            accent="emerald"
          />
          <DockToggle
            active={effectiveNightVision}
            onClick={() => {
              if (isMobileGated) {
                requirePro("night_vision_red");
                return;
              }
              setNightVision((p) => !p);
            }}
            icon={<NightVisionApertureIcon className="h-4 w-4" />}
            label="Red"
            title="Astronomer Night Vision Mode"
            accent="rose"
          />
          <DockToggle
            active={isObservingModalOpen}
            onClick={() => setIsObservingModalOpen((p) => !p)}
            icon={<LiveMoonPhaseIcon phaseDeg={topoMoon.phaseDeg ?? 120} className="h-4 w-4" />}
            label={`Moon ${Math.round((topoMoon.illuminationFraction ?? 0.5) * 100)}%`}
            title="Lunar Phase, Moonless Dark Window & Observer Altitude (Offline)"
          />
          {gyroSupported && (
            <>
              <DockToggle
                active={gyroEnabled}
                onClick={handleToggleGyro}
                icon={<GyroAstrolabeIcon className="h-4 w-4" />}
                label="Gyro"
                title="Live Sky Gyroscope Tracking (Aim Device at Sky)"
                accent="emerald"
              />
              <DockToggle
                active={isGyroCalibrationOpen}
                onClick={() => void handleOpenGyroCalibration()}
                icon={<TargetReticleIcon className="h-4 w-4" />}
                label="Calibrate"
                title="Calibrate Gyroscope, Magnetometer & Celestial Boresight"
                accent="sky"
              />
            </>
          )}
          <DockToggle
            active={effectiveEyepieceId !== "none"}
            onClick={() => {
              if (isMobileGated) {
                requirePro("eyepiece_fov");
                return;
              }
              const idx = EYEPIECE_OPTICAL_PRESETS.findIndex((p) => p.id === eyepieceId);
              const next = EYEPIECE_OPTICAL_PRESETS[(idx + 1) % EYEPIECE_OPTICAL_PRESETS.length];
              setEyepieceId(next.id);
              camFovRef.current = next.recommendedCameraFovDeg;
            }}
            icon={<SkyLayersOpticsIcon className="h-4 w-4" />}
            label={
              effectiveEyepieceId === "none"
                ? "Eyepiece"
                : EYEPIECE_OPTICAL_PRESETS.find((p) => p.id === effectiveEyepieceId)?.shortLabel ?? "FOV"
            }
            title="Cycle Telescope Eyepiece / Optical FOV Reticle"
          />

          <div className="mx-1 h-6 w-px shrink-0 bg-white/12" />

          {/* Compact Chronometer Controls */}
          <button
            type="button"
            onClick={() => stepOffsetMinutes(-60)}
            title="Rewind 1 Hour"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Rewind className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() =>
              setWarpSpeed((p) => (p === 0 ? 1 : p === 1 ? 6 : p === 6 ? 36 : 0))
            }
            title="Cycle Time Warp (Space)"
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 font-mono text-[10.5px] font-medium transition-all ${
              warpSpeed !== 0
                ? "bg-sky-400 text-slate-950"
                : "bg-white/[0.07] text-slate-200 hover:bg-white/[0.14]"
            }`}
          >
            {warpSpeed !== 0 ? (
              <Pause className="h-3 w-3" />
            ) : (
              <Play className="h-3 w-3" />
            )}
            <span>
              {warpSpeed === 0
                ? "1x"
                : warpSpeed === 1
                  ? "10m/s"
                  : warpSpeed === 6
                    ? "1h/s"
                    : "6h/s"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => stepOffsetMinutes(60)}
            title="Advance 1 Hour"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <FastForward className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsTimeModalOpen(true)}
            title="Date & Time Picker"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Calendar className="h-3.5 w-3.5" />
          </button>

          {!isLive && (
            <button
              type="button"
              onClick={() => {
                setTimeOffsetMinutes(0);
                setWarpSpeed(0);
              }}
              title="Return to Live Real-Time"
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 font-mono text-[10px] font-medium text-emerald-200 transition-colors hover:bg-emerald-400/25"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Live</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSelectedTarget(null);
              setViewMode(true);
            }}
            title="View Mode — Hide All UI (Esc to restore)"
            aria-label="Enter Immersive View Mode"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>
          </div>
        </div>
      )}

      {/* ── Immersive Clean Sky View Mode Restore Button (Sole Control Visible) ── */}
      {viewMode && (isCompactMobileDeck ? (
        <>
          {showRestoreHint && (
            <p role="status" className={mobileStyles.restoreHint}>Tap the sky to show controls</p>
          )}
          <button
            ref={mobileRestoreButtonRef}
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              setShowRestoreHint(false);
              setViewMode(false);
            }}
            aria-label="Show controls"
            title="Show controls"
            className={`${mobileStyles.restore} ${mobileStyles.control}`}
          >
            <SkyRasterIcon name="show" />
          </button>
        </>
      ) : (
        <div className="pointer-events-none fixed right-4 bottom-4 z-40 pr-safe pb-safe sm:right-6 sm:bottom-6">
          <div className="pointer-events-auto">
              <SkyHudFrame chamferPx={8} tone="cyan">
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightHaptic();
                    setViewMode(false);
                  }}
                  aria-label="Show Sky Map Controls"
                  title="Show Controls"
                  className="flex h-11 w-11 cursor-pointer items-center justify-center text-sky-200 transition-colors hover:bg-sky-400/14 hover:text-white active:scale-90"
                >
                  <Eye className="h-5 w-5" />
                </button>
              </SkyHudFrame>
          </div>
        </div>
      ))}

      {/* ── 3. Telemetry Inspector Drawer (Right) ─────────────────────────── */}
      {!viewMode && (
      <SkyTelemetryPanel
        prestigeMobile={isPrestigeMobile}
        target={syncedSelectedTarget}
        location={location}
        observationDate={observationDate}
        nasaImage={
          nasaImage && syncedSelectedTarget && nasaImage.targetId === syncedSelectedTarget.id
            ? nasaImage
            : null
        }
        satPassArc={selectedSatArc}
        planetMoons={visiblePlanetMoons}
        saturnRings={saturnRings}
        horizonsMoonsLoading={Boolean(
          syncedSelectedTarget?.type === "planet" &&
            horizonsMoonsLoadingKey?.startsWith(`${syncedSelectedTarget.id}:`),
        )}
        onFocusMoon={(az, alt) => {
          if (alt < 0) setShowGround(false);
          camFovRef.current = 1.2;
          flyCameraTo(az, alt, 650);
        }}
        onSelectPlanetMoon={(pm) => {
          if (pm.altDeg < 0) setShowGround(false);
          camFovRef.current = 1.2;
          setSelectedTarget({
            id: pm.id,
            name: pm.name,
            type: "planetary_moon",
            azimuthDeg: pm.azDeg,
            altitudeDeg: pm.altDeg,
            raDeg: pm.raDeg,
            decDeg: pm.decDeg,
            mag: pm.mag,
            colorHex: pm.colorHex,
            planetaryMoonInfo: pm,
          });
          flyCameraTo(pm.azDeg, pm.altDeg, 650);
        }}
        onSelectParentPlanet={(parentId) => {
          const parent = topoPlanets.find((p) => p.id === parentId);
          if (!parent) return;
          if (parent.altitudeDeg < 0) setShowGround(false);
          setSelectedTarget({
            id: parent.id,
            name: parent.name,
            type: "planet",
            azimuthDeg: parent.azimuthDeg,
            altitudeDeg: parent.altitudeDeg,
            raDeg: parent.raDeg,
            decDeg: parent.decDeg,
            mag: parent.mag,
            colorHex: parent.colorHex,
          });
          flyCameraTo(parent.azimuthDeg, parent.altitudeDeg, 650);
        }}
        onClose={() => setSelectedTarget(null)}
        onCenterCamera={(az, alt) => {
          if (alt < 0) setShowGround(false);
          flyCameraTo(az, alt);
        }}
        onJumpToRise={handleJumpToRise}
        onJumpToDate={(targetDate) => {
          if (isMobileGated && !isDateWithinFreeWindow(targetDate)) {
            requirePro("time_machine");
            return;
          }
          setTimeOffsetMinutes(Math.round((targetDate.getTime() - Date.now()) / 60000));
          setWarpSpeed(0);
          if (cometCatalogYearRef.current !== targetDate.getUTCFullYear()) {
            void syncCometCatalogForDate(targetDate);
          }
        }}
      />
      )}

      {/* ── 4. Observer Location & Day/Night Map Modal ────────────────────── */}
      <SkyLocationModal
        isOpen={isLocationModalOpen}
        onClose={() => setIsLocationModalOpen(false)}
        location={location}
        observationDate={observationDate}
        onSelectLocation={onSelectLocation}
      />

      {/* ── 5. Universal Celestial Search Modal (⌘K) ──────────────────────── */}
      <SkySearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        query={searchQuery}
        onQueryChange={setSearchQuery}
        category={searchCategory}
        onCategoryChange={setSearchCategory}
        results={searchResults}
        onSelect={handleSelectSearchItem}
      />

      {/* ── 5B. Offline Lunar Phase, Dark Window & Observer Altitude Modal ─── */}
      <SkyObservingModal
        isOpen={isObservingModalOpen}
        onClose={() => setIsObservingModalOpen(false)}
        location={location}
        observationDate={observationDate}
        onJumpToDate={(targetDate) => {
          if (isMobileGated && !isDateWithinFreeWindow(targetDate)) {
            requirePro("time_machine");
            return;
          }
          setTimeOffsetMinutes(Math.round((targetDate.getTime() - Date.now()) / 60000));
          setWarpSpeed(0);
        }}
        onOpenLocationModal={() => setIsLocationModalOpen(true)}
        onCenterMoon={() => {
          locateMoonAtDate(observationDate, location);
        }}
        activeMeteors={isMobileGated ? [] : topoMeteors}
        recentFireballs={isMobileGated ? [] : topoFireballs}
        onSelectMeteor={(m: TopocentricMeteorShower) => {
          setShowMeteors(true);
          if (m.altDeg < 0) setShowGround(false);
          setSelectedTarget({
            id: m.id,
            name: m.name,
            type: "meteor",
            azimuthDeg: m.azDeg,
            altitudeDeg: m.altDeg,
            raDeg: m.raDeg,
            decDeg: m.decDeg,
            mag: NaN,
            colorHex: "#ffffff",
            meteorInfo: m,
          });
          if (!gyroEnabledRef.current) {
            flyCameraTo(m.azDeg, m.altDeg);
          }
        }}
        onSelectFireball={(fb) => {
          setShowMeteors(true);
          setSelectedTarget({
            id: fb.id,
            name: `CNEOS Fireball (${fb.dateLabel.slice(0, 10)})`,
            type: "fireball",
            azimuthDeg: fb.azDeg,
            altitudeDeg: fb.altDeg,
            mag: NaN,
            colorHex: "#fcd34d",
            fireballInfo: fb,
          });
          if (!gyroEnabledRef.current) {
            flyCameraTo(fb.azDeg, Math.max(8, fb.altDeg));
          }
        }}
      />

      {/* ── 6. Observer-Local Observation Chrono & Real-Time Event Modal ──── */}
      <SkyTimeModal
        isOpen={isTimeModalOpen}
        onClose={() => setIsTimeModalOpen(false)}
        observationDate={observationDate}
        location={location}
        isLive={isLive}
        onSyncLive={async () => {
          setTimeOffsetMinutes(0);
          setWarpSpeed(0);
          const now = new Date();
          if (cometCatalogYearRef.current !== now.getUTCFullYear()) {
            await syncCometCatalogForDate(now);
          }
        }}
        onApplyDate={async (targetDate) => {
          setTimeOffsetMinutes(Math.round((targetDate.getTime() - Date.now()) / 60000));
          setWarpSpeed(0);
          if (cometCatalogYearRef.current !== targetDate.getUTCFullYear()) {
            await syncCometCatalogForDate(targetDate);
          }
        }}
        onJumpToEclipse={async (ev) => {
          const targetDate = ev.peakDate;
          let activeLoc = location;
          if (ev.type === "solar" && ev.peakCoords) {
            activeLoc = {
              name: `${ev.kindLabel} Peak`,
              country: "Computed Peak Path",
              latitude: ev.peakCoords.latitude,
              longitude: ev.peakCoords.longitude,
              timezoneOffsetHours: Math.round(ev.peakCoords.longitude / 15),
              elevationMeters: 10,
            };
            onSelectLocation(activeLoc);
          }
          setTimeOffsetMinutes(Math.round((targetDate.getTime() - Date.now()) / 60000));
          setWarpSpeed(0);
          if (cometCatalogYearRef.current !== targetDate.getUTCFullYear()) {
            await syncCometCatalogForDate(targetDate);
          }
          if (ev.type === "solar") {
            setShowAtmosphere(true);
            const sunPos = computeSunPosition(targetDate, activeLoc.latitude, activeLoc.longitude);
            flyCameraTo(sunPos.azimuthDeg, sunPos.altitudeDeg, 700);
          } else {
            locateMoonAtDate(targetDate, activeLoc);
          }
        }}
        onJumpToEvent={async (ev) => {
          const targetDate = ev.peakDate;
          setTimeOffsetMinutes(Math.round((targetDate.getTime() - Date.now()) / 60000));
          setWarpSpeed(0);
          if (cometCatalogYearRef.current !== targetDate.getUTCFullYear()) {
            await syncCometCatalogForDate(targetDate);
          }
          if (ev.category === "lunar") {
            locateMoonAtDate(targetDate, location);
            return;
          }
          if (ev.category === "meteor") {
            setShowMeteors(true);
          } else if (ev.category === "conjunction") {
            camFovRef.current = 18;
          }
          if (ev.focusRaDec) {
            const rot = createEqjToHorMatrix(
              targetDate,
              location.latitude,
              location.longitude,
              location.elevationMeters ?? 10,
            );
            const pt = projectJ2000ToHorizontal(
              ev.focusRaDec.raDeg,
              ev.focusRaDec.decDeg,
              rot,
              100,
              true,
            );
            if (pt.altDeg < 0) {
              setShowGround(false);
            }
            if (!gyroEnabledRef.current) {
              flyCameraTo(pt.azDeg, pt.altDeg, 700);
            }
          }
        }}
      />

      {/* ── 7. Real Gyroscope, Magnetometer & Celestial Boresight Calibration Modal ── */}
      <SkyGyroCalibrationModal
        isOpen={isGyroCalibrationOpen}
        onClose={() => setIsGyroCalibrationOpen(false)}
        gyroEnabled={gyroEnabled}
        gyroStatus={gyroStatus}
        onEnableGyro={() => void handleOpenGyroCalibration()}
        calibration={gyroCalibration}
        onSaveCalibration={handleSaveGyroCalibration}
        rawGyroPoseRef={rawGyroPoseRef}
        calibratedGyroPoseRef={gyroPoseRef}
        diagnosticsRef={gyroDiagnosticsRef}
        visibleTargets={calibrationTargets}
      />

      {/* Conditional WebXR Enter VR trigger — ONLY shown on WebXR-capable headsets (e.g. Meta Quest Browser) */}
      {isVrSupported && !isInVr && !viewMode && (
        <div className="pointer-events-auto fixed bottom-18 left-1/2 z-40 flex -translate-x-1/2 flex-col items-center gap-1.5 sm:bottom-20">
          <button
            type="button"
            onClick={() => void handleEnterVr()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#e8c682]/60 bg-[#040915]/88 px-5 py-2.5 font-mono text-xs font-semibold tracking-[0.18em] text-[#f6e4bc] uppercase shadow-[0_14px_36px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(232,198,130,0.3)] backdrop-blur-xl transition-all hover:bg-[#e8c682]/22 active:scale-95"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
            <span>Enter VR</span>
          </button>
          {vrError && (
            <span className="rounded-full bg-black/80 px-3 py-1 font-mono text-[10px] text-amber-200">
              {vrError}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

// ── Clean Minimal Dock Toggle Button ─────────────────────────────────────────
function DockToggle({
  active,
  onClick,
  icon,
  label,
  title,
  accent = "sky",
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  title: string;
  accent?: "sky" | "emerald" | "rose";
}) {
  const activeStyle =
    accent === "emerald"
      ? "bg-emerald-400/18 text-emerald-200 border-emerald-400/35"
      : accent === "rose"
        ? "bg-rose-500/20 text-rose-200 border-rose-400/40"
        : "bg-white/[0.13] text-white border-white/20";

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[10.5px] font-medium transition-all ${
        active
          ? activeStyle
          : "border-transparent text-slate-400 hover:bg-white/[0.07] hover:text-slate-200"
      }`}
    >
      {icon}
      <span className="hidden xl:inline">{label}</span>
    </button>
  );
}
