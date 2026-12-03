/**
 * SolarSystemVr — Native Interactive Babylon.js WebXR Experience for the 3D Solar System Orrery.
 *
 * Designed for Meta Quest 2 / 3 / 3S / Pro & WebXR headsets:
 *  - Lazily initialized ONLY when entering VR (zero overhead on desktop/mobile).
 *  - Direct 3D WebXR laser pointer picking & hover reticle ring on every 3D planet & Sun.
 *  - Dedicated Floating 3D Holographic Planet Information Window (`AdvancedDynamicTexture.CreateForMesh`)
 *    with 6 interactive tabs (`INFO`, `ORBIT`, `PHYSICS`, `ATMO`, `MOONS`, `PROBES`),
 *    live VSOP87 telemetry, `FLY HERE`, and `CLOSE` buttons — identical richness to 2D inspector!
 *  - Floating 3D Spatial Observatory Control Deck with body quick-jump, Closer/Farther zoom,
 *    time warp presets, layer toggles, controller haptic pulses, Hand Tracking, and 6DoF flight.
 */

import {
  Color3,
  Mesh,
  MeshBuilder,
  Observer,
  PointerEventTypes,
  PointerInfo,
  Quaternion,
  Scene,
  StandardMaterial,
  Vector3,
  WebXRDefaultExperience,
  WebXRFeatureName,
  WebXRInputSource,
  WebXRState,
} from "@babylonjs/core";
import {
  AdvancedDynamicTexture,
  Button,
  Control,
  Rectangle,
  StackPanel,
  TextBlock,
} from "@babylonjs/gui";
import { PLANET_DATA } from "@/lib/astronomy/planetData";
import { DETAILED_PLANET_DATA } from "@/lib/astronomy/planetDetailedData";
import {
  SOLAR_TIME_PRESETS,
  type LivePlanetTelemetry,
  type SolarTimePresetId,
} from "@/lib/astronomy/solarSystemPhysics";
import type { PlanetId } from "@/lib/astronomy/types";

export interface SolarVrStateSnapshot {
  isPaused: boolean;
  timePresetId: SolarTimePresetId;
  showOrbits: boolean;
  showLabels: boolean;
  showComets: boolean;
  selectedPlanetId: PlanetId | null;
  simDateStr: string;
  telemetry: LivePlanetTelemetry | null;
}

export interface SolarVrCallbacks {
  onTogglePause: () => void;
  onTimePresetChange: (presetId: SolarTimePresetId) => void;
  onToggleOrbits: () => void;
  onToggleLabels: () => void;
  onToggleComets: () => void;
  onSelectBody: (id: PlanetId | null) => void;
  onResetOverview: () => void;
  onVrStateChange: (inVr: boolean) => void;
  getBodyWorldPose: (id: PlanetId | null) => { position: Vector3; radius: number } | null;
}

export interface SolarSystemVrHandle {
  enterVr: () => Promise<void>;
  exitVr: () => Promise<void>;
  isPresenting: () => boolean;
  focusBody: (id: PlanetId | null) => void;
  updateState: (state: SolarVrStateSnapshot) => void;
  dispose: () => void;
}

type InfoTabId = "overview" | "orbit" | "physics" | "atmosphere" | "moons" | "missions";

const INFO_TABS: { id: InfoTabId; label: string }[] = [
  { id: "overview", label: "INFO" },
  { id: "orbit", label: "ORBIT" },
  { id: "physics", label: "PHYS" },
  { id: "atmosphere", label: "ATMO" },
  { id: "moons", label: "MOONS" },
  { id: "missions", label: "PROBES" },
];

const VR_OVERVIEW_POSITION = new Vector3(0, 34, -84);
const VR_OVERVIEW_LOOK = new Vector3(0, 0, 0);

const OBSIDIAN_BG = "#040812F0";
const GOLD_SOFT = "#F6E4BC";
const CHIP_BG = "#0B1322E6";
const CHIP_ACTIVE_BG = "#46351AF2";
const EMERALD_BG = "#103527F0";
const ROSE_BG = "#3E1422F0";

function makeSpatialButton(
  name: string,
  text: string,
  widthPx: number,
  heightPx: number,
  onClick: () => void,
  onHover?: () => void,
): Button {
  const btn = Button.CreateSimpleButton(name, text);
  btn.width = `${widthPx}px`;
  btn.height = `${heightPx}px`;
  btn.color = "#EDF3F8";
  btn.background = CHIP_BG;
  btn.thickness = 2;
  btn.cornerRadius = 14;
  btn.fontSize = 20;
  btn.fontFamily = "monospace";
  btn.paddingLeft = "4px";
  btn.paddingRight = "4px";
  btn.onPointerEnterObservable.add(() => {
    btn.scaleX = 1.04;
    btn.scaleY = 1.04;
    onHover?.();
  });
  btn.onPointerOutObservable.add(() => {
    btn.scaleX = 1;
    btn.scaleY = 1;
  });
  btn.onPointerUpObservable.add(onClick);
  return btn;
}

function setButtonStyle(
  btn: Button,
  variant: "idle" | "gold" | "emerald" | "rose",
): void {
  if (variant === "gold") {
    btn.background = CHIP_ACTIVE_BG;
    btn.color = GOLD_SOFT;
  } else if (variant === "emerald") {
    btn.background = EMERALD_BG;
    btn.color = "#A7F3D0";
  } else if (variant === "rose") {
    btn.background = ROSE_BG;
    btn.color = "#FECDD3";
  } else {
    btn.background = CHIP_BG;
    btn.color = "#CBD5E1";
  }
}

export function createSolarSystemVrController(
  scene: Scene,
  callbacks: SolarVrCallbacks,
): SolarSystemVrHandle {
  let xrHelper: WebXRDefaultExperience | null = null;
  let presenting = false;
  let panelMesh: Mesh | null = null;
  let panelTexture: AdvancedDynamicTexture | null = null;
  let miniPillMesh: Mesh | null = null;
  let miniPillTexture: AdvancedDynamicTexture | null = null;
  let infoMesh: Mesh | null = null;
  let infoTexture: AdvancedDynamicTexture | null = null;
  let hoverRingMesh: Mesh | null = null;
  let panelVisible = true;
  let dragOrbitEnabled = true;
  let infoTab: InfoTabId = "overview";
  let hoveredPlanetId: PlanetId | null = null;
  let beforeRenderObs: Observer<Scene> | null = null;
  let xrPointerObs: Observer<PointerInfo> | null = null;
  let disposed = false;

  // Hand / Trigger Drag-to-Orbit + Smooth Pivot Zoom + Two-Hand Pinch-to-Zoom state
  let dragPointerId: number | null = null;
  let lastHandAz = 0;
  let lastHandEl = 0;
  let orbitYawApplied = 0;
  let dragVelYaw = 0;
  let dragVelEl = 0;
  let zoomTargetPos: Vector3 | null = null;
  const activePinchHands = new Map<number, Vector3>();
  let lastPinchSpan: number | null = null;

  const activeControllers = new Set<WebXRInputSource>();

  // Spatial deck live widgets
  let titleText: TextBlock | null = null;
  let telemetryText: TextBlock | null = null;
  let epochText: TextBlock | null = null;
  let pauseBtn: Button | null = null;
  let orbitsBtn: Button | null = null;
  let labelsBtn: Button | null = null;
  let cometsBtn: Button | null = null;
  let dragBtn: Button | null = null;
  const speedButtons = new Map<SolarTimePresetId, Button>();
  const bodyButtons = new Map<string, Button>();

  // Floating 3D Planet Info Window widgets
  let infoTitleText: TextBlock | null = null;
  let infoClassText: TextBlock | null = null;
  let infoBodyText: TextBlock | null = null;
  let infoStatsText: TextBlock | null = null;
  const infoTabButtons = new Map<InfoTabId, Button>();

  // Flight input axes updated from Quest thumbsticks
  const leftStick = { x: 0, y: 0 };
  const rightStick = { x: 0, y: 0 };

  let lastState: SolarVrStateSnapshot = {
    isPaused: false,
    timePresetId: "live",
    showOrbits: true,
    showLabels: true,
    showComets: true,
    selectedPlanetId: null,
    simDateStr: "",
    telemetry: null,
  };

  const pulseControllers = (intensity = 0.28, durationMs = 28) => {
    for (const ctrl of activeControllers) {
      const pulse = (
        ctrl.motionController as unknown as {
          pulse?: (val: number, dur: number) => Promise<boolean>;
        }
      )?.pulse;
      if (typeof pulse === "function") {
        void pulse.call(ctrl.motionController, intensity, durationMs).catch(() => {});
      }
    }
  };

  const renderInfoWindowContent = (state: SolarVrStateSnapshot) => {
    if (!infoMesh) return;
    const pid = state.selectedPlanetId;
    if (!presenting || !pid) {
      infoMesh.setEnabled(false);
      return;
    }

    const planet = DETAILED_PLANET_DATA[pid];
    if (!planet) {
      infoMesh.setEnabled(false);
      return;
    }

    infoMesh.setEnabled(true);
    if (infoTitleText) infoTitleText.text = planet.name.toUpperCase();
    if (infoClassText) infoClassText.text = planet.classification.toUpperCase();

    infoTabButtons.forEach((btn, id) => {
      setButtonStyle(btn, id === infoTab ? "gold" : "idle");
    });

    const live = state.telemetry;
    let headline = "";
    let details = "";

    if (infoTab === "overview") {
      headline = [
        `DISTANCE   ${live ? `${live.distanceAU.toFixed(4)} AU` : planet.orbitalStats.semiMajorAxisAU}`,
        `VELOCITY   ${live ? `${live.velocityKmS.toFixed(2)} km/s` : planet.orbitalStats.orbitalSpeedKmS}`,
        `RADIUS     ${planet.physicalStats.meanRadiusKm}   ·   TEMP  ${planet.physicalStats.avgTempC}`,
      ].join("\n");
      details = planet.overview;
    } else if (infoTab === "orbit") {
      headline = [
        `LIVE r(t)  ${live ? `${live.distanceAU.toFixed(5)} AU` : planet.orbitalStats.semiMajorAxisAU}`,
        `LIVE v(t)  ${live ? `${live.velocityKmS.toFixed(3)} km/s` : planet.orbitalStats.orbitalSpeedKmS}`,
        live
          ? `ECLIPTIC   ${live.eclipticLonDeg.toFixed(2)}° LON  /  ${live.eclipticLatDeg >= 0 ? "+" : ""}${live.eclipticLatDeg.toFixed(2)}° LAT`
          : `INCLINATION  ${planet.orbitalStats.inclinationDeg}`,
      ].join("\n");
      details = [
        `Semi-Major Axis : ${planet.orbitalStats.semiMajorAxisAU} (${planet.orbitalStats.semiMajorAxisKm})`,
        `Orbital Period  : ${planet.orbitalStats.orbitalPeriod}`,
        `Mean Velocity   : ${planet.orbitalStats.orbitalSpeedKmS}`,
        `Inclination     : ${planet.orbitalStats.inclinationDeg}`,
      ].join("\n");
    } else if (infoTab === "physics") {
      headline = [
        `MASS       ${planet.physicalStats.massKg}`,
        `GRAVITY    ${planet.physicalStats.surfaceGravity}`,
        `ESCAPE V   ${planet.physicalStats.escapeVelocity}`,
      ].join("\n");
      details = [
        `Mean Radius  : ${planet.physicalStats.meanRadiusKm}`,
        `Axial Tilt   : ${planet.physicalStats.axialTilt}`,
        `Mean Temp    : ${planet.physicalStats.avgTempC}`,
      ].join("\n");
    } else if (infoTab === "atmosphere") {
      headline = `SURFACE PRESSURE   ${planet.atmosphere.pressureBar}`;
      const compLines = planet.atmosphere.components
        .slice(0, 5)
        .map((c) => `• ${c.name}: ${c.percent}`)
        .join("\n");
      details = `${compLines}\n\n${planet.atmosphere.notes}`;
    } else if (infoTab === "moons") {
      headline = `KNOWN NATURAL SATELLITES   ${planet.moons.count}`;
      details =
        planet.moons.moonsList.length > 0
          ? planet.moons.moonsList
              .slice(0, 6)
              .map((m) => `• ${m.name}  (Ø ${m.diameterKm} · ${m.orbitalPeriodDays})`)
              .join("\n")
          : "No natural satellites in orbit around this world.";
    } else {
      headline = `SPACECRAFT EXPLORATION (${planet.missions.length} MISSIONS)`;
      details = planet.missions
        .slice(0, 4)
        .map((m) => `• ${m.name} (${m.agency} · ${m.year})\n  ${m.achievement}`)
        .join("\n");
    }

    if (infoStatsText) infoStatsText.text = headline;
    if (infoBodyText) infoBodyText.text = details;
  };

  const applyPanelState = (state: SolarVrStateSnapshot) => {
    lastState = state;
    if (panelTexture) {
      if (titleText) {
        titleText.text = hoveredPlanetId
          ? `LASER TARGET · ${hoveredPlanetId.toUpperCase()}  (PULL TRIGGER)`
          : state.selectedPlanetId
            ? `INSPECTING · ${state.selectedPlanetId.toUpperCase()}`
            : "BUMANTARA · HELIOCENTRIC VR";
      }
      if (telemetryText) {
        telemetryText.text = state.telemetry
          ? `${state.telemetry.distanceAU.toFixed(3)} AU  ·  ${state.telemetry.velocityKmS.toFixed(2)} km/s`
          : "Point laser at any planet + Trigger to open 3D Info Window";
      }
      if (epochText) {
        epochText.text = state.simDateStr || "LIVE UTC";
      }
      if (pauseBtn) {
        if (pauseBtn.textBlock) {
          pauseBtn.textBlock.text = state.isPaused ? "▶ RESUME" : "❚❚ PAUSE";
        }
        setButtonStyle(pauseBtn, state.isPaused ? "gold" : "idle");
      }
      if (orbitsBtn) setButtonStyle(orbitsBtn, state.showOrbits ? "gold" : "idle");
      if (labelsBtn) setButtonStyle(labelsBtn, state.showLabels ? "gold" : "idle");
      if (cometsBtn) setButtonStyle(cometsBtn, state.showComets ? "gold" : "idle");
      if (dragBtn) {
        if (dragBtn.textBlock) {
          dragBtn.textBlock.text = dragOrbitEnabled ? "DRAG: ON" : "DRAG: OFF";
        }
        setButtonStyle(dragBtn, dragOrbitEnabled ? "gold" : "idle");
      }

      speedButtons.forEach((btn, id) => {
        setButtonStyle(
          btn,
          id === state.timePresetId
            ? id === "live"
              ? "emerald"
              : "gold"
            : "idle",
        );
      });

      bodyButtons.forEach((btn, key) => {
        const isSelected =
          (key === "overview" && state.selectedPlanetId === null) ||
          key === state.selectedPlanetId;
        setButtonStyle(btn, isSelected ? "gold" : "idle");
      });
    }

    renderInfoWindowContent(state);
  };

  const placeVrRig = (pos: Vector3, lookAtTarget: Vector3) => {
    const xrCam = xrHelper?.baseExperience?.camera;
    if (!xrCam) return;
    dragPointerId = null;
    dragVelYaw = 0;
    dragVelEl = 0;
    zoomTargetPos = null;
    activePinchHands.clear();
    lastPinchSpan = null;
    xrCam.position.copyFrom(pos);
    const dir = lookAtTarget.subtract(pos);
    const yaw = Math.atan2(dir.x, dir.z);
    xrCam.rotationQuaternion = Quaternion.FromEulerAngles(0, yaw, 0);
    orbitYawApplied = yaw;
  };

  const focusBody = (id: PlanetId | null) => {
    if (!presenting) return;
    if (!id) {
      placeVrRig(VR_OVERVIEW_POSITION, VR_OVERVIEW_LOOK);
      return;
    }
    const pose = callbacks.getBodyWorldPose(id);
    if (!pose) return;
    const dist = Math.max(4.5, pose.radius * 3.8);
    const radialOut =
      pose.position.length() > 0.1
        ? pose.position.normalizeToNew()
        : new Vector3(0, 0, -1);
    const side = Vector3.Cross(Vector3.Up(), radialOut).normalize();
    const camPos = pose.position
      .add(side.scale(dist * 0.72))
      .add(radialOut.scale(-dist * 0.68))
      .add(new Vector3(0, dist * 0.22, 0));
    placeVrRig(camPos, pose.position);
  };

  const applyZoomRadiusFactor = (factor: number, smooth = true) => {
    const xrCam = xrHelper?.baseExperience?.camera;
    if (!xrCam || !presenting) return;
    const pivotPose = lastState.selectedPlanetId
      ? callbacks.getBodyWorldPose(lastState.selectedPlanetId)
      : null;
    const pivot = pivotPose ? pivotPose.position : VR_OVERVIEW_LOOK;
    const minDist = Math.max(2.6, (pivotPose?.radius ?? 2.2) * 1.95);
    const maxDist = 360;

    const basePos = smooth && zoomTargetPos ? zoomTargetPos : xrCam.position;
    const offset = basePos.subtract(pivot);
    const curDist = Math.max(0.5, offset.length());
    const nextDist = Math.max(minDist, Math.min(maxDist, curDist * factor));
    const dir = offset.scale(1 / curDist);
    const target = pivot.add(dir.scale(nextDist));

    if (smooth) {
      zoomTargetPos = target;
    } else {
      zoomTargetPos = null;
      xrCam.position.copyFrom(target);
    }
  };

  const nudgeZoomToPivot = (direction: 1 | -1) => {
    // +1 = Zoom IN (28% closer to focused planet or Sun); -1 = Zoom OUT (38% farther)
    applyZoomRadiusFactor(direction > 0 ? 0.72 : 1.38, true);
  };

  const buildHoverRing = () => {
    if (hoverRingMesh) return;
    const ring = MeshBuilder.CreateTorus(
      "vr_planet_hover_ring",
      { diameter: 2.6, thickness: 0.06, tessellation: 48 },
      scene,
    );
    const mat = new StandardMaterial("vr_hover_ring_mat", scene);
    mat.emissiveColor = new Color3(0.91, 0.78, 0.51);
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.disableLighting = true;
    mat.alpha = 0.88;
    ring.material = mat;
    ring.isPickable = false;
    ring.setEnabled(false);
    hoverRingMesh = ring;
  };

  const buildInfoWindow = () => {
    if (infoMesh || !xrHelper?.baseExperience?.camera) return;

    const plane = MeshBuilder.CreatePlane(
      "vr_planet_info_window",
      { width: 0.96, height: 0.92 },
      scene,
    );
    plane.parent = xrHelper.baseExperience.camera;
    plane.position = new Vector3(0.98, 0.04, 1.66);
    plane.rotation = new Vector3(0.06, -0.34, 0);
    plane.isPickable = true;
    plane.renderingGroupId = 2;
    plane.setEnabled(false);

    const adt = AdvancedDynamicTexture.CreateForMesh(plane, 960, 920, true);
    infoMesh = plane;
    infoTexture = adt;

    const root = new Rectangle("vr_info_root");
    root.width = "100%";
    root.height = "100%";
    root.cornerRadius = 32;
    root.thickness = 3;
    root.color = "#E8C68277";
    root.background = OBSIDIAN_BG;
    adt.addControl(root);

    const stack = new StackPanel("vr_info_stack");
    stack.isVertical = true;
    stack.width = "92%";
    stack.height = "92%";
    stack.spacing = 14;
    root.addControl(stack);

    // Header Row: Planet Name + Fly Here + Close
    const hdr = new StackPanel("vr_info_hdr");
    hdr.isVertical = false;
    hdr.height = "92px";
    hdr.width = "100%";
    stack.addControl(hdr);

    const nameCol = new StackPanel("vr_info_name_col");
    nameCol.isVertical = true;
    nameCol.width = "500px";
    hdr.addControl(nameCol);

    infoTitleText = new TextBlock("vr_info_title", "PLANET");
    infoTitleText.color = "#FFFFFF";
    infoTitleText.fontSize = 38;
    infoTitleText.fontFamily = "monospace";
    infoTitleText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    infoTitleText.height = "48px";
    nameCol.addControl(infoTitleText);

    infoClassText = new TextBlock("vr_info_class", "CLASSIFICATION");
    infoClassText.color = GOLD_SOFT;
    infoClassText.fontSize = 20;
    infoClassText.fontFamily = "monospace";
    infoClassText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    infoClassText.height = "32px";
    nameCol.addControl(infoClassText);

    const flyBtn = makeSpatialButton(
      "vr_info_fly",
      "FLY HERE",
      200,
      64,
      () => {
        pulseControllers(0.35, 35);
        focusBody(lastState.selectedPlanetId);
      },
      () => pulseControllers(0.12, 16),
    );
    setButtonStyle(flyBtn, "gold");
    hdr.addControl(flyBtn);

    const closeBtn = makeSpatialButton(
      "vr_info_close",
      "✕",
      88,
      64,
      () => {
        pulseControllers(0.25, 25);
        callbacks.onSelectBody(null);
      },
      () => pulseControllers(0.12, 16),
    );
    setButtonStyle(closeBtn, "rose");
    hdr.addControl(closeBtn);

    // 6 Interactive Tabs
    const tabRow = new StackPanel("vr_info_tabs");
    tabRow.isVertical = false;
    tabRow.height = "62px";
    tabRow.width = "100%";
    tabRow.spacing = 8;
    stack.addControl(tabRow);

    for (const tab of INFO_TABS) {
      const tb = makeSpatialButton(
        `vr_tab_${tab.id}`,
        tab.label,
        136,
        56,
        () => {
          pulseControllers(0.25, 24);
          infoTab = tab.id;
          renderInfoWindowContent(lastState);
        },
        () => pulseControllers(0.1, 14),
      );
      tb.fontSize = 18;
      infoTabButtons.set(tab.id, tb);
      tabRow.addControl(tb);
    }

    // Key Telemetry Card
    const statsCard = new Rectangle("vr_info_stats_card");
    statsCard.width = "100%";
    statsCard.height = "175px";
    statsCard.cornerRadius = 18;
    statsCard.thickness = 2;
    statsCard.color = "#E8C68244";
    statsCard.background = "#0D1729DD";
    stack.addControl(statsCard);

    infoStatsText = new TextBlock("vr_info_stats_text", "");
    infoStatsText.color = GOLD_SOFT;
    infoStatsText.fontSize = 23;
    infoStatsText.fontFamily = "monospace";
    infoStatsText.textWrapping = true;
    infoStatsText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    infoStatsText.textVerticalAlignment = Control.VERTICAL_ALIGNMENT_CENTER;
    infoStatsText.paddingLeft = "22px";
    infoStatsText.paddingRight = "22px";
    infoStatsText.lineSpacing = "8px";
    statsCard.addControl(infoStatsText);

    // Main Detail Content Box
    const bodyCard = new Rectangle("vr_info_body_card");
    bodyCard.width = "100%";
    bodyCard.height = "460px";
    bodyCard.cornerRadius = 18;
    bodyCard.thickness = 1;
    bodyCard.color = "#FFFFFF20";
    bodyCard.background = "#060B16CC";
    stack.addControl(bodyCard);

    infoBodyText = new TextBlock("vr_info_body_text", "");
    infoBodyText.color = "#E2E8F0";
    infoBodyText.fontSize = 23;
    infoBodyText.fontFamily = "sans-serif";
    infoBodyText.textWrapping = true;
    infoBodyText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    infoBodyText.textVerticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    infoBodyText.paddingTop = "22px";
    infoBodyText.paddingLeft = "24px";
    infoBodyText.paddingRight = "24px";
    infoBodyText.lineSpacing = "10px";
    bodyCard.addControl(infoBodyText);
  };

  const setDeckMinimized = (minimized: boolean) => {
    panelVisible = !minimized;
    if (panelMesh) panelMesh.setEnabled(presenting && panelVisible);
    if (miniPillMesh) miniPillMesh.setEnabled(presenting && !panelVisible);
  };

  const applyOrbitStep = (dYaw: number, dEl: number) => {
    const xrCam = xrHelper?.baseExperience?.camera;
    if (!xrCam || !presenting) return;
    const pivotPose = lastState.selectedPlanetId
      ? callbacks.getBodyWorldPose(lastState.selectedPlanetId)
      : null;
    const pivot = pivotPose ? pivotPose.position : VR_OVERVIEW_LOOK;

    const offset = xrCam.position.subtract(pivot);
    const radius = Math.max(3.5, offset.length());
    const curAz = Math.atan2(offset.x, offset.z);
    const curEl = Math.asin(Math.max(-0.92, Math.min(0.92, offset.y / radius)));

    const nextAz = curAz + dYaw;
    const nextEl = Math.max(-1.18, Math.min(1.18, curEl + dEl));
    const cosEl = Math.cos(nextEl);

    xrCam.position.set(
      pivot.x + radius * cosEl * Math.sin(nextAz),
      pivot.y + radius * Math.sin(nextEl),
      pivot.z + radius * cosEl * Math.cos(nextAz),
    );
    const yawRot = Quaternion.FromEulerAngles(0, dYaw, 0);
    xrCam.rotationQuaternion = yawRot.multiply(
      xrCam.rotationQuaternion ?? Quaternion.Identity(),
    );
    orbitYawApplied += dYaw;
  };

  const buildMiniPill = () => {
    if (miniPillMesh || !xrHelper?.baseExperience?.camera) return;

    const pill = MeshBuilder.CreatePlane(
      "vr_solar_mini_pill",
      { width: 0.72, height: 0.13 },
      scene,
    );
    pill.parent = xrHelper.baseExperience.camera;
    pill.position = new Vector3(0, -0.58, 1.56);
    pill.rotation = new Vector3(0.36, 0, 0);
    pill.isPickable = true;
    pill.renderingGroupId = 2;
    pill.setEnabled(false);

    const adt = AdvancedDynamicTexture.CreateForMesh(pill, 720, 130, true);
    miniPillMesh = pill;
    miniPillTexture = adt;

    const shell = new Rectangle("vr_mini_shell");
    shell.width = "100%";
    shell.height = "100%";
    shell.cornerRadius = 58;
    shell.thickness = 3;
    shell.color = "#E8C682AA";
    shell.background = OBSIDIAN_BG;
    adt.addControl(shell);

    const row = new StackPanel("vr_mini_row");
    row.isVertical = false;
    row.width = "96%";
    row.height = "84%";
    row.spacing = 12;
    shell.addControl(row);

    const miniZoomOut = makeSpatialButton(
      "vr_mini_zoom_out",
      "− ZOOM",
      172,
      92,
      () => {
        pulseControllers(0.22, 22);
        nudgeZoomToPivot(-1);
      },
      () => pulseControllers(0.12, 16),
    );
    miniZoomOut.cornerRadius = 44;
    miniZoomOut.fontSize = 24;

    const restoreBtn = makeSpatialButton(
      "vr_mini_restore_btn",
      "☰  CONTROLS",
      320,
      92,
      () => {
        pulseControllers(0.28, 26);
        setDeckMinimized(false);
      },
      () => pulseControllers(0.12, 16),
    );
    restoreBtn.cornerRadius = 44;
    restoreBtn.fontSize = 27;
    setButtonStyle(restoreBtn, "gold");

    const miniZoomIn = makeSpatialButton(
      "vr_mini_zoom_in",
      "+ ZOOM",
      172,
      92,
      () => {
        pulseControllers(0.22, 22);
        nudgeZoomToPivot(1);
      },
      () => pulseControllers(0.12, 16),
    );
    miniZoomIn.cornerRadius = 44;
    miniZoomIn.fontSize = 24;

    row.addControl(miniZoomOut);
    row.addControl(restoreBtn);
    row.addControl(miniZoomIn);
  };

  const buildSpatialDeck = () => {
    if (panelMesh || !xrHelper?.baseExperience?.camera) return;

    const plane = MeshBuilder.CreatePlane(
      "vr_solar_spatial_deck",
      { width: 1.58, height: 0.74 },
      scene,
    );
    plane.parent = xrHelper.baseExperience.camera;
    plane.position = new Vector3(0, -0.55, 1.72);
    plane.rotation = new Vector3(0.42, 0, 0);
    plane.isPickable = true;
    plane.renderingGroupId = 2;

    const adt = AdvancedDynamicTexture.CreateForMesh(plane, 1580, 740, true);
    panelMesh = plane;
    panelTexture = adt;

    const root = new Rectangle("vr_deck_frame");
    root.width = "100%";
    root.height = "100%";
    root.cornerRadius = 34;
    root.thickness = 3;
    root.color = "#E8C68266";
    root.background = OBSIDIAN_BG;
    adt.addControl(root);

    const stack = new StackPanel("vr_deck_stack");
    stack.isVertical = true;
    stack.width = "95%";
    stack.height = "92%";
    stack.spacing = 14;
    root.addControl(stack);

    // Row 0: Telemetry Header
    const headerRow = new StackPanel("vr_header_row");
    headerRow.isVertical = false;
    headerRow.height = "84px";
    headerRow.width = "100%";
    stack.addControl(headerRow);

    const titleCol = new StackPanel("vr_title_col");
    titleCol.isVertical = true;
    titleCol.width = "840px";
    titleCol.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    headerRow.addControl(titleCol);

    titleText = new TextBlock("vr_title_text", "BUMANTARA · HELIOCENTRIC VR");
    titleText.color = GOLD_SOFT;
    titleText.fontSize = 30;
    titleText.fontFamily = "monospace";
    titleText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    titleText.height = "42px";
    titleCol.addControl(titleText);

    telemetryText = new TextBlock(
      "vr_telemetry_text",
      "Point laser at any planet + Trigger to open 3D Info Window",
    );
    telemetryText.color = "#CBD5E1";
    telemetryText.fontSize = 21;
    telemetryText.fontFamily = "monospace";
    telemetryText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    telemetryText.height = "34px";
    titleCol.addControl(telemetryText);

    const rightHeader = new StackPanel("vr_right_header");
    rightHeader.isVertical = false;
    rightHeader.width = "640px";
    rightHeader.spacing = 10;
    rightHeader.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    headerRow.addControl(rightHeader);

    epochText = new TextBlock("vr_epoch_text", "LIVE UTC");
    epochText.color = "#94A3B8";
    epochText.fontSize = 19;
    epochText.fontFamily = "monospace";
    epochText.width = "270px";
    epochText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    rightHeader.addControl(epochText);

    const minimizeBtn = makeSpatialButton(
      "vr_minimize_btn",
      "— MINIMIZE",
      180,
      62,
      () => {
        pulseControllers(0.22, 22);
        setDeckMinimized(true);
      },
      () => pulseControllers(0.12, 16),
    );
    rightHeader.addControl(minimizeBtn);

    const exitBtn = makeSpatialButton(
      "vr_exit_btn",
      "EXIT VR",
      155,
      62,
      () => {
        pulseControllers(0.3, 30);
        void exitVr();
      },
      () => pulseControllers(0.12, 16),
    );
    setButtonStyle(exitBtn, "rose");
    rightHeader.addControl(exitBtn);

    // Row 1: Celestial Bodies Click-to-Inspect & Fly-To Bar
    const bodyRow = new StackPanel("vr_body_row");
    bodyRow.isVertical = false;
    bodyRow.height = "72px";
    bodyRow.width = "100%";
    bodyRow.spacing = 8;
    stack.addControl(bodyRow);

    const bodyItems: { key: string; label: string; id: PlanetId | null }[] = [
      { key: "overview", label: "ALL", id: null },
      { key: "sun", label: "SUN", id: "sun" },
      ...PLANET_DATA.map((p) => ({
        key: p.id,
        label: p.name.slice(0, 4).toUpperCase(),
        id: p.id,
      })),
    ];

    for (const item of bodyItems) {
      const b = makeSpatialButton(
        `vr_body_${item.key}`,
        item.label,
        138,
        64,
        () => {
          pulseControllers(0.32, 32);
          if (item.id === null) {
            callbacks.onResetOverview();
            focusBody(null);
          } else {
            infoTab = "overview";
            callbacks.onSelectBody(item.id);
            focusBody(item.id);
          }
        },
        () => pulseControllers(0.1, 14),
      );
      bodyButtons.set(item.key, b);
      bodyRow.addControl(b);
    }

    // Row 2: Time Transport & Speed Presets
    const timeRow = new StackPanel("vr_time_row");
    timeRow.isVertical = false;
    timeRow.height = "72px";
    timeRow.width = "100%";
    timeRow.spacing = 10;
    stack.addControl(timeRow);

    pauseBtn = makeSpatialButton(
      "vr_pause_btn",
      "❚❚ PAUSE",
      210,
      64,
      () => {
        pulseControllers(0.28, 28);
        callbacks.onTogglePause();
      },
      () => pulseControllers(0.1, 14),
    );
    timeRow.addControl(pauseBtn);

    const vrSpeedPresets = SOLAR_TIME_PRESETS.slice(0, 6);
    for (const preset of vrSpeedPresets) {
      const sb = makeSpatialButton(
        `vr_speed_${preset.id}`,
        preset.label.toUpperCase(),
        198,
        64,
        () => {
          pulseControllers(0.28, 28);
          callbacks.onTimePresetChange(preset.id);
        },
        () => pulseControllers(0.1, 14),
      );
      speedButtons.set(preset.id, sb);
      timeRow.addControl(sb);
    }

    // Row 3: Layer Toggles + Spatial Zoom + Hide Deck
    const layerRow = new StackPanel("vr_layer_row");
    layerRow.isVertical = false;
    layerRow.height = "72px";
    layerRow.width = "100%";
    layerRow.spacing = 10;
    stack.addControl(layerRow);

    orbitsBtn = makeSpatialButton(
      "vr_orbits_btn",
      "ORBITS",
      200,
      64,
      () => {
        pulseControllers(0.25, 25);
        callbacks.onToggleOrbits();
      },
      () => pulseControllers(0.1, 14),
    );
    labelsBtn = makeSpatialButton(
      "vr_labels_btn",
      "LABELS",
      200,
      64,
      () => {
        pulseControllers(0.25, 25);
        callbacks.onToggleLabels();
      },
      () => pulseControllers(0.1, 14),
    );
    cometsBtn = makeSpatialButton(
      "vr_comets_btn",
      "COMETS",
      200,
      64,
      () => {
        pulseControllers(0.25, 25);
        callbacks.onToggleComets();
      },
      () => pulseControllers(0.1, 14),
    );
    const zoomInBtn = makeSpatialButton(
      "vr_zoom_in",
      "+ ZOOM IN",
      195,
      64,
      () => {
        pulseControllers(0.22, 22);
        nudgeZoomToPivot(1);
      },
      () => pulseControllers(0.1, 14),
    );
    const zoomOutBtn = makeSpatialButton(
      "vr_zoom_out",
      "− ZOOM OUT",
      195,
      64,
      () => {
        pulseControllers(0.22, 22);
        nudgeZoomToPivot(-1);
      },
      () => pulseControllers(0.1, 14),
    );
    const recenterBtn = makeSpatialButton(
      "vr_recenter_btn",
      "RESET",
      175,
      64,
      () => {
        pulseControllers(0.3, 30);
        callbacks.onResetOverview();
        focusBody(null);
      },
      () => pulseControllers(0.1, 14),
    );
    dragBtn = makeSpatialButton(
      "vr_drag_btn",
      "DRAG: ON",
      220,
      64,
      () => {
        pulseControllers(0.22, 22);
        dragOrbitEnabled = !dragOrbitEnabled;
        if (!dragOrbitEnabled) {
          dragPointerId = null;
          dragVelYaw = 0;
          dragVelEl = 0;
        }
        applyPanelState(lastState);
      },
      () => pulseControllers(0.1, 14),
    );
    layerRow.addControl(orbitsBtn);
    layerRow.addControl(labelsBtn);
    layerRow.addControl(cometsBtn);
    layerRow.addControl(zoomInBtn);
    layerRow.addControl(zoomOutBtn);
    layerRow.addControl(recenterBtn);
    layerRow.addControl(dragBtn);

    const hint = new TextBlock(
      "vr_hint",
      "1-HAND DRAG: ORBIT  ·  2-HAND PINCH OR −/+ ZOOM: ZOOM  ·  TAP PLANET: 3D INFO  ·  — MINIMIZE: COLLAPSE",
    );
    hint.color = "#94A3B8";
    hint.fontSize = 16;
    hint.fontFamily = "monospace";
    hint.height = "34px";
    stack.addControl(hint);

    applyPanelState(lastState);
  };

  const attachXrPointerPicking = () => {
    if (xrPointerObs) return;
    xrPointerObs = scene.onPointerObservable.add((info) => {
      if (!presenting) return;
      const picked = info.pickInfo?.pickedMesh;
      const isUiHit =
        picked === panelMesh || picked === infoMesh || picked === miniPillMesh;
      const meta = picked?.metadata as { planetId?: PlanetId; type?: string } | undefined;
      const hitPlanetId: PlanetId | null =
        !isUiHit ? (meta?.planetId ?? (meta?.type === "sun" ? "sun" : null)) : null;
      const ptrId = (info.event as PointerEvent | undefined)?.pointerId ?? 0;
      const ray = info.pickInfo?.ray;
      const rayDir = ray?.direction;
      const xrCam = xrHelper?.baseExperience?.camera;
      const handRelPos =
        ray?.origin && xrCam ? ray.origin.subtract(xrCam.position) : null;

      if (info.type === PointerEventTypes.POINTERUP) {
        activePinchHands.delete(ptrId);
        if (activePinchHands.size < 2) {
          lastPinchSpan = null;
        }
        if (dragPointerId === ptrId) {
          dragPointerId = null;
        }
        return;
      }

      if (info.type === PointerEventTypes.POINTERMOVE) {
        // Two-hand pinch/spread zoom in empty space (works with Hand Tracking & dual controllers)
        if (activePinchHands.has(ptrId) && handRelPos && dragOrbitEnabled) {
          activePinchHands.set(ptrId, handRelPos);
          if (activePinchHands.size >= 2) {
            const pts = Array.from(activePinchHands.values());
            const span = Math.max(0.06, Vector3.Distance(pts[0], pts[1]));
            if (lastPinchSpan !== null) {
              const ratio = lastPinchSpan / span;
              if (Math.abs(ratio - 1) > 0.004) {
                const clampedRatio = Math.max(0.84, Math.min(1.18, ratio));
                applyZoomRadiusFactor(clampedRatio, false);
              }
            }
            lastPinchSpan = span;
            dragPointerId = null;
            dragVelYaw = 0;
            dragVelEl = 0;
            return;
          }
        }

        if (dragPointerId === ptrId && dragOrbitEnabled && rayDir) {
          zoomTargetPos = null;
          const dir = rayDir.normalizeToNew();
          const curHandAz = Math.atan2(dir.x, dir.z) - orbitYawApplied;
          const curHandEl = Math.asin(Math.max(-0.98, Math.min(0.98, dir.y)));

          let dAz = curHandAz - lastHandAz;
          if (dAz > Math.PI) dAz -= Math.PI * 2;
          if (dAz < -Math.PI) dAz += Math.PI * 2;
          const dEl = curHandEl - lastHandEl;

          lastHandAz = curHandAz;
          lastHandEl = curHandEl;

          // Clamp per-frame spike and apply feedback-free 1:1 hand-grab orbit
          const clampedAz = Math.max(-0.22, Math.min(0.22, dAz));
          const clampedEl = Math.max(-0.18, Math.min(0.18, dEl));
          const orbitYaw = -clampedAz * 1.45;
          const orbitEl = -clampedEl * 1.25;

          if (Math.abs(orbitYaw) > 0.0004 || Math.abs(orbitEl) > 0.0004) {
            applyOrbitStep(orbitYaw, orbitEl);
            const dt = Math.max(0.008, Math.min(0.05, scene.getEngine().getDeltaTime() / 1000));
            dragVelYaw = Math.max(-2.6, Math.min(2.6, orbitYaw / dt));
            dragVelEl = Math.max(-1.8, Math.min(1.8, orbitEl / dt));
          }
          return;
        }

        if (hitPlanetId !== hoveredPlanetId) {
          hoveredPlanetId = hitPlanetId;
          if (hitPlanetId) pulseControllers(0.14, 18);
          applyPanelState(lastState);
        }
        return;
      }

      if (info.type === PointerEventTypes.POINTERDOWN) {
        if (hitPlanetId) {
          pulseControllers(0.4, 40);
          infoTab = "overview";
          callbacks.onSelectBody(hitPlanetId);
          // Open Info Window immediately without forcing disorienting instant teleport (user can tap FLY HERE)
          applyPanelState({ ...lastState, selectedPlanetId: hitPlanetId });
          return;
        }

        if (!isUiHit && dragOrbitEnabled && rayDir) {
          if (handRelPos) {
            activePinchHands.set(ptrId, handRelPos);
            if (activePinchHands.size >= 2) {
              const pts = Array.from(activePinchHands.values());
              lastPinchSpan = Math.max(0.06, Vector3.Distance(pts[0], pts[1]));
              dragPointerId = null;
              dragVelYaw = 0;
              dragVelEl = 0;
              pulseControllers(0.18, 20);
              return;
            }
          }
          const dir = rayDir.normalizeToNew();
          dragPointerId = ptrId;
          lastHandAz = Math.atan2(dir.x, dir.z) - orbitYawApplied;
          lastHandEl = Math.asin(Math.max(-0.98, Math.min(0.98, dir.y)));
          dragVelYaw = 0;
          dragVelEl = 0;
          pulseControllers(0.12, 16);
        }
      }
    });
  };

  const attachControllerInputs = (xr: WebXRDefaultExperience) => {
    xr.input.onControllerAddedObservable.add((controller) => {
      activeControllers.add(controller);
      controller.onMotionControllerInitObservable.add((motion) => {
        const handedness = motion.handedness;
        const stick = motion.getComponent("xr-standard-thumbstick");
        if (stick) {
          stick.onAxisValueChangedObservable.add((axes) => {
            const dx = Math.abs(axes.x) > 0.14 ? axes.x : 0;
            const dy = Math.abs(axes.y) > 0.14 ? axes.y : 0;
            if (handedness === "left") {
              leftStick.x = dx;
              leftStick.y = dy;
            } else {
              rightStick.x = dx;
              rightStick.y = dy;
            }
          });
        }

        const toggleBtn =
          motion.getComponent("b-button") ||
          motion.getComponent("y-button") ||
          motion.getComponent("xr-standard-squeeze");
        if (toggleBtn) {
          toggleBtn.onButtonStateChangedObservable.add((comp) => {
            if (comp.changes.pressed && comp.pressed && presenting) {
              pulseControllers(0.2, 22);
              setDeckMinimized(panelVisible);
            }
          });
        }
      });
    });

    xr.input.onControllerRemovedObservable.add((controller) => {
      activeControllers.delete(controller);
    });
  };

  const ensureXrInitialized = async (): Promise<WebXRDefaultExperience> => {
    if (xrHelper) return xrHelper;

    const xr = await WebXRDefaultExperience.CreateAsync(scene, {
      disableTeleportation: true,
      disableDefaultUI: true,
      optionalFeatures: true,
    });

    try {
      xr.baseExperience.featuresManager.enableFeature(
        WebXRFeatureName.HAND_TRACKING,
        "latest",
        {
          xrInput: xr.input,
        },
      );
    } catch {
      // Headsets without hand-tracking support continue cleanly with controllers
    }

    attachControllerInputs(xr);
    attachXrPointerPicking();
    buildHoverRing();

    xr.baseExperience.onStateChangedObservable.add((state) => {
      const isNowInVr = state === WebXRState.IN_XR;
      presenting = isNowInVr;
      callbacks.onVrStateChange(isNowInVr);

      if (isNowInVr) {
        buildSpatialDeck();
        buildMiniPill();
        buildInfoWindow();
        dragPointerId = null;
        dragVelYaw = 0;
        dragVelEl = 0;
        orbitYawApplied = 0;
        setDeckMinimized(false);
        focusBody(lastState.selectedPlanetId);
        applyPanelState(lastState);
      } else {
        hoveredPlanetId = null;
        dragPointerId = null;
        dragVelYaw = 0;
        dragVelEl = 0;
        zoomTargetPos = null;
        activePinchHands.clear();
        lastPinchSpan = null;
        leftStick.x = 0;
        leftStick.y = 0;
        rightStick.x = 0;
        rightStick.y = 0;
        if (panelMesh) panelMesh.setEnabled(false);
        if (miniPillMesh) miniPillMesh.setEnabled(false);
        if (infoMesh) infoMesh.setEnabled(false);
        if (hoverRingMesh) hoverRingMesh.setEnabled(false);
      }
    });

    beforeRenderObs = scene.onBeforeRenderObservable.add(() => {
      if (!presenting) return;
      const xrCam = xr.baseExperience.camera;
      const dt = Math.min(scene.getEngine().getDeltaTime() / 1000, 0.05);

      // Update glowing 3D target ring around hovered or selected planet
      if (hoverRingMesh) {
        const ringBody = hoveredPlanetId ?? lastState.selectedPlanetId;
        const pose = ringBody ? callbacks.getBodyWorldPose(ringBody) : null;
        if (pose) {
          hoverRingMesh.setEnabled(true);
          hoverRingMesh.position.copyFrom(pose.position);
          const scale = Math.max(0.8, pose.radius * 1.18);
          hoverRingMesh.scaling.set(scale, scale, scale);
          hoverRingMesh.lookAt(xrCam.position);
        } else {
          hoverRingMesh.setEnabled(false);
        }
      }

      if (dt <= 0) return;

      // Smooth pivot zoom glide when tapping + ZOOM IN / - ZOOM OUT
      if (zoomTargetPos) {
        const lerpAlpha = 1 - Math.exp(-10 * dt);
        Vector3.LerpToRef(xrCam.position, zoomTargetPos, lerpAlpha, xrCam.position);
        if (Vector3.DistanceSquared(xrCam.position, zoomTargetPos) < 0.02) {
          xrCam.position.copyFrom(zoomTargetPos);
          zoomTargetPos = null;
        }
      }

      // Inertial glide after releasing a hand/trigger drag orbit
      if (dragPointerId === null && (Math.abs(dragVelYaw) > 0.005 || Math.abs(dragVelEl) > 0.005)) {
        applyOrbitStep(dragVelYaw * dt, dragVelEl * dt);
        const decay = Math.exp(-5.5 * dt);
        dragVelYaw *= decay;
        dragVelEl *= decay;
        if (Math.abs(dragVelYaw) < 0.005) dragVelYaw = 0;
        if (Math.abs(dragVelEl) < 0.005) dragVelEl = 0;
      }

      const distScale = Math.max(8, Math.min(60, xrCam.position.length() * 0.42));
      if (leftStick.x !== 0 || leftStick.y !== 0) {
        zoomTargetPos = null;
        const forward = xrCam.getForwardRay(1).direction;
        const right = Vector3.Cross(Vector3.Up(), forward).normalize();
        const move = forward
          .scale(-leftStick.y * distScale * dt)
          .add(right.scale(leftStick.x * distScale * dt));
        xrCam.position.addInPlace(move);
      }

      if (rightStick.y !== 0) {
        xrCam.position.y += -rightStick.y * distScale * 0.65 * dt;
      }
      if (rightStick.x !== 0) {
        const stickYaw = rightStick.x * 1.45 * dt;
        const rot = Quaternion.FromEulerAngles(0, stickYaw, 0);
        xrCam.rotationQuaternion = rot.multiply(
          xrCam.rotationQuaternion ?? Quaternion.Identity(),
        );
        orbitYawApplied += stickYaw;
      }
    });

    xrHelper = xr;
    return xr;
  };

  const enterVr = async () => {
    if (disposed) return;
    const xr = await ensureXrInitialized();
    if (disposed) return;
    try {
      await xr.baseExperience.enterXRAsync("immersive-vr", "local-floor");
    } catch {
      await xr.baseExperience.enterXRAsync("immersive-vr", "local");
    }
  };

  const exitVr = async () => {
    if (!xrHelper || !presenting) return;
    await xrHelper.baseExperience.exitXRAsync();
  };

  return {
    enterVr,
    exitVr,
    isPresenting: () => presenting,
    focusBody,
    updateState: applyPanelState,
    dispose: () => {
      disposed = true;
      if (beforeRenderObs) {
        scene.onBeforeRenderObservable.remove(beforeRenderObs);
        beforeRenderObs = null;
      }
      if (xrPointerObs) {
        scene.onPointerObservable.remove(xrPointerObs);
        xrPointerObs = null;
      }
      activeControllers.clear();
      hoverRingMesh?.dispose();
      hoverRingMesh = null;
      infoTexture?.dispose();
      infoTexture = null;
      infoMesh?.dispose();
      infoMesh = null;
      miniPillTexture?.dispose();
      miniPillTexture = null;
      miniPillMesh?.dispose();
      miniPillMesh = null;
      panelTexture?.dispose();
      panelTexture = null;
      panelMesh?.dispose();
      panelMesh = null;
      xrHelper?.dispose();
      xrHelper = null;
    },
  };
}
