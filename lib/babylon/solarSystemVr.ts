/**
 * SolarSystemVr — Native Babylon.js WebXR Experience for the 3D Solar System Orrery.
 *
 * Designed for Meta Quest 2 / 3 / 3S / Pro & WebXR headsets:
 *  - Lazily created ONLY when the user enters VR (zero overhead on desktop/mobile).
 *  - Enables stereoscopic WebXR (`immersive-vr`), dual controller laser pointers,
 *    optional Quest Hand Tracking, and smooth 6DoF thumbstick cosmic flight.
 *  - Mounts a floating 3D Spatial Observatory Control Deck (`AdvancedDynamicTexture.CreateForMesh`)
 *    styled in Quiet Prestige Smoked Obsidian & Champagne Gold for planet fly-to,
 *    time warp, layer toggles, live VSOP87 telemetry, and clean VR exit.
 */

import {
  Mesh,
  MeshBuilder,
  Observer,
  Quaternion,
  Scene,
  Vector3,
  WebXRDefaultExperience,
  WebXRFeatureName,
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

const VR_OVERVIEW_POSITION = new Vector3(0, 34, -84);
const VR_OVERVIEW_LOOK = new Vector3(0, 0, 0);

const OBSIDIAN_BG = "#040812EE";
const GOLD_ACCENT = "#E8C682";
const GOLD_SOFT = "#F6E4BC";
const CHIP_BG = "#0B1322DD";
const CHIP_ACTIVE_BG = "#3E3019EE";
const EMERALD_BG = "#103527EE";
const EMERALD_BORDER = "#34D399";
const ROSE_BG = "#3A1420EE";
const ROSE_BORDER = "#FB7185";

function makeSpatialButton(
  name: string,
  text: string,
  widthPx: number,
  heightPx: number,
  onClick: () => void,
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
    btn.alpha = 1;
    btn.scaleX = 1.03;
    btn.scaleY = 1.03;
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
  let panelVisible = true;
  let beforeRenderObs: Observer<Scene> | null = null;
  let disposed = false;

  // Spatial deck live widgets
  let titleText: TextBlock | null = null;
  let telemetryText: TextBlock | null = null;
  let epochText: TextBlock | null = null;
  let pauseBtn: Button | null = null;
  let orbitsBtn: Button | null = null;
  let labelsBtn: Button | null = null;
  let cometsBtn: Button | null = null;
  const speedButtons = new Map<SolarTimePresetId, Button>();
  const bodyButtons = new Map<string, Button>();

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

  const applyPanelState = (state: SolarVrStateSnapshot) => {
    lastState = state;
    if (!panelTexture) return;

    if (titleText) {
      titleText.text = state.selectedPlanetId
        ? `TARGET · ${state.selectedPlanetId.toUpperCase()}`
        : "BUMANTARA · HELIOCENTRIC VR";
    }
    if (telemetryText) {
      telemetryText.text = state.telemetry
        ? `${state.telemetry.distanceAU.toFixed(3)} AU  ·  ${state.telemetry.velocityKmS.toFixed(2)} km/s`
        : "VSOP87 · J2000 Ecliptic · Thumbsticks to Fly";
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
  };

  const placeVrRig = (pos: Vector3, lookAtTarget: Vector3) => {
    const xrCam = xrHelper?.baseExperience?.camera;
    if (!xrCam) return;
    xrCam.position.copyFrom(pos);
    const dir = lookAtTarget.subtract(pos);
    const yaw = Math.atan2(dir.x, dir.z);
    xrCam.rotationQuaternion = Quaternion.FromEulerAngles(0, yaw, 0);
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
    // Offset slightly sunward-diagonal & elevated so planet fills view comfortably without nausea
    const radialOut = pose.position.length() > 0.1
      ? pose.position.normalizeToNew()
      : new Vector3(0, 0, -1);
    const side = Vector3.Cross(Vector3.Up(), radialOut).normalize();
    const camPos = pose.position
      .add(side.scale(dist * 0.72))
      .add(radialOut.scale(-dist * 0.68))
      .add(new Vector3(0, dist * 0.22, 0));
    placeVrRig(camPos, pose.position);
  };

  const buildSpatialDeck = () => {
    if (panelMesh || !xrHelper?.baseExperience?.camera) return;

    const plane = MeshBuilder.CreatePlane(
      "vr_solar_spatial_deck",
      { width: 1.56, height: 0.72 },
      scene,
    );
    plane.parent = xrHelper.baseExperience.camera;
    plane.position = new Vector3(0, -0.54, 1.72);
    plane.rotation = new Vector3(0.42, 0, 0);
    plane.isPickable = true;
    plane.renderingGroupId = 2;

    const adt = AdvancedDynamicTexture.CreateForMesh(plane, 1560, 720, true);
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
    titleCol.width = "960px";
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
      "VSOP87 · J2000 Ecliptic · Thumbsticks to Fly",
    );
    telemetryText.color = "#CBD5E1";
    telemetryText.fontSize = 21;
    telemetryText.fontFamily = "monospace";
    telemetryText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
    telemetryText.height = "34px";
    titleCol.addControl(telemetryText);

    const rightHeader = new StackPanel("vr_right_header");
    rightHeader.isVertical = false;
    rightHeader.width = "500px";
    rightHeader.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    headerRow.addControl(rightHeader);

    epochText = new TextBlock("vr_epoch_text", "LIVE UTC");
    epochText.color = "#94A3B8";
    epochText.fontSize = 20;
    epochText.fontFamily = "monospace";
    epochText.width = "320px";
    epochText.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_RIGHT;
    rightHeader.addControl(epochText);

    const exitBtn = makeSpatialButton("vr_exit_btn", "EXIT VR", 160, 62, () => {
      void exitVr();
    });
    exitBtn.color = "#FECDD3";
    exitBtn.background = ROSE_BG;
    exitBtn.thickness = 2;
    rightHeader.addControl(exitBtn);

    // Row 1: Celestial Bodies Fly-To Bar (Overview + Sun + 8 Planets)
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
      const b = makeSpatialButton(`vr_body_${item.key}`, item.label, 136, 64, () => {
        if (item.id === null) {
          callbacks.onResetOverview();
          focusBody(null);
        } else {
          callbacks.onSelectBody(item.id);
          focusBody(item.id);
        }
      });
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

    pauseBtn = makeSpatialButton("vr_pause_btn", "❚❚ PAUSE", 210, 64, () => {
      callbacks.onTogglePause();
    });
    timeRow.addControl(pauseBtn);

    const vrSpeedPresets = SOLAR_TIME_PRESETS.slice(0, 6);
    for (const preset of vrSpeedPresets) {
      const sb = makeSpatialButton(
        `vr_speed_${preset.id}`,
        preset.label.toUpperCase(),
        196,
        64,
        () => {
          callbacks.onTimePresetChange(preset.id);
        },
      );
      speedButtons.set(preset.id, sb);
      timeRow.addControl(sb);
    }

    // Row 3: Layer Toggles + Hide Deck
    const layerRow = new StackPanel("vr_layer_row");
    layerRow.isVertical = false;
    layerRow.height = "72px";
    layerRow.width = "100%";
    layerRow.spacing = 12;
    stack.addControl(layerRow);

    orbitsBtn = makeSpatialButton("vr_orbits_btn", "ORBITS", 260, 64, () => {
      callbacks.onToggleOrbits();
    });
    labelsBtn = makeSpatialButton("vr_labels_btn", "LABELS", 260, 64, () => {
      callbacks.onToggleLabels();
    });
    cometsBtn = makeSpatialButton("vr_comets_btn", "COMETS", 260, 64, () => {
      callbacks.onToggleComets();
    });
    const recenterBtn = makeSpatialButton("vr_recenter_btn", "RESET VIEW", 280, 64, () => {
      callbacks.onResetOverview();
      focusBody(null);
    });
    const hideBtn = makeSpatialButton("vr_hide_btn", "HIDE DECK (B/Y)", 320, 64, () => {
      panelVisible = false;
      if (panelMesh) panelMesh.setEnabled(false);
    });
    layerRow.addControl(orbitsBtn);
    layerRow.addControl(labelsBtn);
    layerRow.addControl(cometsBtn);
    layerRow.addControl(recenterBtn);
    layerRow.addControl(hideBtn);

    // Subtle footer hint
    const hint = new TextBlock(
      "vr_hint",
      "POINT LASER AT ANY PLANET + TRIGGER TO INSPECT  ·  LEFT STICK: FLY  ·  RIGHT STICK: ELEVATION & TURN  ·  B/Y BUTTON: TOGGLE DECK",
    );
    hint.color = "#94A3B8";
    hint.fontSize = 16;
    hint.fontFamily = "monospace";
    hint.height = "34px";
    stack.addControl(hint);

    // Apply initial border hues
    exitBtn.color = "#FECDD3";
    void EMERALD_BORDER;
    void ROSE_BORDER;
    void GOLD_ACCENT;

    applyPanelState(lastState);
  };

  const attachControllerInputs = (xr: WebXRDefaultExperience) => {
    xr.input.onControllerAddedObservable.add((controller) => {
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

        // B / Y / Grip button toggles floating 3D Spatial Deck cleanly
        const toggleBtn =
          motion.getComponent("b-button") ||
          motion.getComponent("y-button") ||
          motion.getComponent("xr-standard-squeeze");
        if (toggleBtn) {
          toggleBtn.onButtonStateChangedObservable.add((comp) => {
            if (comp.changes.pressed && comp.pressed && presenting) {
              panelVisible = !panelVisible;
              if (panelMesh) panelMesh.setEnabled(panelVisible);
            }
          });
        }
      });
    });
  };

  const ensureXrInitialized = async (): Promise<WebXRDefaultExperience> => {
    if (xrHelper) return xrHelper;

    const xr = await WebXRDefaultExperience.CreateAsync(scene, {
      disableTeleportation: true,
      disableDefaultUI: true,
      optionalFeatures: true,
    });

    // Enable optional Quest Hand Tracking without breaking controller-only headsets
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

    xr.baseExperience.onStateChangedObservable.add((state) => {
      const isNowInVr = state === WebXRState.IN_XR;
      presenting = isNowInVr;
      callbacks.onVrStateChange(isNowInVr);

      if (isNowInVr) {
        buildSpatialDeck();
        panelVisible = true;
        if (panelMesh) panelMesh.setEnabled(true);
        focusBody(lastState.selectedPlanetId);
        applyPanelState(lastState);
      } else {
        leftStick.x = 0;
        leftStick.y = 0;
        rightStick.x = 0;
        rightStick.y = 0;
        if (panelMesh) panelMesh.setEnabled(false);
      }
    });

    // Smooth 6DoF thumbstick cosmic flight while in VR
    beforeRenderObs = scene.onBeforeRenderObservable.add(() => {
      if (!presenting) return;
      const xrCam = xr.baseExperience.camera;
      const dt = Math.min(scene.getEngine().getDeltaTime() / 1000, 0.05);
      if (dt <= 0) return;

      const distScale = Math.max(8, Math.min(60, xrCam.position.length() * 0.42));
      if (leftStick.x !== 0 || leftStick.y !== 0) {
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
        const rot = Quaternion.FromEulerAngles(0, rightStick.x * 1.45 * dt, 0);
        xrCam.rotationQuaternion = rot.multiply(
          xrCam.rotationQuaternion ?? Quaternion.Identity(),
        );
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
      panelTexture?.dispose();
      panelTexture = null;
      panelMesh?.dispose();
      panelMesh = null;
      xrHelper?.dispose();
      xrHelper = null;
    },
  };
}
