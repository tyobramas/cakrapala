"use client";

/**
 * createOrbits — Authentic Elliptical 3D VSOP87 Orbital Trajectories.
 *
 * Each planet's trajectory is sampled directly from `astronomy-engine` across one
 * complete sidereal orbital period (preserving true eccentricity, off-center solar
 * focus, perihelion/aphelion distances, and 3D orbital inclination).
 *
 * Rendered as lightweight unlit 3D orbital ribbons (`CreateTube`) rather than WebGL
 * `CreateLines` (which Android/ANGLE WebGL clamps strictly to 1 physical pixel),
 * scaled by `ORBIT_THICKNESS_MULTIPLIER` (+30% thicker, crisp on high-DPI displays).
 */

import {
  Scene,
  MeshBuilder,
  StandardMaterial,
  Color3,
  Mesh,
} from "@babylonjs/core";

import type { PlanetId } from "../astronomy/types";
import { PLANET_DATA } from "../astronomy/planetData";
import {
  sampleRealPlanetOrbit,
  type OrbitingPlanetId,
} from "../astronomy/solarSystemPhysics";
import {
  ORBIT_COLOR,
  ORBIT_SEGMENTS,
  ORBIT_THICKNESS_MULTIPLIER,
  ORBIT_TUBE_BASE_RADIUS_RATIO,
  ORBIT_TUBE_MAX_RADIUS,
  ORBIT_TUBE_MIN_RADIUS,
} from "./sceneConstants";

export type OrbitMeshMap = Map<PlanetId, Mesh>;

const DEFAULT_ORBIT_ALPHA = ORBIT_COLOR.a;
const SELECTED_ORBIT_ALPHA = 0.88;
const DIMMED_ORBIT_ALPHA = 0.13;

export function createOrbits(
  scene: Scene,
  referenceDate: Date = new Date()
): OrbitMeshMap {
  const map: OrbitMeshMap = new Map();
  const baseColor = new Color3(ORBIT_COLOR.r, ORBIT_COLOR.g, ORBIT_COLOR.b);

  for (const planet of PLANET_DATA) {
    const id = planet.id as OrbitingPlanetId;
    const points = sampleRealPlanetOrbit(id, referenceDate, ORBIT_SEGMENTS);

    // Compute mean orbital radius in scene units to keep visual thickness balanced
    // across inner terrestrial worlds (Mercury–Mars) and outer gas/ice giants.
    let radialSum = 0;
    for (let i = 0; i < points.length; i++) {
      radialSum += points[i].length();
    }
    const meanOrbitRadius = points.length > 0 ? radialSum / points.length : 20;
    const tubeRadius = Math.min(
      ORBIT_TUBE_MAX_RADIUS,
      Math.max(ORBIT_TUBE_MIN_RADIUS, meanOrbitRadius * ORBIT_TUBE_BASE_RADIUS_RATIO) *
        ORBIT_THICKNESS_MULTIPLIER
    );

    const orbit = MeshBuilder.CreateTube(
      `orbit_${planet.id}`,
      {
        path: points,
        radius: tubeRadius,
        tessellation: 6,
        cap: Mesh.NO_CAP,
        updatable: false,
      },
      scene
    );

    const mat = new StandardMaterial(`orbit_mat_${planet.id}`, scene);
    mat.disableLighting = true;
    mat.emissiveColor = baseColor.clone();
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
    mat.alpha = DEFAULT_ORBIT_ALPHA;

    orbit.material = mat;
    orbit.isPickable = false;
    map.set(planet.id, orbit);
  }

  return map;
}

export function setOrbitsVisible(
  orbits: OrbitMeshMap,
  visible: boolean
): void {
  for (const orbit of orbits.values()) {
    orbit.isVisible = visible;
  }
}

export function highlightSelectedOrbit(
  orbits: OrbitMeshMap,
  selectedId: PlanetId | null
): void {
  for (const [id, orbit] of orbits.entries()) {
    const mat = orbit.material as StandardMaterial | null;
    if (!mat) continue;

    if (!selectedId || selectedId === "sun") {
      mat.alpha = DEFAULT_ORBIT_ALPHA;
      mat.emissiveColor.set(ORBIT_COLOR.r, ORBIT_COLOR.g, ORBIT_COLOR.b);
    } else if (id === selectedId) {
      mat.alpha = SELECTED_ORBIT_ALPHA;
      mat.emissiveColor.set(0.55, 0.86, 1.0);
    } else {
      mat.alpha = DIMMED_ORBIT_ALPHA;
      mat.emissiveColor.set(ORBIT_COLOR.r, ORBIT_COLOR.g, ORBIT_COLOR.b);
    }
  }
}
