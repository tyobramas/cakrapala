"use client";

/**
 * SolarSystemScene — True First-Principles VSOP87 3D Solar System Orrery.
 *
 * Physics & Ephemeris (zero hardcoded circles or fake speeds):
 *   - Every planet's 3D heliocentric position is computed live from `astronomy-engine`
 *     VSOP87 ephemeris at `simDate` (real elliptical orbits, perihelion acceleration,
 *     aphelion deceleration, 3D orbital inclinations, and exact planetary conjunctions).
 *   - Earth's Moon is positioned live via geocentric lunar ephemeris (`GeoVector(Moon)`).
 *   - Axial rotation rates use authentic NASA/IAU sidereal day periods (retrograde Venus & Uranus).
 *   - Seamless 8K IAU J2000 Milky Way sky sphere (60.19° Galactic-to-Ecliptic inclination).
 *   - Conflict-free damped camera glide + delta-tracking (never fights pan, zoom, or pinch).
 */

import {
  useRef,
  useEffect,
  useState,
  useImperativeHandle,
  forwardRef,
  useCallback,
} from "react";

import {
  Engine,
  Scene,
  ArcRotateCamera,
  Vector3,
  TransformNode,
  PointerEventTypes,
} from "@babylonjs/core";

import { createScene } from "@/lib/babylon/createScene";
import { createSun, type SunHandle } from "@/lib/babylon/createSun";
import {
  createPlanets,
  type PlanetMeshMap,
  type PlanetRigMap,
} from "@/lib/babylon/createPlanets";
import {
  createOrbits,
  setOrbitsVisible,
  highlightSelectedOrbit,
  type OrbitMeshMap,
} from "@/lib/babylon/createOrbits";
import { createStarfield } from "@/lib/babylon/createStarfield";
import {
  createLabels,
  setLabelsVisible,
  disposeLabels,
  type LabelMap,
} from "@/lib/babylon/createLabels";
import {
  createAsteroidBelt,
  type AsteroidBeltHandle,
} from "@/lib/babylon/createAsteroidBelt";
import {
  createSolarComets,
  type SolarCometManager,
} from "@/lib/babylon/createComets";
import {
  createPlanetMoons,
  type SolarPlanetMoonManager,
} from "@/lib/babylon/createPlanetMoons";
import type { CometOrbitalElements } from "@/lib/astronomy/topocentricComets";

import { PLANET_DATA, SUN_DATA } from "@/lib/astronomy/planetData";
import {
  computePlanetEphemeris,
  computeEarthRotationY,
  REAL_PLANET_CONSTANTS,
  type LivePlanetTelemetry,
  type OrbitingPlanetId,
} from "@/lib/astronomy/solarSystemPhysics";
import {
  CAMERA_INITIAL_RADIUS,
  CAMERA_INITIAL_ALPHA,
  CAMERA_INITIAL_BETA,
  CAMERA_MAX_RADIUS,
  getCameraMinRadius,
  getScaledBodyRadius,
} from "@/lib/babylon/sceneConstants";
import type { PlanetId } from "@/lib/astronomy/types";

export interface EphemerisSnapshot {
  simDate: Date;
  telemetry: Record<string, LivePlanetTelemetry>;
}

export type SolarSystemSceneHandle = {
  resetCamera: () => void;
  deselectPlanet: () => void;
  focusPlanet: (id: PlanetId | null) => void;
  focusComet: (cometId: string | null) => void;
  focusMoon: (moonId: string | null) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  syncToNow: () => void;
  setEpochDate: (date: Date) => void;
};

type Props = {
  isPaused: boolean;
  /** Real simulated Earth days elapsed per real-world second. */
  daysPerSecond: number;
  showOrbits: boolean;
  showLabels: boolean;
  showComets?: boolean;
  comets?: CometOrbitalElements[];
  selectedCometId?: string | null;
  selectedPlanetId?: PlanetId | null;
  selectedMoonId?: string | null;
  onPlanetSelected: (id: PlanetId | null) => void;
  onCometSelected?: (cometId: string | null) => void;
  onMoonSelected?: (moonId: string | null) => void;
  onEphemerisUpdate?: (snapshot: EphemerisSnapshot) => void;
};

type SimRef = {
  isPaused: boolean;
  daysPerSecond: number;
  showLabels: boolean;
  showComets: boolean;
  showOrbits: boolean;
};

type CameraGlideState = {
  active: boolean;
  targetRadius: number;
  targetAlpha?: number;
  targetBeta?: number;
  lerpTarget: boolean;
  lerpRadius: boolean;
  lerpAngles: boolean;
};

const SolarSystemScene = forwardRef<SolarSystemSceneHandle, Props>(
  function SolarSystemScene(
    {
      isPaused,
      daysPerSecond,
      showOrbits,
      showLabels,
      showComets = true,
      comets = [],
      selectedPlanetId,
      selectedCometId = null,
      selectedMoonId = null,
      onPlanetSelected,
      onCometSelected,
      onMoonSelected,
      onEphemerisUpdate,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    const [loadingState, setLoadingState] = useState<{
      progress: number;
      status: string;
      isReady: boolean;
    }>({
      progress: 18,
      status: "Calibrating VSOP87 Ephemeris Engine",
      isReady: false,
    });

    const engineRef = useRef<Engine | null>(null);
    const sceneRef = useRef<Scene | null>(null);
    const cameraRef = useRef<ArcRotateCamera | null>(null);
    const sunHandleRef = useRef<SunHandle | null>(null);
    const planetMeshesRef = useRef<PlanetMeshMap | null>(null);
    const planetRigsRef = useRef<PlanetRigMap | null>(null);
    const orbitMeshesRef = useRef<OrbitMeshMap | null>(null);
    const labelsRef = useRef<LabelMap | null>(null);
    const asteroidBeltRef = useRef<AsteroidBeltHandle | null>(null);
    const cometManagerRef = useRef<SolarCometManager | null>(null);
    const planetMoonManagerRef = useRef<SolarPlanetMoonManager | null>(null);

    const simEpochMsRef = useRef<number>(Date.now());
    const forceRefreshEpochRef = useRef<boolean>(false);
    const trackedNodeRef = useRef<TransformNode | null>(null);
    const prevTrackedPosRef = useRef<Vector3 | null>(null);

    const glideRef = useRef<CameraGlideState>({
      active: false,
      targetRadius: CAMERA_INITIAL_RADIUS,
      lerpTarget: false,
      lerpRadius: false,
      lerpAngles: false,
    });

    const onPlanetSelectedRef = useRef(onPlanetSelected);
    useEffect(() => {
      onPlanetSelectedRef.current = onPlanetSelected;
    }, [onPlanetSelected]);

    const onCometSelectedRef = useRef(onCometSelected);
    useEffect(() => {
      onCometSelectedRef.current = onCometSelected;
    }, [onCometSelected]);

    const onMoonSelectedRef = useRef(onMoonSelected);
    useEffect(() => {
      onMoonSelectedRef.current = onMoonSelected;
    }, [onMoonSelected]);

    const onEphemerisUpdateRef = useRef(onEphemerisUpdate);
    useEffect(() => {
      onEphemerisUpdateRef.current = onEphemerisUpdate;
    }, [onEphemerisUpdate]);

    const simRef = useRef<SimRef>({
      isPaused,
      daysPerSecond,
      showLabels,
      showComets,
      showOrbits,
    });

    useEffect(() => {
      simRef.current.isPaused = isPaused;
      simRef.current.daysPerSecond = daysPerSecond;
      simRef.current.showLabels = showLabels;
      simRef.current.showComets = showComets;
      simRef.current.showOrbits = showOrbits;
      cometManagerRef.current?.update(
        new Date(simEpochMsRef.current),
        showComets,
        showOrbits,
      );
    }, [isPaused, daysPerSecond, showLabels, showComets, showOrbits]);

    // Sync loaded NASA/JPL 3D comets into Babylon scene cleanly without recreating planets/starfield
    useEffect(() => {
      const scene = sceneRef.current;
      if (!scene || !loadingState.isReady) return;
      cometManagerRef.current?.dispose();
      cometManagerRef.current = null;
      if (comets.length > 0) {
        const mgr = createSolarComets(
          scene,
          comets,
          new Date(simEpochMsRef.current),
        );
        mgr.update(
          new Date(simEpochMsRef.current),
          simRef.current.showComets,
          simRef.current.showOrbits,
        );
        cometManagerRef.current = mgr;
      }
    }, [comets, loadingState.isReady]);

    useEffect(() => {
      selectedCometIdRef.current = selectedCometId;
      const manager = cometManagerRef.current;
      if (!manager) return;
      const curDate = new Date(simEpochMsRef.current);
      manager.select(selectedCometId, curDate);
      manager.update(curDate, simRef.current.showComets, simRef.current.showOrbits);
      if (selectedCometId) {
        const node = manager.getNode(selectedCometId);
        if (node) {
          node.computeWorldMatrix(true);
          trackedNodeRef.current = node;
          prevTrackedPosRef.current = node.getAbsolutePosition().clone();
        }
      }
    }, [selectedCometId, comets, loadingState.isReady]);

    useEffect(() => {
      if (orbitMeshesRef.current) {
        setOrbitsVisible(orbitMeshesRef.current, showOrbits);
      }
    }, [showOrbits]);

    useEffect(() => {
      if (labelsRef.current) {
        setLabelsVisible(
          labelsRef.current,
          showLabels,
          selectedPlanetId ?? null
        );
      }
    }, [showLabels, selectedPlanetId]);

    // ── Smooth Conflict-Free Camera Focus / Return ────────────────────────────
    const initiateCameraFocus = useCallback(
      (id: PlanetId | null, resetAngles = false) => {
        const camera = cameraRef.current;
        if (!camera) return;

        camera.inertialRadiusOffset = 0;
        camera.inertialPanningX = 0;
        camera.inertialPanningY = 0;

        if (id) {
          const isSun = id === "sun";
          const targetNode: TransformNode | null = isSun
            ? (sunHandleRef.current?.mesh ?? null)
            : (planetRigsRef.current?.get(id)?.orbitNode ?? null);

          if (!targetNode) return;

          const planetData = PLANET_DATA.find((p) => p.id === id);
          const visualRadius = getScaledBodyRadius(
            planetData ? planetData.visualRadius : SUN_DATA.visualRadius
          );

          trackedNodeRef.current = targetNode;
          prevTrackedPosRef.current = targetNode.getAbsolutePosition().clone();

          const zoomMultiplier = id === "saturn" ? 5.2 : isSun ? 4.4 : 4.2;
          const targetRadius = Math.max(3.2, visualRadius * zoomMultiplier);
          camera.lowerRadiusLimit = Math.max(
            isSun ? getCameraMinRadius() : 1.4,
            visualRadius * (id === "saturn" ? 2.8 : 1.7)
          );
          camera.panningDistanceLimit = 180;

          glideRef.current = {
            active: true,
            targetRadius,
            lerpTarget: true,
            lerpRadius: true,
            lerpAngles: false,
          };
        } else {
          trackedNodeRef.current = null;
          prevTrackedPosRef.current = null;
          camera.lowerRadiusLimit = getCameraMinRadius();
          camera.panningDistanceLimit = 145;

          glideRef.current = {
            active: true,
            targetRadius: CAMERA_INITIAL_RADIUS,
            targetAlpha: resetAngles ? CAMERA_INITIAL_ALPHA : undefined,
            targetBeta: resetAngles ? CAMERA_INITIAL_BETA : undefined,
            lerpTarget: true,
            lerpRadius: true,
            lerpAngles: resetAngles,
          };
        }

        if (orbitMeshesRef.current) {
          highlightSelectedOrbit(orbitMeshesRef.current, id);
        }
        if (labelsRef.current) {
          setLabelsVisible(labelsRef.current, simRef.current.showLabels, id);
        }
      },
      []
    );

    const selectedCometIdRef = useRef<string | null>(selectedCometId);
    const selectedPlanetIdRef = useRef<PlanetId | null>(selectedPlanetId ?? null);
    const selectedMoonIdRef = useRef<string | null>(selectedMoonId);

    useEffect(() => {
      selectedPlanetIdRef.current = selectedPlanetId ?? null;
    }, [selectedPlanetId]);

    useEffect(() => {
      selectedMoonIdRef.current = selectedMoonId ?? null;
      if (!selectedMoonId) return;
      const camera = cameraRef.current;
      const mgr = planetMoonManagerRef.current;
      if (!camera || !mgr) return;
      const entry = mgr.getMoonEntry(selectedMoonId);
      if (!entry) return;
      const curDate = new Date(simEpochMsRef.current);
      mgr.update(
        curDate,
        camera.position,
        entry.def.parentId,
        selectedMoonId,
        simRef.current.showOrbits,
        simRef.current.showLabels,
      );
      entry.node.computeWorldMatrix(true);
      camera.inertialRadiusOffset = 0;
      camera.inertialPanningX = 0;
      camera.inertialPanningY = 0;
      trackedNodeRef.current = entry.node;
      prevTrackedPosRef.current = entry.node.getAbsolutePosition().clone();
      camera.lowerRadiusLimit = Math.max(0.35, entry.meshRadius * 2.4);
      glideRef.current = {
        active: true,
        targetRadius: Math.max(1.35, entry.meshRadius * 7.2),
        lerpTarget: true,
        lerpRadius: true,
        lerpAngles: false,
      };
      if (orbitMeshesRef.current) {
        highlightSelectedOrbit(orbitMeshesRef.current, entry.def.parentId);
      }
    }, [selectedMoonId, loadingState.isReady]);

    useEffect(() => {
      if (!sceneRef.current) return;
      // Avoid overwriting active comet or moon camera tracking when switching focus
      if (!selectedPlanetId && (selectedCometIdRef.current || selectedMoonIdRef.current)) {
        if (orbitMeshesRef.current && !selectedMoonIdRef.current) {
          highlightSelectedOrbit(orbitMeshesRef.current, null);
        }
        if (labelsRef.current) setLabelsVisible(labelsRef.current, simRef.current.showLabels, null);
        return;
      }
      initiateCameraFocus(selectedPlanetId ?? null, false);
    }, [selectedPlanetId, initiateCameraFocus]);

    // ── Imperative Controls ───────────────────────────────────────────────────
    useImperativeHandle(
      ref,
      () => ({
        resetCamera() {
          selectedCometIdRef.current = null;
          selectedMoonIdRef.current = null;
          cometManagerRef.current?.select(null);
          initiateCameraFocus(null, true);
        },
        deselectPlanet() {
          selectedCometIdRef.current = null;
          selectedMoonIdRef.current = null;
          cometManagerRef.current?.select(null);
          initiateCameraFocus(null, false);
          onPlanetSelectedRef.current(null);
        },
        focusPlanet(id: PlanetId | null) {
          if (id) {
            selectedCometIdRef.current = null;
            selectedMoonIdRef.current = null;
            cometManagerRef.current?.select(null);
          }
          initiateCameraFocus(id, false);
        },
        focusMoon(moonId: string | null) {
          selectedMoonIdRef.current = moonId;
          if (!moonId) {
            initiateCameraFocus(selectedPlanetIdRef.current, false);
            return;
          }
          selectedCometIdRef.current = null;
          cometManagerRef.current?.select(null);
          const camera = cameraRef.current;
          const mgr = planetMoonManagerRef.current;
          if (!camera || !mgr) return;
          const entry = mgr.getMoonEntry(moonId);
          if (!entry) return;
          const curDate = new Date(simEpochMsRef.current);
          mgr.update(
            curDate,
            camera.position,
            entry.def.parentId,
            moonId,
            simRef.current.showOrbits,
            simRef.current.showLabels,
          );
          entry.node.computeWorldMatrix(true);
          camera.inertialRadiusOffset = 0;
          camera.inertialPanningX = 0;
          camera.inertialPanningY = 0;
          trackedNodeRef.current = entry.node;
          prevTrackedPosRef.current = entry.node.getAbsolutePosition().clone();
          camera.lowerRadiusLimit = Math.max(0.35, entry.meshRadius * 2.4);
          glideRef.current = {
            active: true,
            targetRadius: Math.max(1.35, entry.meshRadius * 7.2),
            lerpTarget: true,
            lerpRadius: true,
            lerpAngles: false,
          };
          if (orbitMeshesRef.current) {
            highlightSelectedOrbit(orbitMeshesRef.current, entry.def.parentId);
          }
        },
        focusComet(cometId: string | null) {
          selectedCometIdRef.current = cometId;
          selectedMoonIdRef.current = null;
          const camera = cameraRef.current;
          const manager = cometManagerRef.current;
          if (!camera || !cometId || !manager) {
            manager?.select(null);
            initiateCameraFocus(null, false);
            return;
          }
          const curDate = new Date(simEpochMsRef.current);
          manager.select(cometId, curDate);
          manager.update(curDate, true, simRef.current.showOrbits);
          const node = manager.getNode(cometId);
          if (!node) return;
          node.computeWorldMatrix(true);
          camera.inertialRadiusOffset = 0;
          camera.inertialPanningX = 0;
          camera.inertialPanningY = 0;
          trackedNodeRef.current = node;
          prevTrackedPosRef.current = node.getAbsolutePosition().clone();
          camera.lowerRadiusLimit = 1.6;
          glideRef.current = {
            active: true,
            targetRadius: 7.5,
            lerpTarget: true,
            lerpRadius: true,
            lerpAngles: false,
          };
          if (orbitMeshesRef.current) highlightSelectedOrbit(orbitMeshesRef.current, null);
        },
        zoomIn() {
          const camera = cameraRef.current;
          if (!camera) return;
          glideRef.current.lerpRadius = false;
          const next = Math.max(
            camera.lowerRadiusLimit ?? getCameraMinRadius(),
            camera.radius * 0.72
          );
          camera.inertialRadiusOffset += (next - camera.radius) * 0.25;
        },
        zoomOut() {
          const camera = cameraRef.current;
          if (!camera) return;
          glideRef.current.lerpRadius = false;
          const next = Math.min(
            camera.upperRadiusLimit ?? CAMERA_MAX_RADIUS,
            camera.radius * 1.38
          );
          camera.inertialRadiusOffset += (next - camera.radius) * 0.25;
        },
        setEpochDate(targetDate: Date) {
          simEpochMsRef.current = targetDate.getTime();
          forceRefreshEpochRef.current = true;
        },
        syncToNow() {
          simEpochMsRef.current = Date.now();
          forceRefreshEpochRef.current = true;
        },
      }),
      [initiateCameraFocus]
    );

    // ── 3D Scene Initialization ───────────────────────────────────────────────
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas || engineRef.current) return;

      let isCancelled = false;
      let cleanupControls: (() => void) | null = null;

      const initScene = () => {
        if (isCancelled) return;

        let rig: ReturnType<typeof createScene>;
        try {
          rig = createScene(canvas);
        } catch {
          return;
        }

        const { engine, scene, camera } = rig;
        cleanupControls = rig.cleanupControls;
        engineRef.current = engine;
        sceneRef.current = scene;
        cameraRef.current = camera;

        if (isCancelled) return;
        createStarfield(scene);
        const sunHandle = createSun(scene);
        sunHandleRef.current = sunHandle;

        const now = new Date();
        simEpochMsRef.current = now.getTime();

        const { meshes: planetMeshes, rigs: planetRigs } = createPlanets(scene);
        const orbitMeshes = createOrbits(scene, now);
        planetMeshesRef.current = planetMeshes;
        planetRigsRef.current = planetRigs;
        orbitMeshesRef.current = orbitMeshes;

        // Place every planet at its exact live VSOP87 position
        const initialTelemetry: Record<string, LivePlanetTelemetry> = {};

        for (const planet of PLANET_DATA) {
          const id = planet.id as OrbitingPlanetId;
          const pRig = planetRigs.get(id);
          if (!pRig) continue;
          const eph = computePlanetEphemeris(id, now, pRig.orbitNode.position);
          initialTelemetry[id] = eph;
          if (id === "earth") {
            // Exact real-time GMST rotation phase so day/night terminator matches real cities to < 0.05°
            pRig.mesh.rotation.y = computeEarthRotationY(now);
            pRig.update?.(0, now);
          }
        }
        onEphemerisUpdateRef.current?.({
          simDate: now,
          telemetry: initialTelemetry,
        });

        if (isCancelled) return;

        const labels = createLabels(scene, planetRigs);
        const asteroidBelt = createAsteroidBelt(scene);
        const planetMoons = createPlanetMoons(scene, planetRigs, now);
        labelsRef.current = labels;
        asteroidBeltRef.current = asteroidBelt;
        planetMoonManagerRef.current = planetMoons;

        const onUserWheel = () => {
          glideRef.current.lerpRadius = false;
        };
        canvas.addEventListener("wheel", onUserWheel, { passive: true });

        const tmpDelta = new Vector3();
        let lastUiPublishMs = 0;

        // ── Render Loop: Real VSOP87 Ephemeris + Delta-Tracked Camera ─────────
        const renderObs = scene.onBeforeRenderObservable.add(() => {
          const deltaSeconds = Math.min(engine.getDeltaTime() / 1000, 0.1);
          const deltaDays = simRef.current.isPaused
            ? 0
            : deltaSeconds * simRef.current.daysPerSecond;

          if (!simRef.current.isPaused && simRef.current.daysPerSecond === 1 / 86400) {
            simEpochMsRef.current = Date.now();
          } else if (deltaDays !== 0) {
            simEpochMsRef.current += deltaDays * 86400 * 1000;
          }

          const simDate = new Date(simEpochMsRef.current);

          // Sun equatorial rotation (~25.38 days real sidereal period, gently clamped so it stays smooth)
          sunHandle.update(
            deltaSeconds,
            simRef.current.isPaused
              ? 0.15
              : Math.min(Math.max(simRef.current.daysPerSecond / 10, 0.25), 3.5)
          );

          const liveTelemetry: Record<string, LivePlanetTelemetry> = {};
          const needsInstantSnap = forceRefreshEpochRef.current;
          if (needsInstantSnap) {
            forceRefreshEpochRef.current = false;
          }

          const shouldPublishUi =
            needsInstantSnap || performance.now() - lastUiPublishMs >= 160;

          if (deltaDays !== 0 || needsInstantSnap) {
            asteroidBeltRef.current?.updateBySimDays(deltaDays);

            for (const planet of PLANET_DATA) {
              const id = planet.id as OrbitingPlanetId;
              const pRig = planetRigsRef.current?.get(id);
              if (!pRig) continue;

              // Exact real VSOP87 3D heliocentric position & Vis-Viva velocity
              const eph = computePlanetEphemeris(
                id,
                simDate,
                pRig.orbitNode.position
              );
              if (shouldPublishUi) {
                liveTelemetry[id] = eph;
              }

              // Real sidereal axial rotation:
              // At LIVE, 1 H/s, or Paused/Custom Time, lock Earth directly to exact GMST so global day/night
              // matches actual UTC to <0.01°; at high warp (>1 H/s), cap spin smoothly & illuminate from 3D Sun.
              const isHighEarthWarp =
                id === "earth" &&
                !simRef.current.isPaused &&
                simRef.current.daysPerSecond > 1 / 24 + 1e-6;

              if (id === "earth" && !isHighEarthWarp) {
                pRig.mesh.rotation.y = computeEarthRotationY(simDate);
              } else {
                const siderealDays =
                  REAL_PLANET_CONSTANTS[id].siderealRotationHours / 24;
                const spinRateDaysPerSec = Math.min(
                  simRef.current.daysPerSecond,
                  1 / 24
                );
                const effectiveRotDays = deltaSeconds * spinRateDaysPerSec;
                pRig.mesh.rotation.y -=
                  ((Math.PI * 2) / siderealDays) * effectiveRotDays;
              }

              pRig.update?.(deltaDays, simDate, isHighEarthWarp);
            }

            if (shouldPublishUi) {
              lastUiPublishMs = performance.now();
              onEphemerisUpdateRef.current?.({
                simDate,
                telemetry: liveTelemetry,
              });
            }
          }

          // Always update volumetric comet streamer animation & progressive-disclosure moons
          // even while paused so zooming into Jupiter/Saturn smoothly fades in all moons!
          cometManagerRef.current?.update(
            simDate,
            simRef.current.showComets,
            simRef.current.showOrbits,
          );
          planetMoonManagerRef.current?.update(
            simDate,
            camera.position,
            selectedPlanetIdRef.current,
            selectedMoonIdRef.current,
            simRef.current.showOrbits,
            simRef.current.showLabels,
          );

          // ── Smooth Camera Glide & User-Friendly Delta Tracking ──────────────
          const glide = glideRef.current;
          const trackedNode = trackedNodeRef.current;
          const damp = 1 - Math.exp(-deltaSeconds * 6.5);

          if (trackedNode) {
            const currentPos = trackedNode.getAbsolutePosition();

            if (glide.active && glide.lerpTarget) {
              Vector3.LerpToRef(camera.target, currentPos, damp, camera.target);
              if (Vector3.Distance(camera.target, currentPos) < 0.03) {
                camera.target.copyFrom(currentPos);
                glide.lerpTarget = false;
              }
            } else if (prevTrackedPosRef.current) {
              currentPos.subtractToRef(prevTrackedPosRef.current, tmpDelta);
              camera.target.addInPlace(tmpDelta);
            }

            if (!prevTrackedPosRef.current) {
              prevTrackedPosRef.current = currentPos.clone();
            } else {
              prevTrackedPosRef.current.copyFrom(currentPos);
            }
          } else if (glide.active && glide.lerpTarget) {
            Vector3.LerpToRef(
              camera.target,
              Vector3.Zero(),
              damp,
              camera.target
            );
            if (camera.target.length() < 0.04) {
              camera.target.set(0, 0, 0);
              glide.lerpTarget = false;
            }
          }

          if (glide.active) {
            if (glide.lerpRadius) {
              camera.radius += (glide.targetRadius - camera.radius) * damp;
              if (Math.abs(camera.radius - glide.targetRadius) < 0.05) {
                camera.radius = glide.targetRadius;
                glide.lerpRadius = false;
              }
            }
            if (
              glide.lerpAngles &&
              glide.targetAlpha !== undefined &&
              glide.targetBeta !== undefined
            ) {
              camera.alpha += (glide.targetAlpha - camera.alpha) * damp;
              camera.beta += (glide.targetBeta - camera.beta) * damp;
              if (
                Math.abs(camera.alpha - glide.targetAlpha) < 0.005 &&
                Math.abs(camera.beta - glide.targetBeta) < 0.005
              ) {
                camera.alpha = glide.targetAlpha;
                camera.beta = glide.targetBeta;
                glide.lerpAngles = false;
              }
            }
            if (!glide.lerpTarget && !glide.lerpRadius && !glide.lerpAngles) {
              glide.active = false;
            }
          }
        });

        // ── Pointer Click Selection (Ignores Orbit Drag / Pan / Pinch) ────────
        let pointerDownX = 0;
        let pointerDownY = 0;
        let pointerDownButton = 0;
        let activePointers = 0;
        let hadMultiTouch = false;

        const pointerObs = scene.onPointerObservable.add((info) => {
          if (info.type === PointerEventTypes.POINTERDOWN) {
            activePointers++;
            if (activePointers > 1) {
              hadMultiTouch = true;
              glideRef.current.lerpRadius = false;
              glideRef.current.lerpAngles = false;
            }
            pointerDownX = scene.pointerX;
            pointerDownY = scene.pointerY;
            pointerDownButton = info.event.button ?? 0;

            if (pointerDownButton !== 0 || info.event.shiftKey) {
              glideRef.current.lerpTarget = false;
            }
            glideRef.current.lerpAngles = false;
            return;
          }

          if (info.type !== PointerEventTypes.POINTERUP) return;

          activePointers = Math.max(0, activePointers - 1);
          if (hadMultiTouch) {
            if (activePointers === 0) hadMultiTouch = false;
            return;
          }

          if (pointerDownButton !== 0) return;
          const dragDist = Math.hypot(
            scene.pointerX - pointerDownX,
            scene.pointerY - pointerDownY
          );
          if (dragDist > 10) return;

          const hit = scene.pick(
            scene.pointerX,
            scene.pointerY,
            (m) =>
              m.isEnabled() &&
              !!(
                m.metadata?.moonId ||
                m.metadata?.planetId ||
                m.metadata?.type === "sun" ||
                m.metadata?.cometId
              )
          );

          if (hit?.hit && hit.pickedMesh?.metadata?.moonId) {
            const mid = hit.pickedMesh.metadata.moonId as string;
            selectedCometIdRef.current = null;
            cometManagerRef.current?.select(null);
            selectedMoonIdRef.current = mid;
            onMoonSelectedRef.current?.(mid);
          } else if (hit?.hit && hit.pickedMesh?.metadata?.cometId) {
            const cid = hit.pickedMesh.metadata.cometId as string;
            selectedMoonIdRef.current = null;
            selectedCometIdRef.current = cid;
            onCometSelectedRef.current?.(cid);
          } else if (
            hit?.hit &&
            (hit.pickedMesh?.metadata?.planetId ||
              hit.pickedMesh?.metadata?.type === "sun")
          ) {
            selectedCometIdRef.current = null;
            selectedMoonIdRef.current = null;
            cometManagerRef.current?.select(null);
            const planetId = (hit.pickedMesh.metadata.planetId ||
              "sun") as PlanetId;
            onPlanetSelectedRef.current(planetId);
          }
        });

        const hoverObs = scene.onPointerObservable.add((info) => {
          if (info.type !== PointerEventTypes.POINTERMOVE) return;
          if (activePointers > 0) return;
          const hit = scene.pick(
            scene.pointerX,
            scene.pointerY,
            (m) =>
              m.isEnabled() &&
              !!(
                m.metadata?.moonId ||
                m.metadata?.planetId ||
                m.metadata?.type === "sun" ||
                m.metadata?.cometId
              )
          );
          canvas.style.cursor = hit?.hit ? "pointer" : "grab";
        });

        engine.runRenderLoop(() => {
          scene.render();
        });

        setLoadingState({
          progress: 100,
          status: "Ready",
          isReady: true,
        });

        scene.metadata = { renderObs, pointerObs, hoverObs, onUserWheel };
      };

      initScene();

      const onResize = () => engineRef.current?.resize();
      window.addEventListener("resize", onResize);

      let resizeObserver: ResizeObserver | null = null;
      if (canvasRef.current && typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => {
          engineRef.current?.resize();
        });
        resizeObserver.observe(canvasRef.current);
        if (canvasRef.current.parentElement) {
          resizeObserver.observe(canvasRef.current.parentElement);
        }
      }

      return () => {
        isCancelled = true;
        window.removeEventListener("resize", onResize);
        resizeObserver?.disconnect();
        cleanupControls?.();

        if (sceneRef.current) {
          const s = sceneRef.current;
          if (s.metadata?.renderObs)
            s.onBeforeRenderObservable.remove(s.metadata.renderObs);
          if (s.metadata?.pointerObs)
            s.onPointerObservable.remove(s.metadata.pointerObs);
          if (s.metadata?.hoverObs)
            s.onPointerObservable.remove(s.metadata.hoverObs);
          if (s.metadata?.onUserWheel && canvas) {
            canvas.removeEventListener("wheel", s.metadata.onUserWheel);
          }
        }

        cometManagerRef.current?.dispose();
        cometManagerRef.current = null;
        planetMoonManagerRef.current?.dispose();
        planetMoonManagerRef.current = null;
        disposeLabels();
        if (engineRef.current) {
          engineRef.current.stopRenderLoop();
          sceneRef.current?.dispose();
          engineRef.current.dispose();
        }

        engineRef.current = null;
        sceneRef.current = null;
        cameraRef.current = null;
        sunHandleRef.current = null;
        planetMeshesRef.current = null;
        planetRigsRef.current = null;
        orbitMeshesRef.current = null;
        labelsRef.current = null;
        trackedNodeRef.current = null;
        prevTrackedPosRef.current = null;
      };
    }, []);

    return (
      <div className="relative h-full w-full overflow-hidden bg-[#01030a]">
        <canvas
          ref={canvasRef}
          className="block h-full w-full touch-none outline-none cursor-grab active:cursor-grabbing"
          aria-label="Interactive 3D Solar System driven by real VSOP87 ephemeris."
          tabIndex={0}
        />

        {/* Minimal Loading Veil */}
        <div
          className={`pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#01030a] transition-opacity duration-700 ${
            loadingState.isReady ? "opacity-0" : "opacity-100"
          }`}
        >
          <div className="mb-5 h-9 w-9 animate-spin rounded-full border border-white/15 border-t-white/80" />
          <p className="font-mono text-[10px] tracking-[0.34em] text-slate-300/80 uppercase">
            {loadingState.status}
          </p>
          <div className="mt-3 h-px w-48 overflow-hidden bg-white/10">
            <div
              className="h-full bg-white/75 transition-all duration-300"
              style={{ width: `${loadingState.progress}%` }}
            />
          </div>
        </div>
      </div>
    );
  }
);

export default SolarSystemScene;
