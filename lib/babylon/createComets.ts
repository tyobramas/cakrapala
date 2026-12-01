"use client";

/**
 * createComets — Live 3D NASA/JPL SBDB + Horizons Comets in Babylon.js Solar System.
 *
 * Uses the exact same J2000 equatorial -> Babylon ecliptic (`equatorialAuToEclipticScene`)
 * mapping as planets (`auToSceneRadius`), draws real anti-solar ion tails pointing radially
 * away from the Sun, and renders orbital ellipses clipped cleanly within 38 AU.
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
  tail: Mesh;
  orbitLine: LinesMesh | null;
}

export interface SolarCometManager {
  update: (simDate: Date, showComets: boolean, showOrbits: boolean) => void;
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

  // Prioritize flagship (1P) and brightest perihelion passages around target epoch (up to 10 in 3D)
  const jdTarget = referenceDate.getTime() / 86400_000 + 2440587.5;
  const sorted = [...comets]
    .sort((a, b) => {
      if (a.id.startsWith("1p") && !b.id.startsWith("1p")) return -1;
      if (b.id.startsWith("1p") && !a.id.startsWith("1p")) return 1;
      return Math.abs(a.tpJd - jdTarget) - Math.abs(b.tpJd - jdTarget);
    })
    .slice(0, 10);

  const comaMat = new StandardMaterial("solar_comet_coma_mat", scene);
  comaMat.emissiveColor = new Color3(0.95, 0.99, 1.0);
  comaMat.disableLighting = true;

  const tailMat = new StandardMaterial("solar_comet_tail_mat", scene);
  tailMat.emissiveColor = new Color3(0.75, 0.93, 1.0);
  tailMat.alpha = 0.55;
  tailMat.disableLighting = true;

  for (const comet of sorted) {
    const node = new TransformNode(`comet_node_${comet.id}`, scene);

    const head = MeshBuilder.CreateSphere(
      `comet_head_${comet.id}`,
      { diameter: 0.48, segments: 12 },
      scene,
    );
    head.material = comaMat;
    head.parent = node;
    head.metadata = { cometId: comet.id, type: "comet" };

    const tail = MeshBuilder.CreateCylinder(
      `comet_tail_${comet.id}`,
      { height: 2.6, diameterTop: 0.36, diameterBottom: 0.04, tessellation: 10 },
      scene,
    );
    tail.material = tailMat;
    tail.parent = node;
    // Offset cylinder so narrow root starts right inside coma & widens outward along local +Y
    tail.position = new Vector3(0, 1.3, 0);
    tail.isPickable = false;

    const orbitPts = sampleCometOrbitScenePoints(comet, referenceDate, 38, 120);
    let orbitLine: LinesMesh | null = null;
    if (orbitPts.length >= 4) {
      orbitLine = MeshBuilder.CreateLines(
        `comet_orbit_${comet.id}`,
        { points: orbitPts, updatable: false },
        scene,
      );
      orbitLine.color = new Color3(0.42, 0.85, 0.98);
      orbitLine.alpha = 0.36;
      orbitLine.isPickable = false;
    }

    entries.push({ comet, node, head, tail, orbitLine });
  }

  const update = (simDate: Date, showComets: boolean, showOrbits: boolean) => {
    for (const entry of entries) {
      entry.node.setEnabled(showComets);
      if (entry.orbitLine) {
        entry.orbitLine.setEnabled(showComets && showOrbits);
      }
      if (!showComets) continue;

      const jdTT = Astronomy.MakeTime(simDate).tt + 2451545.0;
      const helio = solveHeliocentricCometEqj(entry.comet, jdTT);
      const { scenePos, distanceAU } = equatorialAuToEclipticScene(
        helio.x,
        helio.y,
        helio.z,
        entry.node.position,
      );

      // Hide comets outside 42 AU so Halley aphelion doesn't float off behind camera
      const inView = distanceAU <= 42;
      entry.node.setEnabled(inView);
      if (!inView) continue;

      // Orient node +Y directly away from Sun (0,0,0) so anti-solar ion tail streams physically outward
      tmpDir.copyFrom(scenePos);
      if (tmpDir.lengthSquared() > 1e-6) {
        tmpDir.normalize();
        const rotQ = new Quaternion();
        Quaternion.FromUnitVectorsToRef(upVec, tmpDir, rotQ);
        entry.node.rotationQuaternion = rotQ;
      }

      // Brighter & longer tail near perihelion (< 2.5 AU)
      const activity = Math.max(0.45, Math.min(1.6, 2.2 / Math.max(0.5, distanceAU)));
      entry.tail.scaling.set(activity * 0.85, activity, activity * 0.85);
    }
  };

  update(referenceDate, true, true);

  return {
    update,
    getNode(cometId: string) {
      return entries.find((e) => e.comet.id === cometId)?.node ?? null;
    },
    dispose() {
      for (const e of entries) {
        e.orbitLine?.dispose();
        e.tail.dispose();
        e.head.dispose();
        e.node.dispose();
      }
      comaMat.dispose();
      tailMat.dispose();
    },
  };
}
