"use client";

/**
 * createComets — Live 3D NASA/JPL SBDB + Horizons Comets in Babylon.js Solar System.
 *
 * Uses the exact same J2000 equatorial -> Babylon ecliptic (`equatorialAuToEclipticScene`)
 * mapping as planets (`auToSceneRadius`), draws real anti-solar ion tails pointing radially
 * away from the Sun, provides touch-friendly pickable hit spheres, and renders smooth
 * eccentricity-aware orbital trajectories clipped cleanly within 38 AU.
 */

import {
  Color3,
  LinesMesh,
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from "@babylonjs/core";
import * as Astronomy from "astronomy-engine";
import {
  equatorialAuToEclipticScene,
  sampleCometOrbitScenePoints,
} from "@/lib/astronomy/solarSystemPhysics";
import {
  solveHeliocentricCometEqj,
  type CometOrbitalElements,
} from "@/lib/astronomy/topocentricComets";

export interface CometRigEntry {
  comet: CometOrbitalElements;
  node: TransformNode;
  head: Mesh;
  hitTarget: Mesh;
  tail: Mesh;
  orbitLine: LinesMesh | null;
}

export interface SolarCometManager {
  update: (simDate: Date, showComets: boolean, showOrbits: boolean) => void;
  select: (id: string | null, simDate?: Date) => void;
  getNode: (cometId: string) => TransformNode | null;
  dispose: () => void;
}

export function createSolarComets(
  scene: Scene,
  comets: readonly CometOrbitalElements[],
  referenceDate: Date,
): SolarCometManager {
  const entries: CometRigEntry[] = [];
  const upVec = new Vector3(0, 1, 0);
  const tmpDir = new Vector3();
  const tmpQuat = new Quaternion();

  let selectedId: string | null = null;

  const comaMat = new StandardMaterial("solar_comet_coma_mat", scene);
  comaMat.emissiveColor = new Color3(0.95, 0.99, 1.0);
  comaMat.disableLighting = true;

  const selectedComaMat = new StandardMaterial("solar_comet_selected_mat", scene);
  selectedComaMat.emissiveColor = new Color3(0.55, 0.94, 1.0);
  selectedComaMat.disableLighting = true;

  const tailMat = new StandardMaterial("solar_comet_tail_mat", scene);
  tailMat.emissiveColor = new Color3(0.75, 0.93, 1.0);
  tailMat.alpha = 0.58;
  tailMat.disableLighting = true;

  for (const comet of comets) {
    const node = new TransformNode(`comet_node_${comet.id}`, scene);

    const head = MeshBuilder.CreateSphere(
      `comet_head_${comet.id}`,
      { diameter: 0.52, segments: 12 },
      scene,
    );
    head.material = comaMat;
    head.parent = node;
    head.metadata = { cometId: comet.id, type: "comet" };

    // Invisible touch-friendly pickable hit sphere (~2.8 scene units) so mobile taps never miss
    const hitTarget = MeshBuilder.CreateSphere(
      `comet_hit_${comet.id}`,
      { diameter: 2.8, segments: 8 },
      scene,
    );
    hitTarget.visibility = 0;
    hitTarget.isPickable = true;
    hitTarget.parent = node;
    hitTarget.metadata = { cometId: comet.id, type: "comet" };

    const tail = MeshBuilder.CreateCylinder(
      `comet_tail_${comet.id}`,
      { height: 2.6, diameterTop: 0.36, diameterBottom: 0.04, tessellation: 10 },
      scene,
    );
    tail.material = tailMat;
    tail.parent = node;
    tail.position = new Vector3(0, 1.3, 0);
    tail.isPickable = false;

    const orbitPts = sampleCometOrbitScenePoints(comet, referenceDate, 38, 180);
    let orbitLine: LinesMesh | null = null;
    if (orbitPts.length >= 4) {
      orbitLine = MeshBuilder.CreateLines(
        `comet_orbit_${comet.id}`,
        { points: orbitPts, updatable: false },
        scene,
      );
      orbitLine.color = Color3.FromHSV((entries.length * 137.508 + 188) % 360, 0.45, 0.94);
      orbitLine.alpha = 0.32;
      orbitLine.isPickable = false;
    }

    entries.push({ comet, node, head, hitTarget, tail, orbitLine });
  }

  const syncSingleEntryPose = (entry: CometRigEntry, jdTT: number): number => {
    const helio = solveHeliocentricCometEqj(entry.comet, jdTT);
    const { scenePos, distanceAU } = equatorialAuToEclipticScene(
      helio.x,
      helio.y,
      helio.z,
      entry.node.position,
    );

    tmpDir.copyFrom(scenePos);
    if (tmpDir.lengthSquared() > 1e-6) {
      tmpDir.normalize();
      Quaternion.FromUnitVectorsToRef(upVec, tmpDir, tmpQuat);
      if (!entry.node.rotationQuaternion) {
        entry.node.rotationQuaternion = tmpQuat.clone();
      } else {
        entry.node.rotationQuaternion.copyFrom(tmpQuat);
      }
    }

    const activity = Math.max(0.45, Math.min(1.65, 2.2 / Math.max(0.5, distanceAU)));
    entry.tail.scaling.set(activity * 0.85, activity, activity * 0.85);
    return distanceAU;
  };

  const update = (simDate: Date, showComets: boolean, showOrbits: boolean) => {
    const jdTT = Astronomy.MakeTime(simDate).tt + 2451545.0;

    for (const entry of entries) {
      const focused = entry.comet.id === selectedId;

      if (!showComets && !focused) {
        entry.node.setEnabled(false);
        entry.orbitLine?.setEnabled(false);
        continue;
      }

      const distanceAU = syncSingleEntryPose(entry, jdTT);
      const inView = distanceAU <= 42 || focused;
      entry.node.setEnabled(inView);
      entry.head.material = focused ? selectedComaMat : comaMat;
      entry.head.scaling.setAll(focused ? 1.35 : 1.0);

      if (entry.orbitLine) {
        entry.orbitLine.setEnabled((showComets || focused) && showOrbits && (inView || focused));
        entry.orbitLine.alpha = selectedId ? (focused ? 0.92 : 0.16) : 0.32;
      }
    }
  };

  update(referenceDate, true, true);

  return {
    update,
    select(id, simDate) {
      selectedId = id;
      if (id && simDate) {
        const target = entries.find((e) => e.comet.id === id);
        if (target) {
          const jdTT = Astronomy.MakeTime(simDate).tt + 2451545.0;
          syncSingleEntryPose(target, jdTT);
          target.node.setEnabled(true);
          target.node.computeWorldMatrix(true);
        }
      }
    },
    getNode(cometId: string) {
      return entries.find((e) => e.comet.id === cometId)?.node ?? null;
    },
    dispose() {
      for (const e of entries) {
        e.orbitLine?.dispose();
        e.tail.dispose();
        e.hitTarget.dispose();
        e.head.dispose();
        e.node.dispose();
      }
      comaMat.dispose();
      selectedComaMat.dispose();
      tailMat.dispose();
    },
  };
}
