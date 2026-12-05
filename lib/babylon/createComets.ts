"use client";

/**
 * createComets — Photorealistic Live 3D NASA/JPL SBDB + Horizons Comets in Babylon.js Solar System.
 *
 * Astrophysics & Visual Craft (Zero Cones, Zero Spaghetti Clutter):
 *   - Irregular dark icy-rocky 3D nucleus (visible on close focus)
 *   - Multi-layer volumetric radial coma (custom additive GLSL billboard shader, zero hard edges)
 *   - Physically distinct dual tails rendered via crossed 3D volumetric planes:
 *       1. Type I Ion/Plasma Tail (narrow luminous cyan-blue, strictly anti-solar, animated solar-wind streamers)
 *       2. Type II Dust Tail (broader warm ivory-gold, swept back along true retrograde orbital velocity vector
 *          computed live from `solveHeliocentricCometEqj(jd ± dt)`)
 *   - Real inverse-square solar sublimation scaling (brighter & longer tails near perihelion, subtle far out)
 *   - Anti-clutter Progressive Disclosure: full orbital ellipse is shown ONLY for the currently selected
 *     comet (eliminating the tangled 15-ellipse rainbow spaghetti web over the inner planets!).
 */

import {
  Color3,
  Constants,
  Effect,
  LinesMesh,
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  ShaderMaterial,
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

const COMA_SHADER = "solarCometVolumetricComaShader";
const TAIL_SHADER = "solarCometVolumetricTailShader";

function ensureCometShadersRegistered(): void {
  if (!Effect.ShadersStore[`${COMA_SHADER}VertexShader`]) {
    Effect.ShadersStore[`${COMA_SHADER}VertexShader`] = `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 worldViewProjection;
      varying vec2 vUv;
      void main(void) {
        vUv = uv;
        gl_Position = worldViewProjection * vec4(position, 1.0);
      }
    `;
  }

  if (!Effect.ShadersStore[`${COMA_SHADER}FragmentShader`]) {
    Effect.ShadersStore[`${COMA_SHADER}FragmentShader`] = `
      precision highp float;
      uniform vec3 uCoreColor;
      uniform vec3 uHaloColor;
      uniform float uIntensity;
      varying vec2 vUv;

      void main(void) {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Soft radial coma profile: hot bright nucleus glow + diffuse outer cyan/ice envelope
        float core = exp(-r * r * 28.0);
        float inner = exp(-r * 4.8) * 0.72;
        float outer = pow(max(0.0, 1.0 - r), 2.8) * 0.36;

        vec3 col = uCoreColor * (core * 1.45 + inner * 0.55) + uHaloColor * (inner * 0.65 + outer);
        float alpha = clamp((core + inner + outer) * uIntensity, 0.0, 1.0);
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `;
  }

  if (!Effect.ShadersStore[`${TAIL_SHADER}VertexShader`]) {
    Effect.ShadersStore[`${TAIL_SHADER}VertexShader`] = `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 worldViewProjection;
      varying vec2 vUv;
      void main(void) {
        vUv = uv;
        gl_Position = worldViewProjection * vec4(position, 1.0);
      }
    `;
  }

  if (!Effect.ShadersStore[`${TAIL_SHADER}FragmentShader`]) {
    Effect.ShadersStore[`${TAIL_SHADER}FragmentShader`] = `
      precision highp float;
      uniform vec3 uBaseColor;
      uniform vec3 uTipColor;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uStreamerStrength;
      varying vec2 vUv;

      void main(void) {
        // vUv.y: 0.0 at comet coma -> 1.0 at far tail tip
        // vUv.x: 0.0..1.0 across tail width
        float y = clamp(vUv.y, 0.0, 1.0);
        float x = (vUv.x - 0.5) * 2.0;

        // Fan widens smoothly from coma toward tip
        float halfWidth = mix(0.18, 1.0, pow(y, 0.72));
        float xn = x / max(0.08, halfWidth);
        float crossProfile = exp(-xn * xn * 3.8);

        // Smooth fade-in right at coma center, long exponential decay toward tip
        float headRamp = smoothstep(0.0, 0.075, y);
        float lengthFade = pow(max(0.0, 1.0 - y), 1.85);

        // Subtle solar-wind plasma filamentation for Type I ion tail
        float w1 = sin(xn * 9.5 + y * 5.0 - uTime * 2.1) * 0.5 + 0.5;
        float w2 = sin(xn * 17.0 - y * 8.0 + uTime * 1.4) * 0.5 + 0.5;
        float filaments = mix(1.0, 0.68 + 0.52 * (w1 * 0.65 + w2 * 0.35), uStreamerStrength * smoothstep(0.04, 0.45, y));

        float density = crossProfile * headRamp * lengthFade * filaments;
        float alpha = clamp(density * uOpacity, 0.0, 0.92);
        if (alpha < 0.006) discard;

        vec3 col = mix(uBaseColor, uTipColor, pow(y, 0.75));
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `;
  }
}

/**
 * Creates a crossed 3D volumetric tail mesh (two orthogonal planes spanning +Y from y=0..1)
 * so the tail has full volume from every orbit camera angle without ever looking like a flat card or hard cone.
 */
function createCrossedTailMesh(
  name: string,
  width: number,
  length: number,
  material: ShaderMaterial,
  scene: Scene,
): Mesh {
  const p1 = MeshBuilder.CreatePlane(
    `${name}_a`,
    { width, height: length, sideOrientation: Mesh.DOUBLESIDE },
    scene,
  );
  p1.position.y = length * 0.5;
  p1.bakeCurrentTransformIntoVertices();

  const p2 = MeshBuilder.CreatePlane(
    `${name}_b`,
    { width, height: length, sideOrientation: Mesh.DOUBLESIDE },
    scene,
  );
  p2.rotation.y = Math.PI * 0.5;
  p2.position.y = length * 0.5;
  p2.bakeCurrentTransformIntoVertices();

  const merged = Mesh.MergeMeshes([p1, p2], true, false, undefined, false, false);
  const mesh = merged ?? p1;
  mesh.name = name;
  mesh.material = material;
  mesh.isPickable = false;
  return mesh;
}

export interface CometRigEntry {
  comet: CometOrbitalElements;
  node: TransformNode;
  nucleus: Mesh;
  comaBillboard: Mesh;
  comaMat: ShaderMaterial;
  hitTarget: Mesh;
  ionPivot: TransformNode;
  ionTail: Mesh;
  dustPivot: TransformNode;
  dustTail: Mesh;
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
  ensureCometShadersRegistered();

  const entries: CometRigEntry[] = [];
  const upVec = new Vector3(0, 1, 0);
  const tmpAntiSolar = new Vector3();
  const tmpPrevPos = new Vector3();
  const tmpNextPos = new Vector3();
  const tmpDustDir = new Vector3();
  const tmpQuat = new Quaternion();

  let selectedId: string | null = null;
  let elapsedSec = 0;

  // Dark irregular icy-rocky nucleus material (realistic low-albedo comet core ~0.04–0.08)
  const nucleusMat = new StandardMaterial("solar_comet_nucleus_mat", scene);
  nucleusMat.diffuseColor = new Color3(0.36, 0.39, 0.44);
  nucleusMat.emissiveColor = new Color3(0.08, 0.1, 0.13);
  nucleusMat.specularColor = new Color3(0.08, 0.09, 0.11);

  // Shared Type I Blue Ion/Plasma Tail shader material
  const ionTailMat = new ShaderMaterial(
    "solar_comet_ion_tail_mat",
    scene,
    { vertex: TAIL_SHADER, fragment: TAIL_SHADER },
    {
      attributes: ["position", "uv"],
      uniforms: ["worldViewProjection", "uBaseColor", "uTipColor", "uTime", "uOpacity", "uStreamerStrength"],
      needAlphaBlending: true,
    },
  );
  ionTailMat.setColor3("uBaseColor", new Color3(0.68, 0.94, 1.0));
  ionTailMat.setColor3("uTipColor", new Color3(0.18, 0.58, 1.0));
  ionTailMat.setFloat("uTime", 0);
  ionTailMat.setFloat("uOpacity", 0.72);
  ionTailMat.setFloat("uStreamerStrength", 0.75);
  ionTailMat.alphaMode = Constants.ALPHA_ADD;
  ionTailMat.backFaceCulling = false;
  ionTailMat.needDepthPrePass = false;
  ionTailMat.disableDepthWrite = true;

  // Shared Type II Warm Ivory-Gold Dust Tail shader material
  const dustTailMat = new ShaderMaterial(
    "solar_comet_dust_tail_mat",
    scene,
    { vertex: TAIL_SHADER, fragment: TAIL_SHADER },
    {
      attributes: ["position", "uv"],
      uniforms: ["worldViewProjection", "uBaseColor", "uTipColor", "uTime", "uOpacity", "uStreamerStrength"],
      needAlphaBlending: true,
    },
  );
  dustTailMat.setColor3("uBaseColor", new Color3(1.0, 0.96, 0.86));
  dustTailMat.setColor3("uTipColor", new Color3(0.95, 0.76, 0.48));
  dustTailMat.setFloat("uTime", 0);
  dustTailMat.setFloat("uOpacity", 0.48);
  dustTailMat.setFloat("uStreamerStrength", 0.18);
  dustTailMat.alphaMode = Constants.ALPHA_ADD;
  dustTailMat.backFaceCulling = false;
  dustTailMat.needDepthPrePass = false;
  dustTailMat.disableDepthWrite = true;

  for (const comet of comets) {
    const node = new TransformNode(`comet_node_${comet.id}`, scene);

    // 1. Irregular icy-rock nucleus (visible when zoomed close into a focused comet)
    const nucleus = MeshBuilder.CreateSphere(
      `comet_nucleus_${comet.id}`,
      { diameter: 0.22, segments: 12 },
      scene,
    );
    nucleus.scaling.set(1.15, 0.72, 0.86);
    nucleus.rotation.set(0.4, 0.7, 0.2);
    nucleus.material = nucleusMat;
    nucleus.parent = node;
    nucleus.metadata = { cometId: comet.id, type: "comet" };

    // 2. Volumetric additive coma glow billboard (no hard edge)
    const comaMat = new ShaderMaterial(
      `comet_coma_mat_${comet.id}`,
      scene,
      { vertex: COMA_SHADER, fragment: COMA_SHADER },
      {
        attributes: ["position", "uv"],
        uniforms: ["worldViewProjection", "uCoreColor", "uHaloColor", "uIntensity"],
        needAlphaBlending: true,
      },
    );
    comaMat.setColor3("uCoreColor", new Color3(1.0, 0.99, 0.95));
    comaMat.setColor3("uHaloColor", new Color3(0.54, 0.88, 1.0));
    comaMat.setFloat("uIntensity", 0.92);
    comaMat.alphaMode = Constants.ALPHA_ADD;
    comaMat.backFaceCulling = false;
    comaMat.disableDepthWrite = true;

    const comaBillboard = MeshBuilder.CreatePlane(
      `comet_coma_${comet.id}`,
      { size: 1.55, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    comaBillboard.billboardMode = Mesh.BILLBOARDMODE_ALL;
    comaBillboard.material = comaMat;
    comaBillboard.parent = node;
    comaBillboard.isPickable = false;

    // 3. Invisible touch-friendly pickable hit sphere (~2.8 scene units) so mobile taps never miss
    const hitTarget = MeshBuilder.CreateSphere(
      `comet_hit_${comet.id}`,
      { diameter: 2.8, segments: 8 },
      scene,
    );
    hitTarget.visibility = 0;
    hitTarget.isPickable = true;
    hitTarget.parent = node;
    hitTarget.metadata = { cometId: comet.id, type: "comet" };

    // 4. Type I Blue Ion Tail (narrow, straight anti-solar ray)
    const ionPivot = new TransformNode(`comet_ion_pivot_${comet.id}`, scene);
    ionPivot.parent = node;
    const ionTail = createCrossedTailMesh(`comet_ion_tail_${comet.id}`, 0.85, 4.4, ionTailMat, scene);
    ionTail.parent = ionPivot;

    // 5. Type II Ivory-Gold Dust Tail (wider, softer, swept back along retrograde orbital velocity)
    const dustPivot = new TransformNode(`comet_dust_pivot_${comet.id}`, scene);
    dustPivot.parent = node;
    const dustTail = createCrossedTailMesh(`comet_dust_tail_${comet.id}`, 1.65, 3.1, dustTailMat, scene);
    dustTail.parent = dustPivot;

    // 6. Full Keplerian orbital ellipse — kept HIDDEN by default to prevent spaghetti clutter;
    //    revealed cleanly ONLY for the currently selected comet!
    const orbitPts = sampleCometOrbitScenePoints(comet, referenceDate, 38, 180);
    let orbitLine: LinesMesh | null = null;
    if (orbitPts.length >= 4) {
      orbitLine = MeshBuilder.CreateLines(
        `comet_orbit_${comet.id}`,
        { points: orbitPts, updatable: false },
        scene,
      );
      orbitLine.color = new Color3(0.46, 0.84, 0.98);
      orbitLine.alpha = 0.72;
      orbitLine.isPickable = false;
      orbitLine.setEnabled(false);
    }

    entries.push({
      comet,
      node,
      nucleus,
      comaBillboard,
      comaMat,
      hitTarget,
      ionPivot,
      ionTail,
      dustPivot,
      dustTail,
      orbitLine,
    });
  }

  const syncSingleEntryPose = (entry: CometRigEntry, jdTT: number): number => {
    const helio = solveHeliocentricCometEqj(entry.comet, jdTT);
    const { scenePos, distanceAU } = equatorialAuToEclipticScene(
      helio.x,
      helio.y,
      helio.z,
      entry.node.position,
    );

    // Anti-solar unit direction (Type I ion tail points strictly away from Sun at origin)
    tmpAntiSolar.copyFrom(scenePos);
    if (tmpAntiSolar.lengthSquared() > 1e-6) {
      tmpAntiSolar.normalize();
      Quaternion.FromUnitVectorsToRef(upVec, tmpAntiSolar, tmpQuat);
      if (!entry.ionPivot.rotationQuaternion) {
        entry.ionPivot.rotationQuaternion = tmpQuat.clone();
      } else {
        entry.ionPivot.rotationQuaternion.copyFrom(tmpQuat);
      }

      // Real retrograde orbital velocity direction via central finite difference (±0.08 day)
      const hPrev = solveHeliocentricCometEqj(entry.comet, jdTT - 0.08);
      const hNext = solveHeliocentricCometEqj(entry.comet, jdTT + 0.08);
      equatorialAuToEclipticScene(hPrev.x, hPrev.y, hPrev.z, tmpPrevPos);
      equatorialAuToEclipticScene(hNext.x, hNext.y, hNext.z, tmpNextPos);
      tmpDustDir.copyFrom(tmpPrevPos).subtractInPlace(tmpNextPos); // retrograde (-v_orb)
      if (tmpDustDir.lengthSquared() > 1e-8) {
        tmpDustDir.normalize();
        // Physical radiation-pressure + orbital inertia blend: dust tail lags ~25°–38° behind ion tail
        tmpDustDir.scaleInPlace(0.52).addInPlace(tmpAntiSolar.scale(0.85)).normalize();
      } else {
        tmpDustDir.copyFrom(tmpAntiSolar);
      }
      Quaternion.FromUnitVectorsToRef(upVec, tmpDustDir, tmpQuat);
      if (!entry.dustPivot.rotationQuaternion) {
        entry.dustPivot.rotationQuaternion = tmpQuat.clone();
      } else {
        entry.dustPivot.rotationQuaternion.copyFrom(tmpQuat);
      }
    }

    // Physical inverse-square solar sublimation activity: dramatic near perihelion (<2 AU),
    // faint compact icy coma far from Sun (>5 AU) so distant comets don't clutter outer space.
    const solarFlux = 1 / Math.max(0.35, distanceAU * distanceAU);
    const activity = Math.max(0.28, Math.min(1.85, Math.pow(solarFlux, 0.36) * 1.15));
    const focused = entry.comet.id === selectedId;
    const focusBoost = focused ? 1.25 : 1.0;

    entry.comaBillboard.scaling.setAll((0.68 + activity * 0.65) * focusBoost);
    entry.comaMat.setFloat("uIntensity", Math.min(1.1, (0.52 + activity * 0.42) * (focused ? 1.2 : 1.0)));

    // Ion tail grows sharply inside ~3.5 AU
    const ionScale = activity * focusBoost;
    entry.ionTail.scaling.set(0.6 + activity * 0.35, ionScale, 0.6 + activity * 0.35);

    // Dust tail is prominent near perihelion, gentle further out
    const dustScale = Math.max(0.22, activity * 0.92) * focusBoost;
    entry.dustTail.scaling.set(0.65 + activity * 0.45, dustScale, 0.65 + activity * 0.45);

    return distanceAU;
  };

  const update = (simDate: Date, showComets: boolean, showOrbits: boolean) => {
    elapsedSec += 0.016;
    ionTailMat.setFloat("uTime", elapsedSec);
    dustTailMat.setFloat("uTime", elapsedSec * 0.6);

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
      entry.comaMat.setColor3(
        "uHaloColor",
        focused ? new Color3(0.45, 0.94, 1.0) : new Color3(0.56, 0.86, 1.0),
      );

      // Anti-clutter Progressive Disclosure:
      // Show ONLY the selected comet's full orbital ellipse (never 15 overlapping rainbow ellipses!).
      if (entry.orbitLine) {
        entry.orbitLine.setEnabled(focused && showOrbits);
        entry.orbitLine.alpha = 0.72;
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
        }
      }
    },
    getNode(cometId) {
      return entries.find((e) => e.comet.id === cometId)?.node ?? null;
    },
    dispose() {
      for (const e of entries) {
        e.nucleus.dispose();
        e.comaBillboard.dispose();
        e.comaMat.dispose();
        e.hitTarget.dispose();
        e.ionTail.dispose();
        e.ionPivot.dispose();
        e.dustTail.dispose();
        e.dustPivot.dispose();
        e.orbitLine?.dispose();
        e.node.dispose();
      }
      nucleusMat.dispose();
      ionTailMat.dispose();
      dustTailMat.dispose();
    },
  };
}
