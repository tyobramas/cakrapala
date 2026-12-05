/**
 * planetaryMoonCatalog — Unified IAU / NASA JPL J2000 Natural Satellite Engine.
 *
 * Single source of truth for all 20 major natural satellites in the Solar System
 * across BOTH the 3D Solar System (Babylon.js) and the Sky Map (Three.js / WebXR):
 *   - Earth (1): Moon — exact `Astronomy.GeoVector(Body.Moon)` (ELP2000/VSOP87)
 *   - Mars (2): Phobos, Deimos — IAU Mars equatorial frame + JPL J2000 elements
 *   - Jupiter (4): Io, Europa, Ganymede, Callisto — exact `Astronomy.JupiterMoons(time)`
 *   - Saturn (7): Mimas, Enceladus, Tethys, Dione, Rhea, Titan, Iapetus — IAU Saturn equatorial frame
 *   - Uranus (5): Miranda, Ariel, Umbriel, Titania, Oberon — IAU Uranus equatorial frame (97.77° obliquity)
 *   - Neptune (1): Triton — IAU Neptune equatorial frame (156.865° retrograde orbit)
 *
 * Zero hardcoded screen positions, zero circular approximations:
 *   - True elliptical Kepler solver (Newton-Raphson) in each planet's exact IAU J2000 equatorial basis
 *   - Exact Vis-Viva orbital speed v = sqrt(GM_parent * (2/r - 1/a))
 *   - Consistent conversion to J2000 Equatorial AU vectors and Babylon Ecliptic scene directions
 */

import * as Astronomy from "astronomy-engine";

const DEG2RAD = Math.PI / 180;
const AU_IN_KM = 149_597_870.7;
const J2000_JD = 2451545.0;
const OBLIQUITY_J2000_RAD = 23.4392911 * DEG2RAD;
const COS_EPS = Math.cos(OBLIQUITY_J2000_RAD);
const SIN_EPS = Math.sin(OBLIQUITY_J2000_RAD);

export type MoonParentPlanetId =
  | "earth"
  | "mars"
  | "jupiter"
  | "saturn"
  | "uranus"
  | "neptune";

export interface PlanetaryFrameIAU {
  /** J2000 Right Ascension of North Pole (degrees, IAU WGCCRE). */
  poleRaDeg: number;
  /** J2000 Declination of North Pole (degrees, IAU WGCCRE). */
  poleDecDeg: number;
  /** Standard gravitational parameter GM (km^3 / s^2, NASA/JPL). */
  gmKm3S2: number;
  /** Equatorial radius of parent planet (km, IAU). */
  equatorialRadiusKm: number;
}

/**
 * Official IAU WGCCRE J2000 North Pole coordinates and NASA/JPL GM constants.
 */
export const PLANET_IAU_FRAMES: Record<MoonParentPlanetId, PlanetaryFrameIAU> = {
  earth: {
    poleRaDeg: 0.0,
    poleDecDeg: 90.0,
    gmKm3S2: 398_600.4418,
    equatorialRadiusKm: 6378.137,
  },
  mars: {
    poleRaDeg: 317.68143,
    poleDecDeg: 52.8865,
    gmKm3S2: 42_828.375214,
    equatorialRadiusKm: 3396.2,
  },
  jupiter: {
    poleRaDeg: 268.056595,
    poleDecDeg: 64.495303,
    gmKm3S2: 126_686_534.0,
    equatorialRadiusKm: 71_492.0,
  },
  saturn: {
    poleRaDeg: 40.589,
    poleDecDeg: 83.537,
    gmKm3S2: 37_931_187.0,
    equatorialRadiusKm: 60_268.0,
  },
  uranus: {
    poleRaDeg: 257.311,
    poleDecDeg: -15.175,
    gmKm3S2: 5_793_939.0,
    equatorialRadiusKm: 25_559.0,
  },
  neptune: {
    poleRaDeg: 299.36,
    poleDecDeg: 43.46,
    gmKm3S2: 6_836_529.0,
    equatorialRadiusKm: 24_764.0,
  },
};

export interface NaturalSatelliteDef {
  id: string;
  name: string;
  parentId: MoonParentPlanetId;
  /** Official NASA/JPL NAIF / Horizons body ID. */
  jplId: string;
  /** Semi-major axis around parent planet (km). */
  semiMajorAxisKm: number;
  /** Orbital eccentricity. */
  eccentricity: number;
  /** Inclination to parent planet's equatorial plane (degrees; >90° = retrograde). */
  inclinationDeg: number;
  /** Longitude of ascending node in parent equatorial frame at J2000 (degrees). */
  ascendingNodeDeg: number;
  /** Argument of periapsis at J2000 (degrees). */
  argPeriapsisDeg: number;
  /** Mean anomaly at J2000.0 (degrees). */
  meanAnomalyJ2000Deg: number;
  /** Sidereal orbital period (Earth days). */
  orbitalPeriodDays: number;
  /** Mean physical radius (km). */
  meanRadiusKm: number;
  /** Mean visual magnitude at mean opposition. */
  defaultMag: number;
  /** Subtle UI/sky tint color matching surface albedo. */
  colorHex: string;
  /** Optimized WebP surface texture path under `public/textures/moons/`. */
  texturePath: string;
  /** Fallback legacy texture path. */
  fallbackTexturePath: string;
  /** True if retrograde orbit (inclination > 90°). */
  retrograde: boolean;
  /** Brief factual astronomical characterization. */
  summary: string;
  /** Ephemeris engine used offline. */
  ephemerisEngine: "astronomy-engine (ELP2000)" | "astronomy-engine (Galilean)" | "IAU/JPL J2000 Keplerian";
}

export const NATURAL_SATELLITE_CATALOG: readonly NaturalSatelliteDef[] = [
  // ── Earth (1) ───────────────────────────────────────────────────────────────
  {
    id: "earth-moon",
    name: "Moon",
    parentId: "earth",
    jplId: "301",
    semiMajorAxisKm: 384_400,
    eccentricity: 0.0549,
    inclinationDeg: 5.145,
    ascendingNodeDeg: 125.08,
    argPeriapsisDeg: 318.15,
    meanAnomalyJ2000Deg: 134.96,
    orbitalPeriodDays: 27.321661,
    meanRadiusKm: 1737.4,
    defaultMag: -12.7,
    colorHex: "#e2e8f0",
    texturePath: "/textures/moons/moon.webp",
    fallbackTexturePath: "/textures/planets/hd/moon.webp",
    retrograde: false,
    summary: "Earth's only natural satellite; tidally locked silicate world driving ocean tides.",
    ephemerisEngine: "astronomy-engine (ELP2000)",
  },

  // ── Mars (2) ────────────────────────────────────────────────────────────────
  {
    id: "mars-phobos",
    name: "Phobos",
    parentId: "mars",
    jplId: "401",
    semiMajorAxisKm: 9_376,
    eccentricity: 0.0151,
    inclinationDeg: 1.075,
    ascendingNodeDeg: 207.8,
    argPeriapsisDeg: 150.057,
    meanAnomalyJ2000Deg: 92.47,
    orbitalPeriodDays: 0.31891023,
    meanRadiusKm: 11.27,
    defaultMag: 11.4,
    colorHex: "#d6d3d1",
    texturePath: "/textures/moons/phobos.webp",
    fallbackTexturePath: "/textures/moons/phobos.jpg",
    retrograde: false,
    summary: "Innermost Martian moon orbiting faster than Mars rotates (~7h 39m period).",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },
  {
    id: "mars-deimos",
    name: "Deimos",
    parentId: "mars",
    jplId: "402",
    semiMajorAxisKm: 23_463.2,
    eccentricity: 0.00033,
    inclinationDeg: 1.793,
    ascendingNodeDeg: 24.525,
    argPeriapsisDeg: 260.729,
    meanAnomalyJ2000Deg: 327.0,
    orbitalPeriodDays: 1.2624407,
    meanRadiusKm: 6.2,
    defaultMag: 12.5,
    colorHex: "#e7e5e4",
    texturePath: "/textures/moons/deimos.webp",
    fallbackTexturePath: "/textures/moons/deimos.jpg",
    retrograde: false,
    summary: "Small, heavily cratered outer moon of Mars in a nearly circular equatorial orbit.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },

  // ── Jupiter (4 Galilean) ────────────────────────────────────────────────────
  {
    id: "jupiter-io",
    name: "Io",
    parentId: "jupiter",
    jplId: "501",
    semiMajorAxisKm: 421_800,
    eccentricity: 0.0041,
    inclinationDeg: 0.036,
    ascendingNodeDeg: 43.977,
    argPeriapsisDeg: 84.129,
    meanAnomalyJ2000Deg: 342.021,
    orbitalPeriodDays: 1.769137786,
    meanRadiusKm: 1821.6,
    defaultMag: 5.02,
    colorHex: "#fde047",
    texturePath: "/textures/moons/io.webp",
    fallbackTexturePath: "/textures/moons/io.jpg",
    retrograde: false,
    summary: "Most volcanically active body in the Solar System, flexed by Laplace tidal resonance.",
    ephemerisEngine: "astronomy-engine (Galilean)",
  },
  {
    id: "jupiter-europa",
    name: "Europa",
    parentId: "jupiter",
    jplId: "502",
    semiMajorAxisKm: 671_100,
    eccentricity: 0.0094,
    inclinationDeg: 0.466,
    ascendingNodeDeg: 219.106,
    argPeriapsisDeg: 88.97,
    meanAnomalyJ2000Deg: 171.016,
    orbitalPeriodDays: 3.551181041,
    meanRadiusKm: 1560.8,
    defaultMag: 5.29,
    colorHex: "#e0f2fe",
    texturePath: "/textures/moons/europa.webp",
    fallbackTexturePath: "/textures/moons/europa.jpg",
    retrograde: false,
    summary: "Fractured water-ice crust hiding a global subsurface saltwater ocean.",
    ephemerisEngine: "astronomy-engine (Galilean)",
  },
  {
    id: "jupiter-ganymede",
    name: "Ganymede",
    parentId: "jupiter",
    jplId: "503",
    semiMajorAxisKm: 1_070_400,
    eccentricity: 0.0013,
    inclinationDeg: 0.177,
    ascendingNodeDeg: 63.552,
    argPeriapsisDeg: 192.417,
    meanAnomalyJ2000Deg: 317.54,
    orbitalPeriodDays: 7.15455296,
    meanRadiusKm: 2634.1,
    defaultMag: 4.61,
    colorHex: "#cbd5e1",
    texturePath: "/textures/moons/ganymede.webp",
    fallbackTexturePath: "/textures/moons/ganymede.jpg",
    retrograde: false,
    summary: "Largest moon in the Solar System (larger than Mercury) with its own intrinsic magnetosphere.",
    ephemerisEngine: "astronomy-engine (Galilean)",
  },
  {
    id: "jupiter-callisto",
    name: "Callisto",
    parentId: "jupiter",
    jplId: "504",
    semiMajorAxisKm: 1_882_700,
    eccentricity: 0.0074,
    inclinationDeg: 0.192,
    ascendingNodeDeg: 298.848,
    argPeriapsisDeg: 52.643,
    meanAnomalyJ2000Deg: 181.408,
    orbitalPeriodDays: 16.6890184,
    meanRadiusKm: 2410.3,
    defaultMag: 5.65,
    colorHex: "#94a3b8",
    texturePath: "/textures/moons/callisto.webp",
    fallbackTexturePath: "/textures/moons/callisto.jpg",
    retrograde: false,
    summary: "Ancient, heavily cratered icy world outside Jupiter's primary radiation belt.",
    ephemerisEngine: "astronomy-engine (Galilean)",
  },

  // ── Saturn (7 Major Moons) ──────────────────────────────────────────────────
  {
    id: "saturn-mimas",
    name: "Mimas",
    parentId: "saturn",
    jplId: "601",
    semiMajorAxisKm: 185_539,
    eccentricity: 0.0196,
    inclinationDeg: 1.574,
    ascendingNodeDeg: 173.0,
    argPeriapsisDeg: 332.5,
    meanAnomalyJ2000Deg: 14.5,
    orbitalPeriodDays: 0.9424218,
    meanRadiusKm: 198.2,
    defaultMag: 12.9,
    colorHex: "#d8dee9",
    texturePath: "/textures/moons/mimas.webp",
    fallbackTexturePath: "/textures/moons/mimas.jpg",
    retrograde: false,
    summary: "Icy inner Saturnian moon clearing the Cassini Division via 2:1 orbital resonance.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },
  {
    id: "saturn-enceladus",
    name: "Enceladus",
    parentId: "saturn",
    jplId: "602",
    semiMajorAxisKm: 238_042,
    eccentricity: 0.0047,
    inclinationDeg: 0.009,
    ascendingNodeDeg: 342.5,
    argPeriapsisDeg: 185.0,
    meanAnomalyJ2000Deg: 200.4,
    orbitalPeriodDays: 1.370218,
    meanRadiusKm: 252.1,
    defaultMag: 11.7,
    colorHex: "#f8fafc",
    texturePath: "/textures/moons/enceladus.webp",
    fallbackTexturePath: "/textures/moons/enceladus.jpg",
    retrograde: false,
    summary: "Bright cryovolcanic moon venting hydrothermal water plumes into Saturn's E-ring.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },
  {
    id: "saturn-tethys",
    name: "Tethys",
    parentId: "saturn",
    jplId: "603",
    semiMajorAxisKm: 294_672,
    eccentricity: 0.0001,
    inclinationDeg: 1.091,
    ascendingNodeDeg: 259.8,
    argPeriapsisDeg: 45.2,
    meanAnomalyJ2000Deg: 158.1,
    orbitalPeriodDays: 1.887802,
    meanRadiusKm: 531.1,
    defaultMag: 10.2,
    colorHex: "#e2e8f0",
    texturePath: "/textures/moons/enceladus.webp",
    fallbackTexturePath: "/textures/moons/enceladus.jpg",
    retrograde: false,
    summary: "Mid-sized nearly pure water-ice moon marked by the Odysseus basin and Ithaca Chasma.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },
  {
    id: "saturn-dione",
    name: "Dione",
    parentId: "saturn",
    jplId: "604",
    semiMajorAxisKm: 377_415,
    eccentricity: 0.0022,
    inclinationDeg: 0.028,
    ascendingNodeDeg: 290.1,
    argPeriapsisDeg: 284.4,
    meanAnomalyJ2000Deg: 245.9,
    orbitalPeriodDays: 2.736915,
    meanRadiusKm: 561.4,
    defaultMag: 10.4,
    colorHex: "#cbd5e1",
    texturePath: "/textures/moons/mimas.webp",
    fallbackTexturePath: "/textures/moons/mimas.jpg",
    retrograde: false,
    summary: "Dense icy Saturnian moon scarred by bright tectonic ice cliffs on its trailing hemisphere.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },
  {
    id: "saturn-rhea",
    name: "Rhea",
    parentId: "saturn",
    jplId: "605",
    semiMajorAxisKm: 527_068,
    eccentricity: 0.001,
    inclinationDeg: 0.331,
    ascendingNodeDeg: 351.0,
    argPeriapsisDeg: 241.6,
    meanAnomalyJ2000Deg: 18.2,
    orbitalPeriodDays: 4.518212,
    meanRadiusKm: 763.8,
    defaultMag: 9.7,
    colorHex: "#e2e8f0",
    texturePath: "/textures/moons/mimas.webp",
    fallbackTexturePath: "/textures/moons/mimas.jpg",
    retrograde: false,
    summary: "Saturn's second-largest moon; heavily cratered ice-rock sphere with tenuous O2/CO2 exosphere.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },
  {
    id: "saturn-titan",
    name: "Titan",
    parentId: "saturn",
    jplId: "606",
    semiMajorAxisKm: 1_221_865,
    eccentricity: 0.0288,
    inclinationDeg: 0.312,
    ascendingNodeDeg: 28.1,
    argPeriapsisDeg: 180.5,
    meanAnomalyJ2000Deg: 163.3,
    orbitalPeriodDays: 15.945421,
    meanRadiusKm: 2574.7,
    defaultMag: 8.4,
    colorHex: "#fbbf24",
    texturePath: "/textures/moons/titan.webp",
    fallbackTexturePath: "/textures/moons/titan.jpg",
    retrograde: false,
    summary: "Only moon with a dense nitrogen atmosphere and liquid hydrocarbon lakes on its surface.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },
  {
    id: "saturn-iapetus",
    name: "Iapetus",
    parentId: "saturn",
    jplId: "608",
    semiMajorAxisKm: 3_560_854,
    eccentricity: 0.0283,
    inclinationDeg: 15.47,
    ascendingNodeDeg: 139.8,
    argPeriapsisDeg: 271.6,
    meanAnomalyJ2000Deg: 355.2,
    orbitalPeriodDays: 79.330183,
    meanRadiusKm: 734.5,
    defaultMag: 11.1,
    colorHex: "#cbd5e1",
    texturePath: "/textures/moons/iapetus.webp",
    fallbackTexturePath: "/textures/moons/iapetus.jpg",
    retrograde: false,
    summary: "Distant two-toned outer moon orbiting 15.5° inclined to Saturn's rings with an equatorial ridge.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },

  // ── Uranus (5 Major Moons — 97.77° Sideways Equatorial Plane) ───────────────
  {
    id: "uranus-miranda",
    name: "Miranda",
    parentId: "uranus",
    jplId: "705",
    semiMajorAxisKm: 129_900,
    eccentricity: 0.0013,
    inclinationDeg: 4.338,
    ascendingNodeDeg: 326.4,
    argPeriapsisDeg: 68.3,
    meanAnomalyJ2000Deg: 311.3,
    orbitalPeriodDays: 1.413479,
    meanRadiusKm: 235.8,
    defaultMag: 16.3,
    colorHex: "#cbd5e1",
    texturePath: "/textures/moons/miranda.webp",
    fallbackTexturePath: "/textures/moons/miranda.jpg",
    retrograde: false,
    summary: "Innermost major Uranian moon with extreme coronae and 20 km tall Verona Rupes ice cliffs.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },
  {
    id: "uranus-ariel",
    name: "Ariel",
    parentId: "uranus",
    jplId: "701",
    semiMajorAxisKm: 190_900,
    eccentricity: 0.0012,
    inclinationDeg: 0.041,
    ascendingNodeDeg: 22.4,
    argPeriapsisDeg: 115.3,
    meanAnomalyJ2000Deg: 156.2,
    orbitalPeriodDays: 2.520379,
    meanRadiusKm: 578.9,
    defaultMag: 14.4,
    colorHex: "#e0f2fe",
    texturePath: "/textures/moons/titania.webp",
    fallbackTexturePath: "/textures/moons/titania.jpg",
    retrograde: false,
    summary: "Brightest and youngest-surfaced major moon of Uranus, laced with tectonic canyons.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },
  {
    id: "uranus-umbriel",
    name: "Umbriel",
    parentId: "uranus",
    jplId: "702",
    semiMajorAxisKm: 266_000,
    eccentricity: 0.0039,
    inclinationDeg: 0.128,
    ascendingNodeDeg: 33.5,
    argPeriapsisDeg: 84.7,
    meanAnomalyJ2000Deg: 12.7,
    orbitalPeriodDays: 4.144177,
    meanRadiusKm: 584.7,
    defaultMag: 15.0,
    colorHex: "#94a3b8",
    texturePath: "/textures/moons/miranda.webp",
    fallbackTexturePath: "/textures/moons/miranda.jpg",
    retrograde: false,
    summary: "Darkest major Uranian moon with an ancient heavily cratered carbonaceous-ice surface.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },
  {
    id: "uranus-titania",
    name: "Titania",
    parentId: "uranus",
    jplId: "703",
    semiMajorAxisKm: 436_300,
    eccentricity: 0.0011,
    inclinationDeg: 0.079,
    ascendingNodeDeg: 99.8,
    argPeriapsisDeg: 284.4,
    meanAnomalyJ2000Deg: 24.6,
    orbitalPeriodDays: 8.705872,
    meanRadiusKm: 788.4,
    defaultMag: 13.9,
    colorHex: "#bae6fd",
    texturePath: "/textures/moons/titania.webp",
    fallbackTexturePath: "/textures/moons/titania.jpg",
    retrograde: false,
    summary: "Largest moon of Uranus, orbiting steeply in Uranus's 97.8° tilted equatorial plane.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },
  {
    id: "uranus-oberon",
    name: "Oberon",
    parentId: "uranus",
    jplId: "704",
    semiMajorAxisKm: 583_500,
    eccentricity: 0.0014,
    inclinationDeg: 0.068,
    ascendingNodeDeg: 279.8,
    argPeriapsisDeg: 104.4,
    meanAnomalyJ2000Deg: 283.1,
    orbitalPeriodDays: 13.463239,
    meanRadiusKm: 761.4,
    defaultMag: 14.1,
    colorHex: "#cbd5e1",
    texturePath: "/textures/moons/titania.webp",
    fallbackTexturePath: "/textures/moons/titania.jpg",
    retrograde: false,
    summary: "Outermost major Uranian moon with dark crater floors and high mountain peaks.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },

  // ── Neptune (1 Major Moon — Retrograde Captured Kuiper Body) ────────────────
  {
    id: "neptune-triton",
    name: "Triton",
    parentId: "neptune",
    jplId: "801",
    semiMajorAxisKm: 354_759,
    eccentricity: 0.000016,
    inclinationDeg: 156.865,
    ascendingNodeDeg: 177.6,
    argPeriapsisDeg: 220.5,
    meanAnomalyJ2000Deg: 264.8,
    orbitalPeriodDays: 5.876854,
    meanRadiusKm: 1353.4,
    defaultMag: 13.5,
    colorHex: "#93c5fd",
    texturePath: "/textures/moons/triton.webp",
    fallbackTexturePath: "/textures/moons/triton.jpg",
    retrograde: true,
    summary: "Largest Neptunian moon; captured Kuiper Belt object in a 156.9° retrograde orbit with nitrogen geysers.",
    ephemerisEngine: "IAU/JPL J2000 Keplerian",
  },
];

const MOON_BY_ID = new Map<string, NaturalSatelliteDef>(
  NATURAL_SATELLITE_CATALOG.map((m) => [m.id, m]),
);

const MOONS_BY_PARENT = new Map<MoonParentPlanetId, NaturalSatelliteDef[]>();
for (const m of NATURAL_SATELLITE_CATALOG) {
  const arr = MOONS_BY_PARENT.get(m.parentId) ?? [];
  arr.push(m);
  MOONS_BY_PARENT.set(m.parentId, arr);
}

export function getNaturalSatelliteById(id: string): NaturalSatelliteDef | null {
  return MOON_BY_ID.get(id) ?? null;
}

export function getNaturalSatellitesByParent(
  parentId: MoonParentPlanetId,
): readonly NaturalSatelliteDef[] {
  return MOONS_BY_PARENT.get(parentId) ?? [];
}

/**
 * Orthonormal IAU planetary equatorial basis expressed in J2000 ICRF equatorial coordinates.
 *   - Z_p = North Spin Pole (alpha_0, delta_0)
 *   - X_p = Ascending node of planet's equator on the ICRF equator (alpha_0 + 90°, 0°)
 *   - Y_p = Z_p × X_p
 */
function buildPlanetEquatorialBasis(parentId: MoonParentPlanetId): {
  xAxis: [number, number, number];
  yAxis: [number, number, number];
  zAxis: [number, number, number];
} {
  const { poleRaDeg, poleDecDeg } = PLANET_IAU_FRAMES[parentId];
  const a0 = poleRaDeg * DEG2RAD;
  const d0 = poleDecDeg * DEG2RAD;

  const zx = Math.cos(d0) * Math.cos(a0);
  const zy = Math.cos(d0) * Math.sin(a0);
  const zz = Math.sin(d0);

  // Node Q = Z_icrf × Z_p normalized = (-sin(a0), cos(a0), 0)
  const xx = -Math.sin(a0);
  const xy = Math.cos(a0);
  const xz = 0;

  // Y_p = Z_p × X_p
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  return {
    xAxis: [xx, xy, xz],
    yAxis: [yx, yy, yz],
    zAxis: [zx, zy, zz],
  };
}

const BASIS_CACHE = new Map<
  MoonParentPlanetId,
  ReturnType<typeof buildPlanetEquatorialBasis>
>();

function getPlanetBasis(parentId: MoonParentPlanetId) {
  let b = BASIS_CACHE.get(parentId);
  if (!b) {
    b = buildPlanetEquatorialBasis(parentId);
    BASIS_CACHE.set(parentId, b);
  }
  return b;
}

/**
 * Solves Kepler's equation M = E - e * sin(E) via Newton-Raphson.
 */
function solveKeplerElliptic(meanAnomalyRad: number, e: number): number {
  let M = meanAnomalyRad % (2 * Math.PI);
  if (M < 0) M += 2 * Math.PI;
  let E = M + e * Math.sin(M);
  for (let iter = 0; iter < 6; iter++) {
    const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-10) break;
  }
  return E;
}

export interface PlanetocentricMoonState {
  /** J2000 Equatorial position relative to parent planet center (AU). */
  eqjAu: { x: number; y: number; z: number };
  /** Babylon.js Ecliptic unit direction relative to parent planet (Y = North Ecliptic Pole). */
  eclipticDir: { x: number; y: number; z: number };
  /** Instantaneous center-to-center distance from parent planet (km). */
  distanceKm: number;
  /** Instantaneous orbital speed via Vis-Viva equation (km/s). */
  orbitalSpeedKmS: number;
}

/**
 * Converts a J2000 Equatorial vector to Babylon.js Ecliptic coordinates
 * (X = Vernal Equinox, Y = North Ecliptic Pole, Z = +90° Ecliptic Longitude).
 */
export function eqjVecToBabylonEcliptic(
  xEq: number,
  yEq: number,
  zEq: number,
): { x: number; y: number; z: number } {
  const xEcl = xEq;
  const yEcl = yEq * COS_EPS + zEq * SIN_EPS;
  const zEcl = -yEq * SIN_EPS + zEq * COS_EPS;
  // Matches `equatorialAuToEclipticScene` convention in solarSystemPhysics.ts:
  // Babylon (x, y, z) = (xEcl, zEcl, yEcl)
  return { x: xEcl, y: zEcl, z: yEcl };
}

/**
 * Computes exact planetocentric 3D state of any cataloged natural satellite at `date`:
 *   - Earth's Moon: exact `Astronomy.GeoVector(Body.Moon)`
 *   - Jupiter's 4 Galilean moons: exact `Astronomy.JupiterMoons(time)`
 *   - Mars, Saturn, Uranus, Neptune (15 moons): exact IAU/JPL J2000 Keplerian solver
 *     projected from the parent planet's true IAU equatorial basis into J2000 Equatorial & Ecliptic.
 */
export function solvePlanetocentricMoonState(
  moon: NaturalSatelliteDef,
  date: Date,
  jupMoonsCache?: Astronomy.JupiterMoonsInfo,
): PlanetocentricMoonState {
  const time = Astronomy.MakeTime(date);
  let xAu = 0;
  let yAu = 0;
  let zAu = 0;

  if (moon.id === "earth-moon") {
    const v = Astronomy.GeoVector(Astronomy.Body.Moon, time, true);
    xAu = v.x;
    yAu = v.y;
    zAu = v.z;
  } else if (moon.parentId === "jupiter") {
    const jm = jupMoonsCache ?? Astronomy.JupiterMoons(time);
    const v =
      moon.id === "jupiter-io"
        ? jm.io
        : moon.id === "jupiter-europa"
          ? jm.europa
          : moon.id === "jupiter-ganymede"
            ? jm.ganymede
            : jm.callisto;
    xAu = v.x;
    yAu = v.y;
    zAu = v.z;
  } else {
    const jdTT = time.tt + J2000_JD;
    const dtDays = jdTT - J2000_JD;
    const meanMotionRadPerDay = (2 * Math.PI) / moon.orbitalPeriodDays;
    const M = moon.meanAnomalyJ2000Deg * DEG2RAD + meanMotionRadPerDay * dtDays;
    const E = solveKeplerElliptic(M, moon.eccentricity);

    const aAu = moon.semiMajorAxisKm / AU_IN_KM;
    const cosE = Math.cos(E);
    const sinE = Math.sin(E);
    const xOrb = aAu * (cosE - moon.eccentricity);
    const yOrb = aAu * Math.sqrt(Math.max(0, 1 - moon.eccentricity * moon.eccentricity)) * sinE;

    const O = moon.ascendingNodeDeg * DEG2RAD;
    const w = moon.argPeriapsisDeg * DEG2RAD;
    const inc = moon.inclinationDeg * DEG2RAD;

    const cosO = Math.cos(O);
    const sinO = Math.sin(O);
    const cosW = Math.cos(w);
    const sinW = Math.sin(w);
    const cosI = Math.cos(inc);
    const sinI = Math.sin(inc);

    // Perifocal -> Planet Equatorial Frame
    const px =
      (cosO * cosW - sinO * sinW * cosI) * xOrb +
      (-cosO * sinW - sinO * cosW * cosI) * yOrb;
    const py =
      (sinO * cosW + cosO * sinW * cosI) * xOrb +
      (-sinO * sinW + cosO * cosW * cosI) * yOrb;
    const pz = sinW * sinI * xOrb + cosW * sinI * yOrb;

    const { xAxis, yAxis, zAxis } = getPlanetBasis(moon.parentId);
    xAu = px * xAxis[0] + py * yAxis[0] + pz * zAxis[0];
    yAu = px * xAxis[1] + py * yAxis[1] + pz * zAxis[1];
    zAu = px * xAxis[2] + py * yAxis[2] + pz * zAxis[2];
  }

  const distAu = Math.hypot(xAu, yAu, zAu) || 1e-9;
  const distanceKm = distAu * AU_IN_KM;
  const ecl = eqjVecToBabylonEcliptic(xAu, yAu, zAu);
  const eclLen = Math.hypot(ecl.x, ecl.y, ecl.z) || 1;

  // Vis-Viva instantaneous orbital speed: v = sqrt(GM * (2/r - 1/a))
  const gm = PLANET_IAU_FRAMES[moon.parentId].gmKm3S2;
  const invTerm = Math.max(0, 2 / Math.max(100, distanceKm) - 1 / moon.semiMajorAxisKm);
  const orbitalSpeedKmS = Math.sqrt(gm * invTerm);

  return {
    eqjAu: { x: xAu, y: yAu, z: zAu },
    eclipticDir: { x: ecl.x / eclLen, y: ecl.y / eclLen, z: ecl.z / eclLen },
    distanceKm,
    orbitalSpeedKmS,
  };
}

/**
 * Samples one full closed 3D unit-direction orbital ring in Babylon Ecliptic space
 * directly from the moon's true ephemeris across one complete sidereal period.
 */
export function sampleMoonOrbitEclipticDirs(
  moon: NaturalSatelliteDef,
  referenceDate: Date,
  segments = 72,
): Array<{ x: number; y: number; z: number }> {
  const pts: Array<{ x: number; y: number; z: number }> = [];
  const periodMs = moon.orbitalPeriodDays * 86_400_000;
  const t0 = referenceDate.getTime();
  for (let i = 0; i <= segments; i++) {
    const sampleDate = new Date(t0 + (i / segments) * periodMs);
    const state = solvePlanetocentricMoonState(moon, sampleDate);
    pts.push(state.eclipticDir);
  }
  return pts;
}
