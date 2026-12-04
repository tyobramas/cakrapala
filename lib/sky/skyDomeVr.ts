/**
 * SkyDomeVr — Native Interactive Three.js WebXR 360° Planetarium for Meta Quest / Oculus.
 *
 * Strictly zero overhead outside VR (`vrRoot.visible = false` when not presenting):
 *  - Stereoscopic `immersive-vr` WebXR via `renderer.xr.setSession(...)`.
 *  - Dual Quest Controller Laser Rays + Hand Tracking + tactile haptic pulses.
 *  - Hand/Trigger Drag-to-Spin 360° Sky Dome: hold pinch or trigger on the sky and drag
 *    to rotate the entire celestial sphere (stars, constellations, planets, ground, 3D labels)
 *    effortlessly while seated — quick tap (<4° move) still opens the 3D Info Window!
 *  - True Minimize ↔ Expand Floating 3D Control Deck: tap `— MINIMIZE` to collapse into a
 *    compact `☰ CONTROLS` floating pill (works 100% with Hand Tracking & controllers).
 *  - Live 3D Sky Targeting Reticle + Dedicated Floating 3D Celestial Info Window.
 */

import * as THREE from "three";
import {
  hitTestSpatialButtons,
  mobiusUnzoomUnitVec,
  mobiusZoomUnitVec,
  requestImmersiveVrSession,
  type SpatialButtonRect,
} from "@/lib/vr/webxr";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function skyAzAltToVec3(azDeg: number, altDeg: number, r: number): THREE.Vector3 {
  const az = azDeg * DEG2RAD;
  const alt = altDeg * DEG2RAD;
  const ca = Math.cos(alt);
  return new THREE.Vector3(
    -r * ca * Math.sin(az),
    r * Math.sin(alt),
    r * ca * Math.cos(az),
  );
}

export function skyVec3ToAzAlt(dir: THREE.Vector3): { azDeg: number; altDeg: number } {
  const len = dir.length() || 1;
  const nx = dir.x / len;
  const ny = Math.max(-1, Math.min(1, dir.y / len));
  const nz = dir.z / len;
  const altDeg = Math.asin(ny) * RAD2DEG;
  const azDeg = (((Math.atan2(-nx, nz) * RAD2DEG) % 360) + 360) % 360;
  return { azDeg, altDeg };
}

export interface SkyVrLabelItem {
  id: string;
  label: string;
  azDeg: number;
  altDeg: number;
  color: string;
  scale?: number;
}

export interface SkyVrPickedObject {
  id: string;
  name: string;
  category: string;
  azDeg: number;
  altDeg: number;
  magLabel: string;
  distanceLabel: string;
  /** Optional custom telemetry card headers (defaults to MAGNITUDE / DISTANCE) */
  metric1Title?: string;
  metric2Title?: string;
  statusLabel: string;
  summary: string;
  funFact?: string | null;
}

export interface SkyVrStateSnapshot {
  locationName: string;
  clockLabel: string;
  isLive: boolean;
  warpSpeed: number;
  showConstellations: boolean;
  showNames: boolean;
  showArt: boolean;
  showMilkyWay: boolean;
  showAtmosphere: boolean;
  showGround: boolean;
  showBodies: boolean;
  showNebulae: boolean;
  showComets: boolean;
  showMeteors: boolean;
  showSatellites: boolean;
  showAzimuthGrid: boolean;
  showEquatorialGrid: boolean;
  nightVision: boolean;
  bodyLabels: SkyVrLabelItem[];
  constellationLabels: SkyVrLabelItem[];
  nebulaLabels: SkyVrLabelItem[];
  cometLabels: SkyVrLabelItem[];
  meteorLabels: SkyVrLabelItem[];
  satelliteLabels: SkyVrLabelItem[];
}

export interface SkyVrCallbacks {
  onToggle: (
    key:
      | "lines"
      | "names"
      | "art"
      | "milkyway"
      | "atmosphere"
      | "ground"
      | "bodies"
      | "nebulae"
      | "comets"
      | "meteors"
      | "satellites"
      | "azgrid"
      | "eqgrid"
      | "nightvision",
  ) => void;
  onStepHours: (deltaHours: number) => void;
  onCycleWarp: () => void;
  onJumpTonight: () => void;
  onJumpLive: () => void;
  onPickRayDirection?: (azDeg: number, altDeg: number) => SkyVrPickedObject | null;
  onVrStateChange: (inVr: boolean) => void;
}

export interface SkyVrFrameOutput {
  azDeg: number;
  altDeg: number;
  zoom: number;
  zoomAnchorLocal: THREE.Vector3;
}

export interface SkyDomeVrHandle {
  enterVr: () => Promise<void>;
  exitVr: () => Promise<void>;
  isPresenting: () => boolean;
  syncState: (snapshot: SkyVrStateSnapshot) => void;
  updateFrame: () => SkyVrFrameOutput | null;
  dispose: () => void;
}

const PANEL_CANVAS_W = 1520;
const PANEL_CANVAS_H = 790;
const PANEL_WORLD_W = 1.58;
const PANEL_WORLD_H = 0.82;

const MINI_CANVAS_W = 820;
const MINI_CANVAS_H = 148;
const MINI_WORLD_W = 0.68;
const MINI_WORLD_H = 0.125;

const INFO_CANVAS_W = 1040;
const INFO_CANVAS_H = 820;
const INFO_WORLD_W = 1.12;
const INFO_WORLD_H = 0.88;

const MIN_VR_ZOOM = 1.0;
const MAX_VR_ZOOM = 8.0;
const ZOOM_STEP_PRESETS = [1.0, 1.8, 3.0, 5.0, 8.0] as const;

const DRAG_THRESHOLD_RAD = 3.8 * DEG2RAD;

function compassBearing(azDeg: number): string {
  const dirs = [
    "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
  ];
  return dirs[Math.round((((azDeg % 360) + 360) % 360) / 22.5) % 16];
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.length > 0) {
    const last = lines[maxLines - 1];
    if (!text.endsWith(last)) {
      lines[maxLines - 1] = `${last.slice(0, Math.max(0, last.length - 1))}…`;
    }
  }
  return lines;
}

function createTextSprite(
  text: string,
  color: string,
  fontPx = 42,
  worldScale = 7.5,
): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = `600 ${fontPx}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  let textW = text.length * fontPx * 0.65;
  if (ctx) {
    ctx.font = font;
    textW = ctx.measureText(text).width;
  }
  canvas.width = Math.max(128, Math.ceil(textW + 44));
  canvas.height = Math.max(64, Math.ceil(fontPx * 1.65));

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0, 0, 0, 0.96)";
    ctx.shadowBlur = 12;
    ctx.fillStyle = color;
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  const aspect = canvas.width / canvas.height;
  sprite.scale.set(worldScale * aspect, worldScale, 1);
  sprite.renderOrder = 30;
  return sprite;
}

function disposeSpriteGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    if (child instanceof THREE.Sprite) {
      child.material.map?.dispose();
      child.material.dispose();
    }
  }
}

export function createSkyDomeVrController(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  skyWorldGroup: THREE.Group,
  callbacks: SkyVrCallbacks,
): SkyDomeVrHandle {
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local-floor");

  let activeSession: XRSession | null = null;
  let presenting = false;
  let panelMinimized = false;
  let handDragEnabled = true;
  let vrZoom = 1.0;
  let targetZoom = 1.0;
  let lastDrawnZoomLabel = "1×";
  let lastHapticZoomBucket = 1;
  let hoveredButtonId: string | null = null;
  let hoveredInfoButtonId: string | null = null;
  let hoveredMiniButtonId: string | null = null;
  let hoveredSkyObj: SkyVrPickedObject | null = null;
  let selectedSkyObj: SkyVrPickedObject | null = null;
  let lastGazeAz = 0;
  let lastGazeAlt = 15;
  let lastPanelRedrawMs = 0;
  let lastHoverProbeMs = 0;
  let lastFrameMs = 0;
  let panelDirty = true;
  let miniDirty = true;
  let infoDirty = false;
  let disposed = false;

  // World-anchored conformal full-sky zoom (stays fixed in room space -> zero VOR motion sickness!)
  const roomZoomAnchor = new THREE.Vector3(0, 0.25, -0.968).normalize();
  const lastSkyGazeRoomDir = new THREE.Vector3(0, 0.25, -0.968).normalize();
  const zoomAnchorLocal = new THREE.Vector3(0, 0.25, -0.968).normalize();

  // Hand/controller drag-to-spin & 2-hand pinch-to-zoom state
  let skyYawOffset = 0;
  let skyPitchOffset = 0;
  let skyYawVel = 0;
  let skyPitchVel = 0;
  let draggingCtrl: THREE.Object3D | null = null;
  let dragStartDir = new THREE.Vector3();
  let dragPrevDir = new THREE.Vector3();
  let dragMovedEnough = false;
  const activeSkyControllers = new Set<THREE.Object3D>();
  let isTwoHandPinching = false;
  let pinchStartDist = 0.3;
  let pinchStartZoom = 1.0;
  let suppressNextTap = false;

  let state: SkyVrStateSnapshot = {
    locationName: "Observatory",
    clockLabel: "LIVE",
    isLive: true,
    warpSpeed: 0,
    showConstellations: true,
    showNames: true,
    showArt: false,
    showMilkyWay: true,
    showAtmosphere: true,
    showGround: true,
    showBodies: true,
    showNebulae: true,
    showComets: true,
    showMeteors: true,
    showSatellites: true,
    showAzimuthGrid: false,
    showEquatorialGrid: false,
    nightVision: false,
    bodyLabels: [],
    constellationLabels: [],
    nebulaLabels: [],
    cometLabels: [],
    meteorLabels: [],
    satelliteLabels: [],
  };

  // Room-locked VR UI & controllers stay on `scene`; sky-locked 3D labels live on `skyWorldGroup`
  const vrRoot = new THREE.Group();
  vrRoot.name = "sky_vr_root";
  vrRoot.visible = false;
  scene.add(vrRoot);

  const skyVrLabelsRoot = new THREE.Group();
  skyVrLabelsRoot.name = "sky_vr_world_labels";
  skyVrLabelsRoot.visible = false;
  skyWorldGroup.add(skyVrLabelsRoot);

  const pulseHaptics = (intensity = 0.28, durationMs = 26) => {
    if (!activeSession) return;
    for (const src of activeSession.inputSources) {
      const gp = src.gamepad as unknown as {
        hapticActuators?: { pulse?: (v: number, d: number) => Promise<boolean> }[];
      } | null;
      const actuator = gp?.hapticActuators?.[0];
      if (actuator && typeof actuator.pulse === "function") {
        void actuator.pulse(intensity, durationMs).catch(() => {});
      }
    }
  };

  const applySkyWorldRotation = () => {
    skyWorldGroup.rotation.order = "YXZ";
    skyWorldGroup.rotation.y = skyYawOffset;
    skyWorldGroup.rotation.x = skyPitchOffset;
    skyWorldGroup.rotation.z = 0;
    skyWorldGroup.updateMatrixWorld();
  };

  const worldDirToSkyLocalDir = (worldDir: THREE.Vector3): THREE.Vector3 => {
    const invQuat = skyWorldGroup.quaternion.clone().invert();
    return worldDir.clone().applyQuaternion(invQuat).normalize();
  };

  /** Maps a visual world ray back to the true unzoomed astronomical direction in skyWorldGroup space. */
  const worldRayToTrueSkyDir = (worldDir: THREE.Vector3): THREE.Vector3 => {
    const warpedLocal = worldDirToSkyLocalDir(worldDir);
    if (vrZoom <= 1.001) return warpedLocal;
    const unz = mobiusUnzoomUnitVec(
      warpedLocal.x,
      warpedLocal.y,
      warpedLocal.z,
      zoomAnchorLocal.x,
      zoomAnchorLocal.y,
      zoomAnchorLocal.z,
      vrZoom,
    );
    return new THREE.Vector3(unz.x, unz.y, unz.z).normalize();
  };

  const formatZoomLabel = (z: number): string => {
    if (z <= 1.04) return "1×";
    return z < 2.95 ? `${z.toFixed(1)}×` : `${Math.round(z)}×`;
  };

  const lockZoomAnchorIfFresh = (preferredRoomDir?: THREE.Vector3) => {
    if (vrZoom <= 1.04 && targetZoom <= 1.04) {
      if (preferredRoomDir && preferredRoomDir.lengthSq() > 0.01) {
        roomZoomAnchor.copy(preferredRoomDir).normalize();
      } else {
        roomZoomAnchor.copy(lastSkyGazeRoomDir).normalize();
      }
    }
  };

  const setTargetZoom = (nextZoom: number, preferredRoomDir?: THREE.Vector3) => {
    const clamped = Math.max(MIN_VR_ZOOM, Math.min(MAX_VR_ZOOM, nextZoom));
    if (clamped > 1.02) {
      lockZoomAnchorIfFresh(preferredRoomDir);
    }
    targetZoom = clamped;
    panelDirty = true;
    miniDirty = true;
  };

  const stepZoomPreset = (direction: 1 | -1) => {
    if (direction > 0) {
      const next = ZOOM_STEP_PRESETS.find((z) => z > targetZoom + 0.08) ?? MAX_VR_ZOOM;
      setTargetZoom(next);
    } else {
      const prev =
        [...ZOOM_STEP_PRESETS].reverse().find((z) => z < targetZoom - 0.08) ?? MIN_VR_ZOOM;
      setTargetZoom(prev);
    }
  };

  const syncSpriteGroupZoom = (group: THREE.Group) => {
    for (const child of group.children) {
      const baseDir = child.userData.skyDir as THREE.Vector3 | undefined;
      const radius = child.userData.skyRadius as number | undefined;
      if (!baseDir || !radius) continue;
      if (vrZoom <= 1.001) {
        child.position.copy(baseDir).multiplyScalar(radius);
      } else {
        const w = mobiusZoomUnitVec(
          baseDir.x,
          baseDir.y,
          baseDir.z,
          zoomAnchorLocal.x,
          zoomAnchorLocal.y,
          zoomAnchorLocal.z,
          vrZoom,
        );
        child.position.set(w.x * radius, w.y * radius, w.z * radius);
      }
    }
  };

  // ── 1. Horizon Compass 3D Sprites (anchored in skyWorldGroup so they spin & zoom with sky!) ──
  const cardinalGroup = new THREE.Group();
  const CARDINALS: { label: string; az: number; color: string; scale: number }[] = [
    { label: "N", az: 0, color: "#fb7185", scale: 6.4 },
    { label: "NE", az: 45, color: "#cbd5e1", scale: 4.5 },
    { label: "E", az: 90, color: "#f6e4bc", scale: 6.0 },
    { label: "SE", az: 135, color: "#cbd5e1", scale: 4.5 },
    { label: "S", az: 180, color: "#f6e4bc", scale: 6.0 },
    { label: "SW", az: 225, color: "#cbd5e1", scale: 4.5 },
    { label: "W", az: 270, color: "#f6e4bc", scale: 6.0 },
    { label: "NW", az: 315, color: "#cbd5e1", scale: 4.5 },
  ];
  for (const c of CARDINALS) {
    const sp = createTextSprite(c.label, c.color, 52, c.scale);
    const dir = skyAzAltToVec3(c.az, 2.2, 1).normalize();
    sp.userData.skyDir = dir;
    sp.userData.skyRadius = 130;
    sp.position.copy(dir).multiplyScalar(130);
    cardinalGroup.add(sp);
  }
  skyVrLabelsRoot.add(cardinalGroup);

  const dynamicLabelsGroup = new THREE.Group();
  skyVrLabelsRoot.add(dynamicLabelsGroup);

  const rebuildDynamicLabels = () => {
    disposeSpriteGroup(dynamicLabelsGroup);
    if (!presenting) return;

    const addLabel = (
      item: SkyVrLabelItem,
      radius: number,
      fontPx: number,
      defaultScale: number,
      altOffsetDeg = 0,
      minAltIfGround = -2,
    ) => {
      if (state.showGround && item.altDeg < minAltIfGround) return;
      const sp = createTextSprite(item.label, item.color, fontPx, item.scale ?? defaultScale);
      const dir = skyAzAltToVec3(item.azDeg, Math.min(89, item.altDeg + altOffsetDeg), 1).normalize();
      sp.userData.skyDir = dir;
      sp.userData.skyRadius = radius;
      sp.position.copy(dir).multiplyScalar(radius);
      dynamicLabelsGroup.add(sp);
    };

    if (state.showBodies) {
      for (const item of state.bodyLabels) {
        addLabel(
          { ...item, label: item.label.toUpperCase() },
          150,
          40,
          5.6,
          2.4,
          -2,
        );
      }
    }

    if (state.showNames) {
      if (state.showComets) {
        for (const item of state.cometLabels) {
          addLabel(item, 148, 34, 4.6, 2.0, -1);
        }
      }

      if (state.showMeteors) {
        for (const item of state.meteorLabels) {
          addLabel(item, 146, 34, 4.6, 2.2, -1);
        }
      }

      if (state.showSatellites) {
        for (const item of state.satelliteLabels) {
          addLabel(item, 142, 32, 4.2, 1.8, 0);
        }
      }

      if (state.showNebulae) {
        for (const item of state.nebulaLabels) {
          addLabel(item, 158, 30, 4.0, 1.6, 2);
        }
      }

      if (state.showConstellations) {
        for (const item of state.constellationLabels) {
          addLabel(item, 165, 32, 4.4, 0, 3);
        }
      }
    }
    syncSpriteGroupZoom(dynamicLabelsGroup);
  };

  // ── 2. Glowing 3D Targeting Reticle on the Celestial Dome ─────────────────
  const skyReticleGeo = new THREE.RingGeometry(2.6, 3.3, 40);
  const skyReticleMat = new THREE.MeshBasicMaterial({
    color: 0xe8c682,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthTest: false,
    depthWrite: false,
  });
  const skyReticleMesh = new THREE.Mesh(skyReticleGeo, skyReticleMat);
  skyReticleMesh.visible = false;
  skyReticleMesh.renderOrder = 35;
  skyVrLabelsRoot.add(skyReticleMesh);

  // ── 3. Dedicated Floating 3D Celestial Info Window ────────────────────────
  const infoCanvas = document.createElement("canvas");
  infoCanvas.width = INFO_CANVAS_W;
  infoCanvas.height = INFO_CANVAS_H;
  const infoCtx = infoCanvas.getContext("2d");

  const infoTexture = new THREE.CanvasTexture(infoCanvas);
  infoTexture.colorSpace = THREE.SRGBColorSpace;
  infoTexture.minFilter = THREE.LinearFilter;

  const infoGeo = new THREE.PlaneGeometry(INFO_WORLD_W, INFO_WORLD_H);
  const infoMat = new THREE.MeshBasicMaterial({
    map: infoTexture,
    transparent: true,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  const infoMesh = new THREE.Mesh(infoGeo, infoMat);
  infoMesh.name = "sky_vr_info_window";
  infoMesh.visible = false;
  infoMesh.renderOrder = 42;
  vrRoot.add(infoMesh);

  const INFO_BUTTONS: SpatialButtonRect[] = [
    { id: "info:close", label: "✕ CLOSE", u0: 0.77, v0: 0.05, u1: 0.95, v1: 0.145, accent: "rose" },
    { id: "info:tonight", label: "21:00 TONIGHT", u0: 0.05, v0: 0.855, u1: 0.48, v1: 0.945, accent: "gold" },
    { id: "info:plus1h", label: "+1 HOUR ADVANCE", u0: 0.52, v0: 0.855, u1: 0.95, v1: 0.945, accent: "neutral" },
  ];

  const placeInfoWindowInWorldDir = (worldDir: THREE.Vector3) => {
    const xrCam = renderer.xr.getCamera();
    const eyePos = new THREE.Vector3();
    xrCam.getWorldPosition(eyePos);
    const { azDeg, altDeg } = skyVec3ToAzAlt(worldDir);
    const panelAlt = Math.max(-4, Math.min(40, altDeg));
    const panelAz = (azDeg + 18) % 360;
    const offset = skyAzAltToVec3(panelAz, panelAlt, 1.88);
    infoMesh.position.set(eyePos.x + offset.x, eyePos.y + offset.y, eyePos.z + offset.z);
    infoMesh.lookAt(eyePos.x, eyePos.y, eyePos.z);
  };

  const drawInfoWindow = () => {
    if (!infoCtx || !selectedSkyObj) return;
    const obj = selectedSkyObj;
    const w = INFO_CANVAS_W;
    const h = INFO_CANVAS_H;

    infoCtx.clearRect(0, 0, w, h);

    infoCtx.beginPath();
    infoCtx.roundRect(4, 4, w - 8, h - 8, 34);
    infoCtx.fillStyle = "rgba(4, 9, 18, 0.94)";
    infoCtx.fill();
    infoCtx.lineWidth = 3;
    infoCtx.strokeStyle = "rgba(232, 198, 130, 0.52)";
    infoCtx.stroke();

    const g = infoCtx.createLinearGradient(52, 0, 320, 0);
    g.addColorStop(0, "#e8c682");
    g.addColorStop(1, "rgba(232, 198, 130, 0)");
    infoCtx.fillStyle = g;
    infoCtx.fillRect(52, 4, 260, 4);

    infoCtx.textAlign = "left";
    infoCtx.textBaseline = "alphabetic";
    infoCtx.font = "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    infoCtx.fillStyle = "#e8c682";
    infoCtx.fillText(`${obj.category.toUpperCase()}  ·  ${obj.statusLabel.toUpperCase()}`, 52, 68, w - 290);

    infoCtx.font = "700 42px ui-monospace, SFMono-Regular, Menlo, monospace";
    infoCtx.fillStyle = "#ffffff";
    infoCtx.fillText(obj.name.toUpperCase(), 52, 126, w - 290);

    const cards = [
      { k: "AZIMUTH", v: `${Math.round(obj.azDeg)}° ${compassBearing(obj.azDeg)}` },
      { k: "ALTITUDE", v: `${obj.altDeg >= 0 ? "+" : ""}${obj.altDeg.toFixed(1)}°` },
      { k: obj.metric1Title ?? "MAGNITUDE", v: obj.magLabel },
      { k: obj.metric2Title ?? "DISTANCE", v: obj.distanceLabel },
    ];
    const cardW = (w - 104 - 20) / 2;
    const cardH = 96;
    cards.forEach((c, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = 52 + col * (cardW + 20);
      const cy = 158 + row * (cardH + 16);

      infoCtx.beginPath();
      infoCtx.roundRect(cx, cy, cardW, cardH, 16);
      infoCtx.fillStyle = i === 0 || i === 3 ? "rgba(232, 198, 130, 0.08)" : "rgba(255, 255, 255, 0.04)";
      infoCtx.fill();
      infoCtx.strokeStyle = i === 0 || i === 3 ? "rgba(232, 198, 130, 0.30)" : "rgba(255, 255, 255, 0.12)";
      infoCtx.lineWidth = 1.5;
      infoCtx.stroke();

      infoCtx.font = "600 18px ui-monospace, SFMono-Regular, Menlo, monospace";
      infoCtx.fillStyle = "#94a3b8";
      infoCtx.fillText(c.k, cx + 22, cy + 36);

      infoCtx.font = "700 26px ui-monospace, SFMono-Regular, Menlo, monospace";
      infoCtx.fillStyle = i === 0 || i === 3 ? "#f6e4bc" : "#ffffff";
      infoCtx.fillText(c.v, cx + 22, cy + 76, cardW - 40);
    });

    const bodyY = 390;
    const bodyH = 285;
    infoCtx.beginPath();
    infoCtx.roundRect(52, bodyY, w - 104, bodyH, 18);
    infoCtx.fillStyle = "rgba(7, 13, 25, 0.85)";
    infoCtx.fill();
    infoCtx.strokeStyle = "rgba(255, 255, 255, 0.10)";
    infoCtx.lineWidth = 1.5;
    infoCtx.stroke();

    infoCtx.font = "400 24px system-ui, -apple-system, sans-serif";
    infoCtx.fillStyle = "#e2e8f0";
    const summaryLines = wrapCanvasLines(infoCtx, obj.summary, w - 156, 5);
    summaryLines.forEach((line, idx) => {
      infoCtx.fillText(line, 78, bodyY + 46 + idx * 34);
    });

    if (obj.funFact) {
      const factTop = bodyY + 58 + summaryLines.length * 34;
      infoCtx.font = "500 21px ui-monospace, SFMono-Regular, Menlo, monospace";
      infoCtx.fillStyle = "#e8c682";
      const factLines = wrapCanvasLines(infoCtx, `✦ ${obj.funFact}`, w - 156, 2);
      factLines.forEach((line, idx) => {
        if (factTop + idx * 30 < bodyY + bodyH - 14) {
          infoCtx.fillText(line, 78, factTop + idx * 30);
        }
      });
    }

    for (const btn of INFO_BUTTONS) {
      const bx = btn.u0 * w;
      const by = btn.v0 * h;
      const bw = (btn.u1 - btn.u0) * w;
      const bh = (btn.v1 - btn.v0) * h;
      const isHover = hoveredInfoButtonId === btn.id;

      infoCtx.beginPath();
      infoCtx.roundRect(bx, by, bw, bh, 16);
      if (btn.accent === "rose") {
        infoCtx.fillStyle = isHover ? "rgba(225, 29, 72, 0.5)" : "rgba(136, 19, 55, 0.48)";
        infoCtx.strokeStyle = isHover ? "#fda4af" : "rgba(251, 113, 133, 0.7)";
      } else if (btn.accent === "gold") {
        infoCtx.fillStyle = isHover ? "rgba(232, 198, 130, 0.36)" : "rgba(232, 198, 130, 0.20)";
        infoCtx.strokeStyle = "#e8c682";
      } else {
        infoCtx.fillStyle = isHover ? "rgba(148, 163, 184, 0.28)" : "rgba(15, 23, 42, 0.80)";
        infoCtx.strokeStyle = isHover ? "#e8c682" : "rgba(203, 213, 225, 0.28)";
      }
      infoCtx.fill();
      infoCtx.lineWidth = isHover ? 3 : 2;
      infoCtx.stroke();

      infoCtx.font = "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
      infoCtx.textAlign = "center";
      infoCtx.textBaseline = "middle";
      infoCtx.fillStyle =
        btn.accent === "rose"
          ? "#fecdd3"
          : btn.accent === "gold"
            ? "#f6e4bc"
            : "#e2e8f0";
      infoCtx.fillText(btn.label, bx + bw / 2, by + bh / 2);
    }

    infoTexture.needsUpdate = true;
    infoDirty = false;
  };

  // ── 4. Floating 3D Minimized Control & Zoom Pill (`[ − ] [ ☰ CONTROLS ] [ + ]`) ──
  const MINI_BUTTONS: SpatialButtonRect[] = [
    { id: "mini:zoom_out", label: "−", u0: 0.02, v0: 0.10, u1: 0.20, v1: 0.90, accent: "neutral" },
    { id: "mini:expand", label: "☰  CONTROLS", u0: 0.22, v0: 0.10, u1: 0.78, v1: 0.90, accent: "gold" },
    { id: "mini:zoom_in", label: "+", u0: 0.80, v0: 0.10, u1: 0.98, v1: 0.90, accent: "neutral" },
  ];

  const miniCanvas = document.createElement("canvas");
  miniCanvas.width = MINI_CANVAS_W;
  miniCanvas.height = MINI_CANVAS_H;
  const miniCtx = miniCanvas.getContext("2d");

  const miniTexture = new THREE.CanvasTexture(miniCanvas);
  miniTexture.colorSpace = THREE.SRGBColorSpace;
  miniTexture.minFilter = THREE.LinearFilter;

  const miniGeo = new THREE.PlaneGeometry(MINI_WORLD_W, MINI_WORLD_H);
  const miniMat = new THREE.MeshBasicMaterial({
    map: miniTexture,
    transparent: true,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  const miniPillMesh = new THREE.Mesh(miniGeo, miniMat);
  miniPillMesh.name = "sky_vr_mini_pill";
  miniPillMesh.visible = false;
  miniPillMesh.renderOrder = 41;
  vrRoot.add(miniPillMesh);

  const drawMiniPill = () => {
    if (!miniCtx) return;
    const w = MINI_CANVAS_W;
    const h = MINI_CANVAS_H;
    const zLabel = formatZoomLabel(vrZoom);
    const isZoomed = vrZoom > 1.04;
    miniCtx.clearRect(0, 0, w, h);

    // Outer pill housing
    miniCtx.beginPath();
    miniCtx.roundRect(4, 4, w - 8, h - 8, (h - 8) / 2);
    miniCtx.fillStyle = "rgba(4, 9, 18, 0.92)";
    miniCtx.fill();
    miniCtx.lineWidth = 3;
    miniCtx.strokeStyle = "rgba(232, 198, 130, 0.54)";
    miniCtx.stroke();

    for (const btn of MINI_BUTTONS) {
      const bx = btn.u0 * w;
      const by = btn.v0 * h;
      const bw = (btn.u1 - btn.u0) * w;
      const bh = (btn.v1 - btn.v0) * h;
      const isHover = hoveredMiniButtonId === btn.id;
      const label =
        btn.id === "mini:expand"
          ? isZoomed
            ? `☰  CONTROLS · ${zLabel}`
            : "☰  CONTROLS"
          : btn.id === "mini:zoom_out"
            ? "− ZOOM"
            : "+ ZOOM";

      miniCtx.beginPath();
      miniCtx.roundRect(bx, by, bw, bh, bh / 2);
      if (isHover) {
        miniCtx.fillStyle = "rgba(232, 198, 130, 0.30)";
        miniCtx.strokeStyle = "#f6e4bc";
      } else if (btn.id === "mini:expand" && isZoomed) {
        miniCtx.fillStyle = "rgba(232, 198, 130, 0.16)";
        miniCtx.strokeStyle = "rgba(232, 198, 130, 0.65)";
      } else {
        miniCtx.fillStyle = "rgba(15, 23, 42, 0.72)";
        miniCtx.strokeStyle = "rgba(232, 198, 130, 0.28)";
      }
      miniCtx.fill();
      miniCtx.lineWidth = isHover ? 3 : 2;
      miniCtx.stroke();

      miniCtx.font =
        btn.id === "mini:expand"
          ? "600 30px ui-monospace, SFMono-Regular, Menlo, monospace"
          : "700 24px ui-monospace, SFMono-Regular, Menlo, monospace";
      miniCtx.textAlign = "center";
      miniCtx.textBaseline = "middle";
      miniCtx.fillStyle = isHover || btn.id === "mini:expand" ? "#f6e4bc" : "#e2e8f0";
      miniCtx.fillText(label, bx + bw / 2, by + bh / 2);
    }

    miniTexture.needsUpdate = true;
    miniDirty = false;
  };

  // ── 5. Floating 3D Spatial Control Deck ───────────────────────────────────
  const panelCanvas = document.createElement("canvas");
  panelCanvas.width = PANEL_CANVAS_W;
  panelCanvas.height = PANEL_CANVAS_H;
  const panelCtx = panelCanvas.getContext("2d");

  const panelTexture = new THREE.CanvasTexture(panelCanvas);
  panelTexture.colorSpace = THREE.SRGBColorSpace;
  panelTexture.minFilter = THREE.LinearFilter;

  const panelGeo = new THREE.PlaneGeometry(PANEL_WORLD_W, PANEL_WORLD_H);
  const panelMat = new THREE.MeshBasicMaterial({
    map: panelTexture,
    transparent: true,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  const panelMesh = new THREE.Mesh(panelGeo, panelMat);
  panelMesh.name = "sky_vr_spatial_deck";
  panelMesh.renderOrder = 40;
  vrRoot.add(panelMesh);

  const cursorDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.012, 20),
    new THREE.MeshBasicMaterial({
      color: 0xf6e4bc,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.96,
    }),
  );
  cursorDot.visible = false;
  cursorDot.renderOrder = 46;
  vrRoot.add(cursorDot);

  const placeConsoleInFrontOfGaze = (roomAzDeg: number) => {
    const xrCam = renderer.xr.getCamera();
    const eyePos = new THREE.Vector3();
    xrCam.getWorldPosition(eyePos);

    const deckOffset = skyAzAltToVec3(roomAzDeg, -24, 1.88);
    panelMesh.position.set(eyePos.x + deckOffset.x, eyePos.y + deckOffset.y, eyePos.z + deckOffset.z);
    panelMesh.lookAt(eyePos.x, eyePos.y - 0.12, eyePos.z);

    const pillOffset = skyAzAltToVec3(roomAzDeg, -34, 1.72);
    miniPillMesh.position.set(eyePos.x + pillOffset.x, eyePos.y + pillOffset.y, eyePos.z + pillOffset.z);
    miniPillMesh.lookAt(eyePos.x, eyePos.y - 0.12, eyePos.z);
  };

  const setConsoleMinimized = (minimized: boolean, roomAzDeg = lastGazeAz) => {
    panelMinimized = minimized;
    panelMesh.visible = !minimized;
    miniPillMesh.visible = minimized;
    placeConsoleInFrontOfGaze(roomAzDeg);
    if (minimized) {
      miniDirty = true;
      drawMiniPill();
    } else {
      panelDirty = true;
      drawSpatialPanel();
    }
  };

  let currentButtons: SpatialButtonRect[] = [];

  const buildButtonLayout = (): SpatialButtonRect[] => {
    const btns: SpatialButtonRect[] = [];
    const isZoomed = vrZoom > 1.04;
    const zLabel = formatZoomLabel(vrZoom);

    // Header Full-Sky Zoom Cluster + Minimize + Exit VR (top-right)
    btns.push({
      id: "zoom:out",
      label: "− ZOOM",
      u0: 0.455,
      v0: 0.04,
      u1: 0.535,
      v1: 0.16,
      active: false,
      accent: "neutral",
    });
    btns.push({
      id: "zoom:reset",
      label: zLabel,
      u0: 0.542,
      v0: 0.04,
      u1: 0.596,
      v1: 0.16,
      active: isZoomed,
      accent: "gold",
    });
    btns.push({
      id: "zoom:in",
      label: "+ ZOOM",
      u0: 0.603,
      v0: 0.04,
      u1: 0.683,
      v1: 0.16,
      active: isZoomed,
      accent: "gold",
    });
    btns.push({
      id: "deck:minimize",
      label: "— MINIMIZE",
      u0: 0.695,
      v0: 0.04,
      u1: 0.830,
      v1: 0.16,
      active: false,
      accent: "gold",
    });
    btns.push({
      id: "exit_vr",
      label: "EXIT VR",
      u0: 0.842,
      v0: 0.04,
      u1: 0.965,
      v1: 0.16,
      active: true,
      accent: "rose",
    });

    const marginX = 0.035;
    const gapX = 0.011;
    const totalW = 1 - marginX * 2;

    const addRow = (
      items: { id: string; label: string; active?: boolean; accent?: "gold" | "emerald" | "rose" | "neutral" }[],
      v0: number,
      v1: number,
    ) => {
      const colW = (totalW - gapX * (items.length - 1)) / items.length;
      items.forEach((item, idx) => {
        const u0 = marginX + idx * (colW + gapX);
        btns.push({
          id: item.id,
          label: item.label,
          u0,
          v0,
          u1: u0 + colW,
          v1,
          active: item.active,
          accent: item.accent ?? "gold",
        });
      });
    };

    // Row 1: 7 Celestial & Deep-Sky Layers (Full Mobile Feature Parity!)
    addRow(
      [
        { id: "layer:bodies", label: "PLANETS", active: state.showBodies, accent: "gold" },
        { id: "layer:comets", label: "COMETS", active: state.showComets, accent: "gold" },
        { id: "layer:meteors", label: "METEORS", active: state.showMeteors, accent: "gold" },
        { id: "layer:satellites", label: "SATS", active: state.showSatellites, accent: "emerald" },
        { id: "layer:nebulae", label: "DEEP SKY", active: state.showNebulae, accent: "gold" },
        { id: "layer:milkyway", label: "MILKY WAY", active: state.showMilkyWay, accent: "gold" },
        { id: "layer:atmosphere", label: "ATMOS", active: state.showAtmosphere, accent: "gold" },
      ],
      0.295,
      0.455,
    );

    // Row 2: 7 Guides, Grids & Optics Layers
    addRow(
      [
        { id: "layer:lines", label: "LINES", active: state.showConstellations, accent: "gold" },
        { id: "layer:names", label: "NAMES", active: state.showNames, accent: "gold" },
        { id: "layer:art", label: "ART", active: state.showArt, accent: "gold" },
        { id: "layer:ground", label: "GROUND", active: state.showGround, accent: "gold" },
        { id: "layer:azgrid", label: "AZ GRID", active: state.showAzimuthGrid, accent: "gold" },
        { id: "layer:eqgrid", label: "EQ GRID", active: state.showEquatorialGrid, accent: "gold" },
        { id: "layer:nightvision", label: "RED NIGHT", active: state.nightVision, accent: "rose" },
      ],
      0.495,
      0.655,
    );

    // Row 3: 7 Time Transport + Hand-Drag Sky Spin + Reset Sky
    const warpLabel =
      state.warpSpeed === 0
        ? "PLAY"
        : state.warpSpeed === 1
          ? "10M/S"
          : state.warpSpeed === 6
            ? "1H/S"
            : "6H/S";

    addRow(
      [
        { id: "time:-1h", label: "−1H", accent: "neutral" },
        { id: "time:warp", label: warpLabel, active: state.warpSpeed !== 0, accent: "gold" },
        { id: "time:+1h", label: "+1H", accent: "neutral" },
        { id: "time:tonight", label: "21:00", accent: "gold" },
        { id: "time:live", label: "LIVE", active: state.isLive, accent: "emerald" },
        {
          id: "sky:drag",
          label: handDragEnabled ? "DRAG: ON" : "DRAG: OFF",
          active: handDragEnabled,
          accent: "gold",
        },
        { id: "sky:reset", label: "RESET SKY", accent: "neutral" },
      ],
      0.695,
      0.855,
    );

    return btns;
  };

  const drawSpatialPanel = () => {
    if (!panelCtx) return;
    currentButtons = buildButtonLayout();

    const w = PANEL_CANVAS_W;
    const h = PANEL_CANVAS_H;
    panelCtx.clearRect(0, 0, w, h);

    panelCtx.beginPath();
    panelCtx.roundRect(4, 4, w - 8, h - 8, 34);
    panelCtx.fillStyle = "rgba(4, 9, 18, 0.90)";
    panelCtx.fill();
    panelCtx.lineWidth = 3;
    panelCtx.strokeStyle = "rgba(232, 198, 130, 0.42)";
    panelCtx.stroke();

    const grad = panelCtx.createLinearGradient(56, 0, 320, 0);
    grad.addColorStop(0, "#e8c682");
    grad.addColorStop(1, "rgba(232, 198, 130, 0)");
    panelCtx.fillStyle = grad;
    panelCtx.fillRect(56, 4, 260, 4);

    panelCtx.textAlign = "left";
    panelCtx.textBaseline = "alphabetic";
    panelCtx.font = "600 30px ui-monospace, SFMono-Regular, Menlo, monospace";
    panelCtx.fillStyle = "#f6e4bc";
    panelCtx.fillText(`BUMANTARA SKY VR  ·  ${state.locationName.toUpperCase()}`, 54, 72, 610);

    panelCtx.font = "500 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    panelCtx.fillStyle = "#cbd5e1";
    const gazeStr = `AZ ${Math.round(lastGazeAz)}° ${compassBearing(lastGazeAz)}  ·  EL ${lastGazeAlt >= 0 ? "+" : ""}${Math.round(lastGazeAlt)}°`;
    panelCtx.fillText(`${state.clockLabel}   |   ${gazeStr}`, 54, 114, 610);

    const statusText = isTwoHandPinching
      ? `✦ PINCH ZOOMING FULL SKY  ·  ${formatZoomLabel(vrZoom)}  (SPREAD / PINCH HANDS)`
      : draggingCtrl
        ? "✦ SPINNING 360° SKY DOME — RELEASE TO LOCK VIEW"
        : hoveredSkyObj
          ? `✦ TARGET LOCKED: ${hoveredSkyObj.name.toUpperCase()} (${hoveredSkyObj.category})  —  TAP FOR INFO WINDOW`
          : selectedSkyObj
            ? `INSPECTING: ${selectedSkyObj.name.toUpperCase()}  ·  Az ${Math.round(selectedSkyObj.azDeg)}°  El ${selectedSkyObj.altDeg.toFixed(1)}°`
            : "2-HAND PINCH OR −/+ ZOOM: PULL SKY CLOSER  ·  1-HAND DRAG: SPIN 360°  ·  TAP: INFO";

    panelCtx.fillStyle = hoveredSkyObj || draggingCtrl || isTwoHandPinching
      ? "rgba(232, 198, 130, 0.20)"
      : "rgba(232, 198, 130, 0.09)";
    panelCtx.beginPath();
    panelCtx.roundRect(54, 146, w - 108, 56, 14);
    panelCtx.fill();
    panelCtx.strokeStyle = hoveredSkyObj || draggingCtrl || isTwoHandPinching
      ? "rgba(232, 198, 130, 0.72)"
      : "rgba(232, 198, 130, 0.25)";
    panelCtx.lineWidth = hoveredSkyObj || draggingCtrl || isTwoHandPinching ? 2.5 : 1.5;
    panelCtx.stroke();
    panelCtx.font = "600 20px ui-monospace, SFMono-Regular, Menlo, monospace";
    panelCtx.fillStyle = hoveredSkyObj || draggingCtrl || isTwoHandPinching ? "#ffffff" : "#f8e8c6";
    panelCtx.fillText(statusText, 76, 182, w - 152);

    for (const btn of currentButtons) {
      const bx = btn.u0 * w;
      const by = btn.v0 * h;
      const bw = (btn.u1 - btn.u0) * w;
      const bh = (btn.v1 - btn.v0) * h;
      const isHovered = hoveredButtonId === btn.id;

      panelCtx.beginPath();
      panelCtx.roundRect(bx, by, bw, bh, 16);

      if (btn.active && btn.accent === "rose") {
        panelCtx.fillStyle = isHovered ? "rgba(225, 29, 72, 0.48)" : "rgba(136, 19, 55, 0.45)";
        panelCtx.strokeStyle = isHovered ? "#fda4af" : "rgba(251, 113, 133, 0.65)";
      } else if (btn.active && btn.accent === "emerald") {
        panelCtx.fillStyle = isHovered ? "rgba(16, 185, 129, 0.36)" : "rgba(16, 185, 129, 0.22)";
        panelCtx.strokeStyle = "#34d399";
      } else if (btn.active) {
        panelCtx.fillStyle = isHovered ? "rgba(232, 198, 130, 0.38)" : "rgba(232, 198, 130, 0.22)";
        panelCtx.strokeStyle = "#e8c682";
      } else {
        panelCtx.fillStyle = isHovered ? "rgba(148, 163, 184, 0.24)" : "rgba(15, 23, 42, 0.72)";
        panelCtx.strokeStyle = isHovered ? "rgba(232, 198, 130, 0.68)" : "rgba(203, 213, 225, 0.24)";
      }
      panelCtx.fill();
      panelCtx.lineWidth = isHovered ? 3 : 2;
      panelCtx.stroke();

      panelCtx.font = "600 20px ui-monospace, SFMono-Regular, Menlo, monospace";
      panelCtx.textAlign = "center";
      panelCtx.textBaseline = "middle";
      panelCtx.fillStyle =
        btn.active && btn.accent === "rose"
          ? "#fecdd3"
          : btn.active && btn.accent === "emerald"
            ? "#a7f3d0"
            : btn.active
              ? "#f6e4bc"
              : "#e2e8f0";
      panelCtx.fillText(btn.label, bx + bw / 2, by + bh / 2);
    }

    panelCtx.textAlign = "center";
    panelCtx.textBaseline = "middle";
    panelCtx.font = "500 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    panelCtx.fillStyle = "#94a3b8";
    panelCtx.fillText(
      "2-HAND PINCH OR −/+ ZOOM: PULL SKY CLOSER  ·  1-HAND DRAG: SPIN 360°  ·  GRIP: RECENTER",
      w / 2,
      h - 46,
    );

    panelTexture.needsUpdate = true;
    panelDirty = false;
  };

  // ── 6. Dual Quest Controllers + Hand Tracking Pinch & Drag ────────────────
  const raycaster = new THREE.Raycaster();
  const tempMatrix = new THREE.Matrix4();
  const tempOrigin = new THREE.Vector3();
  const tempDir = new THREE.Vector3();

  const handleDeckAction = (buttonId: string) => {
    pulseHaptics(0.32, 30);
    if (buttonId === "exit_vr") {
      void exitVr();
      return;
    }
    if (buttonId === "deck:minimize") {
      const xrCam = renderer.xr.getCamera();
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(xrCam.quaternion);
      const roomAz = skyVec3ToAzAlt(fwd).azDeg;
      setConsoleMinimized(true, roomAz);
      return;
    }
    if (buttonId === "zoom:in") {
      stepZoomPreset(1);
      return;
    }
    if (buttonId === "zoom:out") {
      stepZoomPreset(-1);
      return;
    }
    if (buttonId === "zoom:reset") {
      setTargetZoom(MIN_VR_ZOOM);
      return;
    }
    if (buttonId === "sky:drag") {
      handDragEnabled = !handDragEnabled;
      panelDirty = true;
      return;
    }
    if (buttonId === "sky:reset") {
      skyYawOffset = 0;
      skyPitchOffset = 0;
      skyYawVel = 0;
      skyPitchVel = 0;
      applySkyWorldRotation();
      setTargetZoom(MIN_VR_ZOOM);
      panelDirty = true;
      return;
    }
    if (buttonId.startsWith("layer:")) {
      const k = buttonId.slice("layer:".length) as
        | "lines"
        | "names"
        | "art"
        | "milkyway"
        | "atmosphere"
        | "ground"
        | "bodies"
        | "nebulae"
        | "comets"
        | "meteors"
        | "satellites"
        | "azgrid"
        | "eqgrid"
        | "nightvision";
      callbacks.onToggle(k);
      return;
    }
    if (buttonId === "time:-1h") callbacks.onStepHours(-1);
    else if (buttonId === "time:+1h") callbacks.onStepHours(1);
    else if (buttonId === "time:warp") callbacks.onCycleWarp();
    else if (buttonId === "time:tonight") callbacks.onJumpTonight();
    else if (buttonId === "time:live") callbacks.onJumpLive();
  };

  const handleInfoAction = (buttonId: string) => {
    pulseHaptics(0.32, 30);
    if (buttonId === "info:close") {
      selectedSkyObj = null;
      infoMesh.visible = false;
      panelDirty = true;
    } else if (buttonId === "info:tonight") {
      callbacks.onJumpTonight();
    } else if (buttonId === "info:plus1h") {
      callbacks.onStepHours(1);
    }
  };

  interface RayResult {
    hitSurface: "info" | "mini" | "deck" | "sky";
    hitButton: SpatialButtonRect | null;
    hitPoint: THREE.Vector3 | null;
    hitQuat: THREE.Quaternion | null;
    worldDir: THREE.Vector3;
  }

  const getControllerWorldDir = (ctrl: THREE.Object3D): THREE.Vector3 => {
    tempMatrix.identity().extractRotation(ctrl.matrixWorld);
    return new THREE.Vector3(0, 0, -1).applyMatrix4(tempMatrix).normalize();
  };

  const castControllerRay = (ctrl: THREE.Object3D): RayResult => {
    tempMatrix.identity().extractRotation(ctrl.matrixWorld);
    tempOrigin.setFromMatrixPosition(ctrl.matrixWorld);
    tempDir.set(0, 0, -1).applyMatrix4(tempMatrix).normalize();

    raycaster.set(tempOrigin, tempDir);

    if (infoMesh.visible) {
      const infoHits = raycaster.intersectObject(infoMesh, false);
      if (infoHits.length > 0 && infoHits[0].uv) {
        const hitBtn = hitTestSpatialButtons(infoHits[0].uv.x, infoHits[0].uv.y, INFO_BUTTONS);
        return {
          hitSurface: "info",
          hitButton: hitBtn,
          hitPoint: infoHits[0].point.clone(),
          hitQuat: infoMesh.quaternion.clone(),
          worldDir: tempDir.clone(),
        };
      }
    }

    if (panelMinimized && miniPillMesh.visible) {
      const miniHits = raycaster.intersectObject(miniPillMesh, false);
      if (miniHits.length > 0 && miniHits[0].uv) {
        const hitBtn = hitTestSpatialButtons(miniHits[0].uv.x, miniHits[0].uv.y, MINI_BUTTONS);
        return {
          hitSurface: "mini",
          hitButton: hitBtn,
          hitPoint: miniHits[0].point.clone(),
          hitQuat: miniPillMesh.quaternion.clone(),
          worldDir: tempDir.clone(),
        };
      }
    }

    if (!panelMinimized && panelMesh.visible) {
      const deckHits = raycaster.intersectObject(panelMesh, false);
      if (deckHits.length > 0 && deckHits[0].uv) {
        const hitBtn = hitTestSpatialButtons(deckHits[0].uv.x, deckHits[0].uv.y, currentButtons);
        return {
          hitSurface: "deck",
          hitButton: hitBtn,
          hitPoint: deckHits[0].point.clone(),
          hitQuat: panelMesh.quaternion.clone(),
          worldDir: tempDir.clone(),
        };
      }
    }

    return {
      hitSurface: "sky",
      hitButton: null,
      hitPoint: null,
      hitQuat: null,
      worldDir: tempDir.clone(),
    };
  };

  const controllers: THREE.Object3D[] = [];
  const laserLines: THREE.Line[] = [];

  for (let i = 0; i < 2; i++) {
    const ctrl = renderer.xr.getController(i);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -12),
    ]);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0xe8c682,
      transparent: true,
      opacity: 0.78,
    });
    const line = new THREE.Line(lineGeo, lineMat);
    ctrl.add(line);
    vrRoot.add(ctrl);
    controllers.push(ctrl);
    laserLines.push(line);

    const onSelectStart = () => {
      if (!presenting) return;
      const res = castControllerRay(ctrl);
      if (res.hitSurface === "info") {
        if (res.hitButton) handleInfoAction(res.hitButton.id);
        return;
      }
      if (res.hitSurface === "mini") {
        pulseHaptics(0.30, 28);
        if (res.hitButton?.id === "mini:zoom_in") {
          stepZoomPreset(1);
          return;
        }
        if (res.hitButton?.id === "mini:zoom_out") {
          stepZoomPreset(-1);
          return;
        }
        const xrCam = renderer.xr.getCamera();
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(xrCam.quaternion);
        setConsoleMinimized(false, skyVec3ToAzAlt(fwd).azDeg);
        return;
      }
      if (res.hitSurface === "deck") {
        if (res.hitButton) handleDeckAction(res.hitButton.id);
        return;
      }

      // Sky interaction: 2 hands = smooth 2-hand pinch-to-zoom; 1 hand = drag-to-spin OR quick tap info
      activeSkyControllers.add(ctrl);
      if (activeSkyControllers.size >= 2) {
        const pair = Array.from(activeSkyControllers);
        const p0 = new THREE.Vector3();
        const p1 = new THREE.Vector3();
        pair[0].getWorldPosition(p0);
        pair[1].getWorldPosition(p1);
        pinchStartDist = Math.max(0.08, p0.distanceTo(p1));
        pinchStartZoom = targetZoom;
        isTwoHandPinching = true;
        suppressNextTap = true;
        draggingCtrl = null;
        dragMovedEnough = false;
        skyYawVel = 0;
        skyPitchVel = 0;

        const midDir = getControllerWorldDir(pair[0])
          .add(getControllerWorldDir(pair[1]))
          .normalize();
        lockZoomAnchorIfFresh(midDir.lengthSq() > 0.1 ? midDir : lastSkyGazeRoomDir);
        pulseHaptics(0.22, 22);
        panelDirty = true;
        return;
      }

      suppressNextTap = false;
      draggingCtrl = ctrl;
      dragStartDir = res.worldDir.clone();
      dragPrevDir = res.worldDir.clone();
      dragMovedEnough = false;
      skyYawVel = 0;
      skyPitchVel = 0;
    };

    const onSelectEnd = () => {
      if (!presenting) return;
      activeSkyControllers.delete(ctrl);

      if (isTwoHandPinching) {
        if (activeSkyControllers.size < 2) {
          isTwoHandPinching = false;
          panelDirty = true;
          miniDirty = true;
        }
        return;
      }

      if (draggingCtrl !== ctrl) return;
      const wasDrag = dragMovedEnough || suppressNextTap;
      const releaseDir = getControllerWorldDir(ctrl);
      draggingCtrl = null;
      dragMovedEnough = false;
      suppressNextTap = false;
      panelDirty = true;

      if (!wasDrag && callbacks.onPickRayDirection) {
        const trueSkyDir = worldRayToTrueSkyDir(releaseDir);
        const { azDeg, altDeg } = skyVec3ToAzAlt(trueSkyDir);
        const found = callbacks.onPickRayDirection(azDeg, altDeg);
        if (found) {
          pulseHaptics(0.42, 42);
          selectedSkyObj = found;
          infoMesh.visible = true;
          placeInfoWindowInWorldDir(releaseDir);
          infoDirty = true;
          panelDirty = true;
          drawInfoWindow();
        }
      }
    };

    const onSqueezeStart = () => {
      if (!presenting) return;
      pulseHaptics(0.24, 24);
      const xrCam = renderer.xr.getCamera();
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(xrCam.quaternion);
      setConsoleMinimized(false, skyVec3ToAzAlt(fwd).azDeg);
    };

    ctrl.addEventListener("selectstart", onSelectStart);
    ctrl.addEventListener("selectend", onSelectEnd);
    ctrl.addEventListener("squeezestart", onSqueezeStart);

    const hand = renderer.xr.getHand(i);
    vrRoot.add(hand);
  }

  const exitVr = async () => {
    if (!activeSession) return;
    try {
      await activeSession.end();
    } catch {
      // Session already ended
    }
  };

  const enterVr = async () => {
    if (disposed || presenting) return;
    const session = await requestImmersiveVrSession();
    if (disposed) {
      await session.end().catch(() => {});
      return;
    }

    activeSession = session;
    const onEnded = () => {
      session.removeEventListener("end", onEnded);
      activeSession = null;
      presenting = false;
      draggingCtrl = null;
      activeSkyControllers.clear();
      isTwoHandPinching = false;
      suppressNextTap = false;
      skyYawOffset = 0;
      skyPitchOffset = 0;
      skyYawVel = 0;
      skyPitchVel = 0;
      vrZoom = 1.0;
      targetZoom = 1.0;
      applySkyWorldRotation();
      syncSpriteGroupZoom(cardinalGroup);
      vrRoot.visible = false;
      skyVrLabelsRoot.visible = false;
      infoMesh.visible = false;
      miniPillMesh.visible = false;
      skyReticleMesh.visible = false;
      cursorDot.visible = false;
      selectedSkyObj = null;
      hoveredSkyObj = null;
      disposeSpriteGroup(dynamicLabelsGroup);
      callbacks.onVrStateChange(false);
    };
    session.addEventListener("end", onEnded);

    await renderer.xr.setSession(session);
    presenting = true;
    panelMinimized = false;
    activeSkyControllers.clear();
    isTwoHandPinching = false;
    skyYawOffset = 0;
    skyPitchOffset = 0;
    vrZoom = 1.0;
    targetZoom = 1.0;
    lastFrameMs = performance.now();
    applySkyWorldRotation();
    vrRoot.visible = true;
    skyVrLabelsRoot.visible = true;
    panelMesh.visible = true;
    miniPillMesh.visible = false;
    infoMesh.visible = false;
    rebuildDynamicLabels();
    panelDirty = true;
    miniDirty = true;
    drawSpatialPanel();
    drawMiniPill();
    callbacks.onVrStateChange(true);

    window.setTimeout(() => {
      if (!presenting) return;
      const xrCam = renderer.xr.getCamera();
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(xrCam.quaternion);
      placeConsoleInFrontOfGaze(skyVec3ToAzAlt(fwd).azDeg);
    }, 120);
  };

  const updateFrame = (): SkyVrFrameOutput | null => {
    if (!presenting) return null;

    const nowMs = performance.now();
    const dt = lastFrameMs > 0 ? Math.min(0.05, Math.max(0.004, (nowMs - lastFrameMs) / 1000)) : 0.016;
    lastFrameMs = nowMs;

    // 1. Two-Hand Pinch-to-Zoom OR 1-Hand Drag-to-Spin 360° Sky Dome
    if (isTwoHandPinching && activeSkyControllers.size >= 2) {
      const pair = Array.from(activeSkyControllers);
      const p0 = new THREE.Vector3();
      const p1 = new THREE.Vector3();
      pair[0].getWorldPosition(p0);
      pair[1].getWorldPosition(p1);
      const curDist = Math.max(0.06, p0.distanceTo(p1));
      const ratio = curDist / Math.max(0.08, pinchStartDist);
      const nextZoom = Math.max(
        MIN_VR_ZOOM,
        Math.min(MAX_VR_ZOOM, pinchStartZoom * Math.pow(ratio, 1.85)),
      );
      targetZoom = nextZoom;
    } else if (draggingCtrl && handDragEnabled) {
      const curDir = getControllerWorldDir(draggingCtrl);
      const totalAngle = Math.acos(Math.max(-1, Math.min(1, dragStartDir.dot(curDir))));
      if (totalAngle >= DRAG_THRESHOLD_RAD) {
        if (!dragMovedEnough) {
          dragMovedEnough = true;
          panelDirty = true;
        }
        const prevAzAlt = skyVec3ToAzAlt(dragPrevDir);
        const curAzAlt = skyVec3ToAzAlt(curDir);
        const dAzDeg = ((curAzAlt.azDeg - prevAzAlt.azDeg + 540) % 360) - 180;
        const dAltDeg = curAzAlt.altDeg - prevAzAlt.altDeg;

        // Finer panning automatically when zoomed in closer
        const zoomFine = 1 / Math.sqrt(Math.max(1, vrZoom));
        const dYaw = -dAzDeg * DEG2RAD * 1.45 * zoomFine;
        const dPitch = dAltDeg * DEG2RAD * 1.1 * zoomFine;

        skyYawOffset += dYaw;
        skyPitchOffset = Math.max(-35 * DEG2RAD, Math.min(62 * DEG2RAD, skyPitchOffset + dPitch));
        skyYawVel = dYaw;
        skyPitchVel = dPitch;
        applySkyWorldRotation();
      }
      dragPrevDir.copy(curDir);
    } else if (Math.abs(skyYawVel) > 0.0002 || Math.abs(skyPitchVel) > 0.0002) {
      skyYawOffset += skyYawVel;
      skyPitchOffset = Math.max(-35 * DEG2RAD, Math.min(62 * DEG2RAD, skyPitchOffset + skyPitchVel));
      skyYawVel *= 0.90;
      skyPitchVel *= 0.90;
      applySkyWorldRotation();
    }

    // 1B. Quest Thumbstick Support (Up/Down = Continuous Full-Sky Zoom, Left/Right = Spin Sky)
    if (activeSession) {
      for (const src of activeSession.inputSources) {
        const axes = src.gamepad?.axes;
        if (!axes || axes.length < 4) continue;
        const stickX = Math.abs(axes[2]) > 0.22 ? axes[2] : 0;
        const stickY = Math.abs(axes[3]) > 0.22 ? axes[3] : 0;
        if (stickX !== 0) {
          const zoomFine = 1 / Math.sqrt(Math.max(1, vrZoom));
          skyYawOffset -= stickX * 1.35 * zoomFine * dt;
          applySkyWorldRotation();
        }
        if (stickY !== 0) {
          const nextZ = targetZoom * Math.exp(-stickY * 1.45 * dt);
          setTargetZoom(nextZ);
        }
      }
    }

    // 1C. Smooth Exponential Zoom Easing (silky full-sky pull-in / glide-out)
    const zoomAlpha = 1 - Math.exp(-10.5 * dt);
    vrZoom += (targetZoom - vrZoom) * zoomAlpha;
    if (Math.abs(vrZoom - targetZoom) < 0.002) vrZoom = targetZoom;

    const zoomBucket = Math.round(vrZoom);
    if (zoomBucket !== lastHapticZoomBucket) {
      lastHapticZoomBucket = zoomBucket;
      if (isTwoHandPinching) pulseHaptics(0.14, 16);
    }
    const curZoomLabel = formatZoomLabel(vrZoom);
    if (curZoomLabel !== lastDrawnZoomLabel) {
      lastDrawnZoomLabel = curZoomLabel;
      panelDirty = true;
      miniDirty = true;
    }

    // 2. Compute room gaze, keep world-anchored sky zoom center, and sync 3D labels
    const xrCam = renderer.xr.getCamera();
    const roomForward = new THREE.Vector3(0, 0, -1).applyQuaternion(xrCam.quaternion);
    if (roomForward.y > -0.10) {
      lastSkyGazeRoomDir.copy(roomForward);
    }
    if (vrZoom <= 1.005) {
      roomZoomAnchor.copy(lastSkyGazeRoomDir);
    }
    zoomAnchorLocal.copy(worldDirToSkyLocalDir(roomZoomAnchor));

    const trueGazeDir = worldRayToTrueSkyDir(roomForward);
    const gaze = skyVec3ToAzAlt(trueGazeDir);
    lastGazeAz = gaze.azDeg;
    lastGazeAlt = gaze.altDeg;

    syncSpriteGroupZoom(cardinalGroup);
    syncSpriteGroupZoom(dynamicLabelsGroup);

    // 3. Laser hover checks on Info Window, Mini Pill, and Spatial Deck
    let nextDeckHover: string | null = null;
    let nextInfoHover: string | null = null;
    let nextMiniHover: string | null = null;
    let cursorPt: THREE.Vector3 | null = null;
    let cursorQuat: THREE.Quaternion | null = null;
    let activeSkyWorldDir: THREE.Vector3 | null = null;

    for (const ctrl of controllers) {
      const res = castControllerRay(ctrl);
      if (res.hitPoint && res.hitQuat) {
        cursorPt = res.hitPoint;
        cursorQuat = res.hitQuat;
        if (res.hitSurface === "info" && res.hitButton) {
          nextInfoHover = res.hitButton.id;
          break;
        }
        if (res.hitSurface === "mini" && res.hitButton) {
          nextMiniHover = res.hitButton.id;
          break;
        }
        if (res.hitSurface === "deck" && res.hitButton) {
          nextDeckHover = res.hitButton.id;
          break;
        }
      } else if (!activeSkyWorldDir) {
        activeSkyWorldDir = res.worldDir;
      }
    }

    if (cursorPt && cursorQuat) {
      cursorDot.visible = true;
      cursorDot.position.copy(cursorPt);
      cursorDot.quaternion.copy(cursorQuat);
    } else {
      cursorDot.visible = false;
    }

    if (nextDeckHover !== hoveredButtonId) {
      if (nextDeckHover) pulseHaptics(0.12, 15);
      hoveredButtonId = nextDeckHover;
      panelDirty = true;
    }
    if (nextInfoHover !== hoveredInfoButtonId) {
      if (nextInfoHover) pulseHaptics(0.12, 15);
      hoveredInfoButtonId = nextInfoHover;
      infoDirty = true;
    }
    if (nextMiniHover !== hoveredMiniButtonId) {
      if (nextMiniHover) pulseHaptics(0.12, 15);
      hoveredMiniButtonId = nextMiniHover;
      miniDirty = true;
    }

    // 4. Live sky-dome laser hover targeting (converted cleanly via inverse Möbius zoom!)
    const now = performance.now();
    if (!draggingCtrl && !isTwoHandPinching && now - lastHoverProbeMs > 50) {
      lastHoverProbeMs = now;
      let nextSkyHover: SkyVrPickedObject | null = null;
      if (!cursorPt && activeSkyWorldDir && callbacks.onPickRayDirection) {
        const trueSkyDir = worldRayToTrueSkyDir(activeSkyWorldDir);
        const { azDeg, altDeg } = skyVec3ToAzAlt(trueSkyDir);
        nextSkyHover = callbacks.onPickRayDirection(azDeg, altDeg);
      }
      if (nextSkyHover?.id !== hoveredSkyObj?.id) {
        if (nextSkyHover) pulseHaptics(0.14, 18);
        hoveredSkyObj = nextSkyHover;
        panelDirty = true;
      }
    }

    // 5. Snap glowing 3D target reticle onto hovered or selected celestial body (zoom-matched!)
    const reticleTarget = hoveredSkyObj ?? selectedSkyObj;
    if (reticleTarget) {
      skyReticleMesh.visible = true;
      const baseDir = skyAzAltToVec3(reticleTarget.azDeg, reticleTarget.altDeg, 1).normalize();
      if (vrZoom > 1.001) {
        const w = mobiusZoomUnitVec(
          baseDir.x,
          baseDir.y,
          baseDir.z,
          zoomAnchorLocal.x,
          zoomAnchorLocal.y,
          zoomAnchorLocal.z,
          vrZoom,
        );
        skyReticleMesh.position.set(w.x * 145, w.y * 145, w.z * 145);
      } else {
        skyReticleMesh.position.copy(baseDir).multiplyScalar(145);
      }
      skyReticleMesh.lookAt(0, 0, 0);
    } else {
      skyReticleMesh.visible = false;
    }

    if (!panelMinimized && (panelDirty || now - lastPanelRedrawMs > 450)) {
      lastPanelRedrawMs = now;
      drawSpatialPanel();
    }
    if (panelMinimized && miniDirty) {
      drawMiniPill();
    }
    if (infoDirty && infoMesh.visible) {
      drawInfoWindow();
    }

    return {
      azDeg: gaze.azDeg,
      altDeg: gaze.altDeg,
      zoom: vrZoom,
      zoomAnchorLocal,
    };
  };

  return {
    enterVr,
    exitVr,
    isPresenting: () => presenting,
    syncState: (next) => {
      state = next;
      panelDirty = true;
      if (presenting) {
        rebuildDynamicLabels();
      }
    },
    updateFrame,
    dispose: () => {
      disposed = true;
      if (activeSession) {
        void activeSession.end().catch(() => {});
        activeSession = null;
      }
      skyYawOffset = 0;
      skyPitchOffset = 0;
      applySkyWorldRotation();
      disposeSpriteGroup(cardinalGroup);
      disposeSpriteGroup(dynamicLabelsGroup);
      for (const l of laserLines) {
        l.geometry.dispose();
        (l.material as THREE.Material).dispose();
      }
      skyReticleGeo.dispose();
      skyReticleMat.dispose();
      infoGeo.dispose();
      infoMat.dispose();
      infoTexture.dispose();
      miniGeo.dispose();
      miniMat.dispose();
      miniTexture.dispose();
      panelGeo.dispose();
      panelMat.dispose();
      panelTexture.dispose();
      cursorDot.geometry.dispose();
      (cursorDot.material as THREE.Material).dispose();
      skyWorldGroup.remove(skyVrLabelsRoot);
      scene.remove(vrRoot);
    },
  };
}
