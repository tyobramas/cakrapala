"use client";

/**
 * createPlanetMoons — All 20 Major Solar System Natural Satellites in Babylon.js.
 *
 * Physics & Anti-Clutter Progressive Disclosure:
 *   - True 3D planetocentric positions & inclinations from `planetaryMoonCatalog.ts`:
 *       * Earth's Moon via exact `Astronomy.GeoVector(Body.Moon)`
 *       * Jupiter's 4 Galilean moons via exact `Astronomy.JupiterMoons(time)`
 *       * Mars (2), Saturn (7), Uranus (5 @ 97.77° obliquity), Neptune (Triton @ 156.9° retrograde)
 *         via official IAU/JPL J2000 equatorial Keplerian elements
 *   - Monotonic visual orbit radii strictly clear of planet atmospheres & Saturn/Uranus rings
 *   - Distance-based Progressive Disclosure: hidden in wide Solar System overview (`opacity = 0`),
 *     smoothly revealed ONLY when focusing or zooming near a parent planet (zero visual clutter!)
 *   - Every moon has a textured 3D sphere, generous invisible touch hit-sphere, delicate hairline
 *     orbit ring, and matching minimalist label when zoomed in.
 */

import {
  Color3,
  DynamicTexture,
  LinesMesh,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
} from "@babylonjs/core";
import * as Astronomy from "astronomy-engine";
import { PLANET_DATA } from "@/lib/astronomy/planetData";
import type { PlanetId } from "@/lib/astronomy/types";
import {
  NATURAL_SATELLITE_CATALOG,
  PLANET_IAU_FRAMES,
  sampleMoonOrbitEclipticDirs,
  solvePlanetocentricMoonState,
  type MoonParentPlanetId,
  type NaturalSatelliteDef,
} from "@/lib/astronomy/planetaryMoonCatalog";
import type { PlanetRigMap } from "./createPlanets";
import { getScaledBodyRadius } from "./sceneConstants";

export interface PlanetMoonEntry {
  def: NaturalSatelliteDef;
  parentBodyRadius: number;
  orbitRadius: number;
  meshRadius: number;
  node: TransformNode;
  mesh: Mesh;
  hitTarget: Mesh;
  orbitLine: LinesMesh;
  labelPlane: Mesh;
}

export interface SolarPlanetMoonManager {
  update: (
    simDate: Date,
    cameraPos: Vector3,
    selectedPlanetId: PlanetId | null,
    selectedMoonId: string | null,
    showOrbits: boolean,
    showLabels: boolean,
  ) => void;
  getMoonEntry: (moonId: string) => PlanetMoonEntry | null;
  dispose: () => void;
}

/**
 * Computes a strictly monotonic visual orbital radius around a parent planet
 * derived from the moon's physical semi-major axis ratio (`aKm / R_planet`),
 * guaranteed to clear both atmospheres and Saturn's/Uranus's ring systems.
 */
function computeVisualMoonOrbitRadius(
  def: NaturalSatelliteDef,
  parentBodyRadius: number,
): number {
  if (def.id === "earth-moon") {
    return Math.min(parentBodyRadius * 2.55, 2.85);
  }
  const rPlanetKm = PLANET_IAU_FRAMES[def.parentId].equatorialRadiusKm;
  const ratio = Math.max(1.5, def.semiMajorAxisKm / rPlanetKm);

  if (def.parentId === "saturn") {
    // Saturn outer A-ring reaches 2.45 * bodyRadius -> start Mimas cleanly outside at ~2.75x
    return parentBodyRadius * (2.68 + Math.log(ratio / 2.7) * 1.28);
  }
  if (def.parentId === "uranus") {
    // Uranus epsilon ring reaches ~1.85 * bodyRadius -> start Miranda cleanly outside at ~2.18x
    return parentBodyRadius * (2.15 + Math.log(ratio / 4.6) * 1.12);
  }
  if (def.parentId === "mars") {
    return parentBodyRadius * (1.72 + Math.log(ratio / 2.5) * 1.12);
  }
  if (def.parentId === "neptune") {
    return parentBodyRadius * 2.85;
  }
  // Jupiter (Io 5.9 Rj -> Callisto 26.3 Rj)
  return parentBodyRadius * (1.78 + Math.log(ratio / 4.5) * 1.08);
}

/**
 * Computes visual moon sphere radius proportional to cube-root of physical radius
 * so giant moons (Ganymede, Titan, Moon, Io, Callisto, Europa, Triton) look visibly
 * larger than mid-sized/small moons (Phobos, Deimos, Mimas, Miranda).
 */
function computeVisualMoonMeshRadius(
  def: NaturalSatelliteDef,
  parentBodyRadius: number,
): number {
  if (def.id === "earth-moon") {
    return parentBodyRadius * 0.26;
  }
  const sizeNorm = Math.pow(Math.max(6, def.meanRadiusKm) / 2634.1, 0.28);
  const minR = Math.max(0.065, parentBodyRadius * 0.055);
  const maxR = Math.min(0.42, parentBodyRadius * 0.145);
  return minR + (maxR - minR) * Math.min(1, sizeNorm);
}

function createMoonLabelMesh(
  scene: Scene,
  moonId: string,
  moonName: string,
  meshRadius: number,
): Mesh {
  const texW = 320;
  const texH = 88;
  const dt = new DynamicTexture(`moonLabelTex_${moonId}`, { width: texW, height: texH }, scene, false);
  dt.hasAlpha = true;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ctx = dt.getContext() as any;
  ctx.clearRect(0, 0, texW, texH);

  ctx.fillStyle = "rgba(2, 6, 18, 0.54)";
  ctx.strokeStyle = "rgba(186, 230, 253, 0.22)";
  ctx.lineWidth = 2;
  if (ctx.roundRect) {
    ctx.beginPath();
    ctx.roundRect(24, 16, texW - 48, texH - 32, 28);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillRect(24, 16, texW - 48, texH - 32);
    ctx.strokeRect(24, 16, texW - 48, texH - 32);
  }

  ctx.font = "600 26px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillStyle = "rgba(226, 232, 240, 0.92)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(moonName.toUpperCase(), texW / 2, texH / 2 + 1);
  dt.update();

  const w = Math.max(0.75, meshRadius * 4.4);
  const h = w * (texH / texW);
  const plane = MeshBuilder.CreatePlane(`moonLabel_${moonId}`, { width: w, height: h }, scene);
  plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
  plane.position.y = meshRadius + h * 0.65 + 0.08;
  plane.isPickable = false;

  const mat = new StandardMaterial(`moonLabelMat_${moonId}`, scene);
  mat.diffuseTexture = dt;
  mat.emissiveTexture = dt;
  mat.emissiveColor = Color3.White();
  mat.specularColor = Color3.Black();
  mat.useAlphaFromDiffuseTexture = true;
  mat.disableLighting = true;
  mat.backFaceCulling = false;
  plane.material = mat;
  return plane;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function createPlanetMoons(
  scene: Scene,
  planetRigs: PlanetRigMap,
  referenceDate: Date = new Date(),
): SolarPlanetMoonManager {
  const entries: PlanetMoonEntry[] = [];
  const entryById = new Map<string, PlanetMoonEntry>();
  const textureCache = new Map<string, Texture>();

  const planetRadiusById = new Map<PlanetId, number>();
  for (const p of PLANET_DATA) {
    planetRadiusById.set(p.id, getScaledBodyRadius(p.visualRadius));
  }

  const getSharedMoonTexture = (primary: string, fallback: string, mat: StandardMaterial): Texture => {
    const existing = textureCache.get(primary);
    if (existing) return existing;
    const tex = new Texture(
      primary,
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
      undefined,
      () => {
        const fb = new Texture(fallback, scene, false, false);
        fb.uScale = -1;
        mat.diffuseTexture = fb;
      },
    );
    tex.uScale = -1;
    tex.anisotropicFilteringLevel = 4;
    textureCache.set(primary, tex);
    return tex;
  };

  for (const def of NATURAL_SATELLITE_CATALOG) {
    const parentRig = planetRigs.get(def.parentId);
    const parentBodyRadius = planetRadiusById.get(def.parentId) ?? 1.5;
    if (!parentRig) continue;

    const orbitRadius = computeVisualMoonOrbitRadius(def, parentBodyRadius);
    const meshRadius = computeVisualMoonMeshRadius(def, parentBodyRadius);

    const node = new TransformNode(`moon_node_${def.id}`, scene);
    node.parent = parentRig.orbitNode;

    const mesh = MeshBuilder.CreateSphere(
      `moon_mesh_${def.id}`,
      { diameter: meshRadius * 2, segments: 24 },
      scene,
    );
    // Slightly irregular potato silhouette for tiny captured moons Phobos & Deimos
    if (def.id === "mars-phobos" || def.id === "mars-deimos") {
      mesh.scaling.set(1.22, 0.86, 0.94);
    }
    mesh.parent = node;
    mesh.isPickable = true;
    mesh.metadata = { type: "moon", moonId: def.id, parentPlanetId: def.parentId, name: def.name };

    const mat = new StandardMaterial(`moon_mat_${def.id}`, scene);
    mat.diffuseColor = Color3.White();
    mat.specularColor = new Color3(0.05, 0.05, 0.06);
    mat.diffuseTexture = getSharedMoonTexture(def.texturePath, def.fallbackTexturePath, mat);
    mesh.material = mat;

    // Generous invisible touch-friendly hit sphere so mobile taps on small moons never miss
    const hitDiameter = Math.max(meshRadius * 4.4, 0.72);
    const hitTarget = MeshBuilder.CreateSphere(
      `moon_hit_${def.id}`,
      { diameter: hitDiameter, segments: 8 },
      scene,
    );
    hitTarget.visibility = 0;
    hitTarget.isPickable = true;
    hitTarget.parent = node;
    hitTarget.metadata = { type: "moon", moonId: def.id, parentPlanetId: def.parentId, name: def.name };

    // True inclined 3D elliptical orbital track sampled directly from the moon's ephemeris
    const orbitDirs = sampleMoonOrbitEclipticDirs(def, referenceDate, 64);
    const orbitPts = orbitDirs.map((d) => new Vector3(d.x * orbitRadius, d.y * orbitRadius, d.z * orbitRadius));
    const orbitLine = MeshBuilder.CreateLines(
      `moon_orbit_${def.id}`,
      { points: orbitPts, updatable: false },
      scene,
    );
    orbitLine.parent = parentRig.orbitNode;
    orbitLine.color = def.retrograde
      ? new Color3(0.62, 0.78, 1.0)
      : new Color3(0.72, 0.84, 0.96);
    orbitLine.alpha = 0.2;
    orbitLine.isPickable = false;

    const labelPlane = createMoonLabelMesh(scene, def.id, def.name, meshRadius);
    labelPlane.parent = node;

    const entry: PlanetMoonEntry = {
      def,
      parentBodyRadius,
      orbitRadius,
      meshRadius,
      node,
      mesh,
      hitTarget,
      orbitLine,
      labelPlane,
    };
    entries.push(entry);
    entryById.set(def.id, entry);
  }

  const update = (
    simDate: Date,
    cameraPos: Vector3,
    selectedPlanetId: PlanetId | null,
    selectedMoonId: string | null,
    showOrbits: boolean,
    showLabels: boolean,
  ) => {
    const time = Astronomy.MakeTime(simDate);
    // Compute Jupiter's 4 Galilean moons once per frame for all 4 entries
    let jupCache: Astronomy.JupiterMoonsInfo | undefined;
    const selectedMoonParent: MoonParentPlanetId | null = selectedMoonId
      ? (entryById.get(selectedMoonId)?.def.parentId ?? null)
      : null;

    // Cache visibility per parent planet so every moon in a system fades in/out coherently
    const parentVisMap = new Map<MoonParentPlanetId, number>();

    for (const entry of entries) {
      const parentId = entry.def.parentId;
      let vis = parentVisMap.get(parentId);
      if (vis === undefined) {
        const parentRig = planetRigs.get(parentId);
        const isSystemFocused =
          selectedPlanetId === parentId || selectedMoonParent === parentId;
        if (isSystemFocused) {
          vis = 1.0;
        } else if (parentRig) {
          const camDist = Vector3.Distance(cameraPos, parentRig.orbitNode.position);
          const revealStart = Math.max(16, entry.parentBodyRadius * 16);
          const revealFull = Math.max(7, entry.parentBodyRadius * 7.5);
          const proximity = smoothstep(revealStart, revealFull, camDist);
          // Keep Earth's Moon subtly visible at medium distances while other planets' moons
          // stay completely hidden in wide Solar System overview (zero visual clutter!).
          vis = parentId === "earth" ? Math.max(0.45, proximity) : proximity;
        } else {
          vis = 0;
        }
        parentVisMap.set(parentId, vis);
      }

      const isSelectedMoon = selectedMoonId === entry.def.id;
      const visible = vis > 0.03 || isSelectedMoon;

      entry.node.setEnabled(visible);
      if (!visible) {
        entry.orbitLine.setEnabled(false);
        continue;
      }

      if (parentId === "jupiter" && !jupCache) {
        jupCache = Astronomy.JupiterMoons(time);
      }
      const state = solvePlanetocentricMoonState(entry.def, simDate, jupCache);
      entry.node.position.set(
        state.eclipticDir.x * entry.orbitRadius,
        state.eclipticDir.y * entry.orbitRadius,
        state.eclipticDir.z * entry.orbitRadius,
      );

      // Tidally locked orientation: moon's near face tracks parent planet smoothly
      entry.mesh.rotation.y = Math.atan2(-state.eclipticDir.x, -state.eclipticDir.z);
      entry.mesh.visibility = Math.min(1, vis * 1.15);

      const showMoonOrbit = showOrbits && (vis > 0.25 || isSelectedMoon);
      entry.orbitLine.setEnabled(showMoonOrbit);
      if (showMoonOrbit) {
        if (isSelectedMoon) {
          entry.orbitLine.color = new Color3(0.55, 0.9, 1.0);
          entry.orbitLine.alpha = 0.72;
        } else {
          entry.orbitLine.color = entry.def.retrograde
            ? new Color3(0.62, 0.78, 1.0)
            : new Color3(0.68, 0.82, 0.96);
          entry.orbitLine.alpha = Math.min(0.24, vis * 0.24);
        }
      }

      // Show clean moon labels ONLY when zoomed close / focused on that planet (never in macro overview!)
      const showMoonLabel =
        showLabels &&
        !isSelectedMoon &&
        (selectedPlanetId === parentId || selectedMoonParent === parentId || vis > 0.72);
      entry.labelPlane.setEnabled(showMoonLabel);
      if (showMoonLabel) {
        entry.labelPlane.visibility = Math.min(0.92, vis);
      }
    }
  };

  return {
    update,
    getMoonEntry(moonId) {
      return entryById.get(moonId) ?? null;
    },
    dispose() {
      for (const e of entries) {
        e.mesh.material?.dispose();
        e.mesh.dispose();
        e.hitTarget.dispose();
        e.orbitLine.dispose();
        e.labelPlane.material?.dispose();
        e.labelPlane.dispose();
        e.node.dispose();
      }
      textureCache.forEach((tex) => tex.dispose());
      textureCache.clear();
    },
  };
}
