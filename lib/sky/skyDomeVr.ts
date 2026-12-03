/**
 * SkyDomeVr — Native Three.js WebXR 360° Planetarium Controller for Meta Quest / Oculus.
 *
 * Strictly zero overhead outside VR (`vrRoot.visible = false` when not presenting):
 *  - Stereoscopic `immersive-vr` WebXR via `renderer.xr.setSession(...)`.
 *  - Dual Quest Controller Laser Rays + optional Hand Tracking pinch selection.
 *  - Floating Smoked-Obsidian & Champagne-Gold 3D Spatial Control Deck below the horizon
 *    (toggle layers, time travel, warp, live, recenter deck, exit VR, inspect sky objects).
 *  - 3D Spatial Labels Layer (horizon compass N/NE/E/SE/S/SW/W/NW + Sun, Moon, Planets,
 *    and Constellation names rendered directly inside Three.js 3D space so both VR eyes
 *    see crisp floating typography).
 */

import * as THREE from "three";
import {
  hitTestSpatialButtons,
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
  showComets: boolean;
  showSatellites: boolean;
  bodyLabels: SkyVrLabelItem[];
  constellationLabels: SkyVrLabelItem[];
}

export interface SkyVrCallbacks {
  onToggle: (key:
    | "lines"
    | "names"
    | "art"
    | "milkyway"
    | "atmosphere"
    | "ground"
    | "bodies"
    | "comets"
    | "satellites",
  ) => void;
  onStepHours: (deltaHours: number) => void;
  onCycleWarp: () => void;
  onJumpTonight: () => void;
  onJumpLive: () => void;
  onPickRayDirection?: (azDeg: number, altDeg: number) => string | null;
  onVrStateChange: (inVr: boolean) => void;
}

export interface SkyDomeVrHandle {
  enterVr: () => Promise<void>;
  exitVr: () => Promise<void>;
  isPresenting: () => boolean;
  syncState: (snapshot: SkyVrStateSnapshot) => void;
  updateFrame: () => { azDeg: number; altDeg: number } | null;
  dispose: () => void;
}

const PANEL_CANVAS_W = 1520;
const PANEL_CANVAS_H = 680;
const PANEL_WORLD_W = 1.56;
const PANEL_WORLD_H = 0.70;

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
  callbacks: SkyVrCallbacks,
): SkyDomeVrHandle {
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local-floor");

  let activeSession: XRSession | null = null;
  let presenting = false;
  let panelVisible = true;
  let hoveredButtonId: string | null = null;
  let inspectedLabel = "Point laser at sky + trigger to identify objects";
  let lastGazeAz = 0;
  let lastGazeAlt = 15;
  let lastPanelRedrawMs = 0;
  let panelDirty = true;
  let disposed = false;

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
    showComets: true,
    showSatellites: true,
    bodyLabels: [],
    constellationLabels: [],
  };

  // Master container hidden whenever NOT in VR -> 0 draw calls on desktop/mobile
  const vrRoot = new THREE.Group();
  vrRoot.name = "sky_vr_root";
  vrRoot.visible = false;
  scene.add(vrRoot);

  // ── 1. Horizon Compass 3D Sprites ─────────────────────────────────────────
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
    sp.position.copy(skyAzAltToVec3(c.az, 2.2, 130));
    cardinalGroup.add(sp);
  }
  vrRoot.add(cardinalGroup);

  // Dynamic 3D Labels (Planets / Sun / Moon + Constellations)
  const dynamicLabelsGroup = new THREE.Group();
  vrRoot.add(dynamicLabelsGroup);

  const rebuildDynamicLabels = () => {
    disposeSpriteGroup(dynamicLabelsGroup);
    if (!presenting) return;

    if (state.showBodies) {
      for (const item of state.bodyLabels) {
        if (state.showGround && item.altDeg < -2) continue;
        const sp = createTextSprite(item.label.toUpperCase(), item.color, 40, item.scale ?? 5.6);
        sp.position.copy(skyAzAltToVec3(item.azDeg, item.altDeg + 2.4, 150));
        dynamicLabelsGroup.add(sp);
      }
    }

    if (state.showNames) {
      for (const item of state.constellationLabels) {
        if (state.showGround && item.altDeg < 3) continue;
        const sp = createTextSprite(item.label, "rgba(219, 234, 254, 0.88)", 32, 4.4);
        sp.position.copy(skyAzAltToVec3(item.azDeg, item.altDeg, 165));
        dynamicLabelsGroup.add(sp);
      }
    }
  };

  // ── 2. Floating 3D Spatial Control Deck ───────────────────────────────────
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

  // Glowing laser cursor dot on the 3D panel
  const cursorDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.011, 20),
    new THREE.MeshBasicMaterial({
      color: 0xf6e4bc,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.95,
    }),
  );
  cursorDot.visible = false;
  cursorDot.renderOrder = 45;
  vrRoot.add(cursorDot);

  const placePanelInFrontOfGaze = (azDeg: number) => {
    const pos = skyAzAltToVec3(azDeg, -24, 1.88);
    // Keep comfortable standing eye-height offset (`local-floor` eyes sit ~1.55m high)
    const xrCam = renderer.xr.getCamera();
    const eyePos = new THREE.Vector3();
    xrCam.getWorldPosition(eyePos);
    panelMesh.position.set(eyePos.x + pos.x, eyePos.y + pos.y, eyePos.z + pos.z);
    panelMesh.lookAt(eyePos.x, eyePos.y - 0.12, eyePos.z);
  };

  let currentButtons: SpatialButtonRect[] = [];

  const buildButtonLayout = (): SpatialButtonRect[] => {
    const btns: SpatialButtonRect[] = [];

    // Header Exit VR button (top-right)
    btns.push({
      id: "exit_vr",
      label: "EXIT VR",
      u0: 0.84,
      v0: 0.05,
      u1: 0.965,
      v1: 0.19,
      active: true,
      accent: "rose",
    });

    // Row 1: 9 Layer Toggles
    const layers: { id: string; label: string; active: boolean; accent?: "gold" | "emerald" }[] = [
      { id: "layer:lines", label: "LINES", active: state.showConstellations, accent: "gold" },
      { id: "layer:names", label: "NAMES", active: state.showNames, accent: "gold" },
      { id: "layer:art", label: "ART", active: state.showArt, accent: "gold" },
      { id: "layer:milkyway", label: "MILKY WAY", active: state.showMilkyWay, accent: "gold" },
      { id: "layer:atmosphere", label: "ATMOS", active: state.showAtmosphere, accent: "gold" },
      { id: "layer:ground", label: "GROUND", active: state.showGround, accent: "gold" },
      { id: "layer:bodies", label: "PLANETS", active: state.showBodies, accent: "gold" },
      { id: "layer:comets", label: "COMETS", active: state.showComets, accent: "gold" },
      { id: "layer:satellites", label: "SATS", active: state.showSatellites, accent: "emerald" },
    ];

    const marginX = 0.035;
    const gapX = 0.011;
    const totalW = 1 - marginX * 2;
    const colW = (totalW - gapX * (layers.length - 1)) / layers.length;
    layers.forEach((l, idx) => {
      const u0 = marginX + idx * (colW + gapX);
      btns.push({
        id: l.id,
        label: l.label,
        u0,
        v0: 0.34,
        u1: u0 + colW,
        v1: 0.54,
        active: l.active,
        accent: l.accent ?? "gold",
      });
    });

    // Row 2: Time Controls + Deck Controls
    const warpLabel =
      state.warpSpeed === 0
        ? "PLAY"
        : state.warpSpeed === 1
          ? "10M/S"
          : state.warpSpeed === 6
            ? "1H/S"
            : "6H/S";

    const actions: { id: string; label: string; active?: boolean; accent?: "gold" | "emerald" | "neutral" }[] = [
      { id: "time:-1h", label: "−1 HOUR" },
      { id: "time:warp", label: warpLabel, active: state.warpSpeed !== 0, accent: "gold" },
      { id: "time:+1h", label: "+1 HOUR" },
      { id: "time:tonight", label: "21:00 TONIGHT", accent: "gold" },
      { id: "time:live", label: "LIVE NOW", active: state.isLive, accent: "emerald" },
      { id: "deck:hide", label: "HIDE DECK (GRIP)" },
    ];
    const actColW = (totalW - gapX * (actions.length - 1)) / actions.length;
    actions.forEach((a, idx) => {
      const u0 = marginX + idx * (actColW + gapX);
      btns.push({
        id: a.id,
        label: a.label,
        u0,
        v0: 0.62,
        u1: u0 + actColW,
        v1: 0.81,
        active: a.active,
        accent: a.accent ?? "neutral",
      });
    });

    return btns;
  };

  const drawSpatialPanel = () => {
    if (!panelCtx) return;
    currentButtons = buildButtonLayout();

    const w = PANEL_CANVAS_W;
    const h = PANEL_CANVAS_H;
    panelCtx.clearRect(0, 0, w, h);

    // Smoked Obsidian rounded console plate
    const r = 34;
    panelCtx.beginPath();
    panelCtx.roundRect(4, 4, w - 8, h - 8, r);
    panelCtx.fillStyle = "rgba(4, 9, 18, 0.90)";
    panelCtx.fill();
    panelCtx.lineWidth = 3;
    panelCtx.strokeStyle = "rgba(232, 198, 130, 0.42)";
    panelCtx.stroke();

    // Champagne-gold top accent hairline
    const grad = panelCtx.createLinearGradient(56, 0, 320, 0);
    grad.addColorStop(0, "#e8c682");
    grad.addColorStop(1, "rgba(232, 198, 130, 0)");
    panelCtx.fillStyle = grad;
    panelCtx.fillRect(56, 4, 260, 4);

    // Header Title + Location + Clock + Gaze Telemetry
    panelCtx.textAlign = "left";
    panelCtx.textBaseline = "alphabetic";
    panelCtx.font = "600 30px ui-monospace, SFMono-Regular, Menlo, monospace";
    panelCtx.fillStyle = "#f6e4bc";
    panelCtx.fillText(`BUMANTARA SKY VR  ·  ${state.locationName.toUpperCase()}`, 54, 72);

    panelCtx.font = "500 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    panelCtx.fillStyle = "#cbd5e1";
    const gazeStr = `AZ ${Math.round(lastGazeAz)}°  ·  EL ${lastGazeAlt >= 0 ? "+" : ""}${Math.round(lastGazeAlt)}°`;
    panelCtx.fillText(`${state.clockLabel}   |   ${gazeStr}`, 54, 114);

    // Inspected Object Strip
    panelCtx.fillStyle = "rgba(232, 198, 130, 0.09)";
    panelCtx.beginPath();
    panelCtx.roundRect(54, 146, w - 108, 56, 14);
    panelCtx.fill();
    panelCtx.strokeStyle = "rgba(232, 198, 130, 0.25)";
    panelCtx.lineWidth = 1.5;
    panelCtx.stroke();
    panelCtx.font = "500 21px ui-monospace, SFMono-Regular, Menlo, monospace";
    panelCtx.fillStyle = "#f8e8c6";
    panelCtx.fillText(inspectedLabel, 76, 182);

    // Draw interactive buttons
    for (const btn of currentButtons) {
      const bx = btn.u0 * w;
      const by = btn.v0 * h;
      const bw = (btn.u1 - btn.u0) * w;
      const bh = (btn.v1 - btn.v0) * h;
      const isHovered = hoveredButtonId === btn.id;

      panelCtx.beginPath();
      panelCtx.roundRect(bx, by, bw, bh, 16);

      if (btn.accent === "rose") {
        panelCtx.fillStyle = isHovered ? "rgba(225, 29, 72, 0.45)" : "rgba(136, 19, 55, 0.45)";
        panelCtx.strokeStyle = isHovered ? "#fda4af" : "rgba(251, 113, 133, 0.65)";
      } else if (btn.active && btn.accent === "emerald") {
        panelCtx.fillStyle = isHovered ? "rgba(16, 185, 129, 0.34)" : "rgba(16, 185, 129, 0.22)";
        panelCtx.strokeStyle = "#34d399";
      } else if (btn.active) {
        panelCtx.fillStyle = isHovered ? "rgba(232, 198, 130, 0.36)" : "rgba(232, 198, 130, 0.22)";
        panelCtx.strokeStyle = "#e8c682";
      } else {
        panelCtx.fillStyle = isHovered ? "rgba(148, 163, 184, 0.22)" : "rgba(15, 23, 42, 0.72)";
        panelCtx.strokeStyle = isHovered ? "rgba(232, 198, 130, 0.65)" : "rgba(203, 213, 225, 0.24)";
      }
      panelCtx.fill();
      panelCtx.lineWidth = isHovered ? 3 : 2;
      panelCtx.stroke();

      panelCtx.font = "600 21px ui-monospace, SFMono-Regular, Menlo, monospace";
      panelCtx.textAlign = "center";
      panelCtx.textBaseline = "middle";
      panelCtx.fillStyle =
        btn.accent === "rose"
          ? "#fecdd3"
          : btn.active && btn.accent === "emerald"
            ? "#a7f3d0"
            : btn.active
              ? "#f6e4bc"
              : "#e2e8f0";
      panelCtx.fillText(btn.label, bx + bw / 2, by + bh / 2);
    }

    // Bottom hint
    panelCtx.textAlign = "center";
    panelCtx.textBaseline = "middle";
    panelCtx.font = "500 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    panelCtx.fillStyle = "#94a3b8";
    panelCtx.fillText(
      "AIM LASER + TRIGGER TO SELECT  ·  SQUEEZE GRIP TO RECENTER OR TOGGLE CONSOLE",
      w / 2,
      h - 46,
    );

    panelTexture.needsUpdate = true;
    panelDirty = false;
  };

  // ── 3. Dual Quest Controllers + Hand Tracking Pinch Raycasting ────────────
  const raycaster = new THREE.Raycaster();
  const tempMatrix = new THREE.Matrix4();
  const tempOrigin = new THREE.Vector3();
  const tempDir = new THREE.Vector3();

  const handleAction = (buttonId: string) => {
    if (buttonId === "exit_vr") {
      void exitVr();
      return;
    }
    if (buttonId === "deck:hide") {
      panelVisible = false;
      panelMesh.visible = false;
      cursorDot.visible = false;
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
        | "comets"
        | "satellites";
      callbacks.onToggle(k);
      return;
    }
    if (buttonId === "time:-1h") callbacks.onStepHours(-1);
    else if (buttonId === "time:+1h") callbacks.onStepHours(1);
    else if (buttonId === "time:warp") callbacks.onCycleWarp();
    else if (buttonId === "time:tonight") callbacks.onJumpTonight();
    else if (buttonId === "time:live") callbacks.onJumpLive();
  };

  const castControllerRay = (ctrl: THREE.Object3D): { hitButton: SpatialButtonRect | null; hitPoint: THREE.Vector3 | null; skyDir: THREE.Vector3 } => {
    tempMatrix.identity().extractRotation(ctrl.matrixWorld);
    tempOrigin.setFromMatrixPosition(ctrl.matrixWorld);
    tempDir.set(0, 0, -1).applyMatrix4(tempMatrix).normalize();

    if (panelVisible && panelMesh.visible) {
      raycaster.set(tempOrigin, tempDir);
      const hits = raycaster.intersectObject(panelMesh, false);
      if (hits.length > 0 && hits[0].uv) {
        const hitBtn = hitTestSpatialButtons(hits[0].uv.x, hits[0].uv.y, currentButtons);
        return { hitButton: hitBtn, hitPoint: hits[0].point.clone(), skyDir: tempDir.clone() };
      }
    }
    return { hitButton: null, hitPoint: null, skyDir: tempDir.clone() };
  };

  const controllers: THREE.Object3D[] = [];
  const laserLines: THREE.Line[] = [];

  for (let i = 0; i < 2; i++) {
    const ctrl = renderer.xr.getController(i);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -4.5),
    ]);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0xe8c682,
      transparent: true,
      opacity: 0.72,
    });
    const line = new THREE.Line(lineGeo, lineMat);
    ctrl.add(line);
    vrRoot.add(ctrl);
    controllers.push(ctrl);
    laserLines.push(line);

    const onSelectStart = () => {
      if (!presenting) return;
      const { hitButton, skyDir } = castControllerRay(ctrl);
      if (hitButton) {
        handleAction(hitButton.id);
        return;
      }
      if (callbacks.onPickRayDirection) {
        const { azDeg, altDeg } = skyVec3ToAzAlt(skyDir);
        const found = callbacks.onPickRayDirection(azDeg, altDeg);
        if (found) {
          inspectedLabel = found;
          panelDirty = true;
        }
      }
    };

    const onSqueezeStart = () => {
      if (!presenting) return;
      if (!panelVisible) {
        panelVisible = true;
        panelMesh.visible = true;
        placePanelInFrontOfGaze(lastGazeAz);
      } else {
        placePanelInFrontOfGaze(lastGazeAz);
      }
    };

    ctrl.addEventListener("selectstart", onSelectStart);
    ctrl.addEventListener("squeezestart", onSqueezeStart);

    // Optional Quest Hand Tracking joint group (pinch emits selectstart on controller too)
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
      vrRoot.visible = false;
      cursorDot.visible = false;
      disposeSpriteGroup(dynamicLabelsGroup);
      callbacks.onVrStateChange(false);
    };
    session.addEventListener("end", onEnded);

    await renderer.xr.setSession(session);
    presenting = true;
    panelVisible = true;
    panelMesh.visible = true;
    vrRoot.visible = true;
    rebuildDynamicLabels();
    panelDirty = true;
    drawSpatialPanel();
    callbacks.onVrStateChange(true);

    // Position the spatial console right below the initial horizon once first XR frame settles
    window.setTimeout(() => {
      if (presenting) placePanelInFrontOfGaze(lastGazeAz);
    }, 120);
  };

  const updateFrame = (): { azDeg: number; altDeg: number } | null => {
    if (!presenting) return null;

    // Derive exact topocentric azimuth & elevation from stereoscopic headset gaze
    const xrCam = renderer.xr.getCamera();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(xrCam.quaternion);
    const gaze = skyVec3ToAzAlt(forward);
    lastGazeAz = gaze.azDeg;
    lastGazeAlt = gaze.altDeg;

    // Laser hover test on spatial deck
    let nextHover: string | null = null;
    let cursorPt: THREE.Vector3 | null = null;
    for (const ctrl of controllers) {
      const { hitButton, hitPoint } = castControllerRay(ctrl);
      if (hitPoint) {
        cursorPt = hitPoint;
        if (hitButton) {
          nextHover = hitButton.id;
          break;
        }
      }
    }

    if (cursorPt) {
      cursorDot.visible = true;
      cursorDot.position.copy(cursorPt);
      cursorDot.quaternion.copy(panelMesh.quaternion);
    } else {
      cursorDot.visible = false;
    }

    if (nextHover !== hoveredButtonId) {
      hoveredButtonId = nextHover;
      panelDirty = true;
    }

    const now = performance.now();
    if (panelDirty || now - lastPanelRedrawMs > 450) {
      lastPanelRedrawMs = now;
      drawSpatialPanel();
    }

    return gaze;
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
      disposeSpriteGroup(cardinalGroup);
      disposeSpriteGroup(dynamicLabelsGroup);
      for (const l of laserLines) {
        l.geometry.dispose();
        (l.material as THREE.Material).dispose();
      }
      panelGeo.dispose();
      panelMat.dispose();
      panelTexture.dispose();
      cursorDot.geometry.dispose();
      (cursorDot.material as THREE.Material).dispose();
      scene.remove(vrRoot);
    },
  };
}
