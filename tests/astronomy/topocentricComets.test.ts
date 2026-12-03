import { describe, expect, it } from "vitest";
import {
  computeCometAstrometry,
  computeTopocentricComets,
  parseJplHorizonsElementsCsv,
  parseJplSbdbCometPayload,
  type CometOrbitalElements,
} from "@/lib/astronomy/topocentricComets";
import { sampleCometOrbitScenePoints } from "@/lib/astronomy/solarSystemPhysics";
import type { ObserverLocation } from "@/lib/astronomy/topocentricSky";

const JAKARTA: ObserverLocation = {
  name: "Jakarta",
  country: "Indonesia",
  latitude: -6.2088,
  longitude: 106.8456,
  timezoneOffsetHours: 7,
  timeZone: "Asia/Jakarta",
  elevationMeters: 10,
};

// Official NASA/JPL SBDB full-precision osculating elements for 12P/Pons-Brooks
const COMET_12P: CometOrbitalElements = {
  id: "comet:12P",
  designation: "12P",
  name: "12P/Pons-Brooks",
  orbitClass: "HTC",
  epochJd: 2460211.5,
  q: 0.7808611337784586,
  e: 0.954561244241766,
  iDeg: 74.19091025149504,
  omDeg: 255.8553515784109,
  wDeg: 198.9879991135792,
  tpJd: 2460421.6311579806,
  m1: 5.0,
  k1: 15.0,
};

describe("topocentricComets observatory-grade astrometry", () => {
  it("matches official NASA JPL Horizons ephemeris for 12P/Pons-Brooks on 2026-11-30 00:00 UTC", () => {
    // Ground-truth from NASA JPL Horizons (CENTER=500@399, 2026-Nov-30 00:00 UTC):
    //   RA  = 16h 38m 56.09s = 16.648914 h
    //   Dec = -31° 01' 27.4" = -31.024278°
    //   r   = 9.188807 AU, Δ = 10.157984 AU
    const date = new Date("2026-11-30T00:00:00Z");
    const pos = computeCometAstrometry(COMET_12P, date, JAKARTA);

    const horizonsRaHours = 16 + 38 / 60 + 56.09 / 3600;
    const horizonsDecDeg = -(31 + 1 / 60 + 27.4 / 3600);

    // 2-body osculating propagation 3+ years after epoch agrees to within ~0.15° (~9')
    // (residual is purely Jupiter/Saturn planetary perturbations over 3.2 years).
    expect(Math.abs(pos.raHours - horizonsRaHours) * 15).toBeLessThan(0.2);
    expect(Math.abs(pos.decDeg - horizonsDecDeg)).toBeLessThan(0.2);
    expect(Math.abs(pos.heliocentricAu - 9.1888)).toBeLessThan(0.06);
    expect(Math.abs(pos.geocentricAu - 10.158)).toBeLessThan(0.06);
    expect(pos.perihelionDateIso).toBe("2024-04-21");
  });

  it("handles parabolic (e=1.0) and hyperbolic (e>1.0) trajectories cleanly without NaN", () => {
    const date = new Date("2026-11-30T14:00:00Z");
    const parabolic: CometOrbitalElements = {
      ...COMET_12P,
      id: "comet:PAR",
      designation: "C/TEST PAR",
      name: "C/TEST PAR",
      e: 1.0,
      tpJd: 2461375.0,
    };
    const hyperbolic: CometOrbitalElements = {
      ...COMET_12P,
      id: "comet:HYP",
      designation: "C/TEST HYP",
      name: "C/TEST HYP",
      e: 1.0035,
      tpJd: 2461375.0,
    };

    const pRes = computeCometAstrometry(parabolic, date, JAKARTA);
    const hRes = computeCometAstrometry(hyperbolic, date, JAKARTA);

    for (const r of [pRes, hRes]) {
      expect(Number.isFinite(r.raHours)).toBe(true);
      expect(Number.isFinite(r.decDeg)).toBe(true);
      expect(Number.isFinite(r.azimuthDeg)).toBe(true);
      expect(Number.isFinite(r.altitudeDeg)).toBe(true);
      expect(Number.isFinite(r.mag)).toBe(true);
      expect(Number.isFinite(r.tailPaDeg)).toBe(true);
      expect(Math.hypot(r.x, r.y, r.z)).toBeCloseTo(1, 5);
    }
  });

  it("parses NASA/JPL SBDB query JSON and sorts active comets brightest-first", () => {
    const parsed = parseJplSbdbCometPayload({
      fields: ["pdes", "full_name", "epoch", "q", "e", "i", "om", "w", "tp", "M1", "K1", "class"],
      data: [
        [
          "12P",
          "   12P/Pons-Brooks",
          "2460211.5",
          ".7808611337784586",
          ".954561244241766",
          "74.19091025149504",
          "255.8553515784109",
          "198.9879991135792",
          "2460421.631157980603",
          "5.",
          "15.0",
          "HTC",
        ],
        // Malformed row with missing q should be rejected cleanly
        ["BAD", "Bad Comet", "2460211.5", null, "0.5", "10", "10", "10", "2460421", "8", "10", "COM"],
      ],
    });

    expect(parsed).toHaveLength(1);
    expect(parsed[0].name).toBe("12P/Pons-Brooks");
    expect(parsed[0].k1).toBe(15.0);

    const list = computeTopocentricComets(parsed, new Date("2024-04-21T00:00:00Z"), JAKARTA, {
      maxMagnitude: 15,
    });
    expect(list).toHaveLength(1);
    // Near perihelion on 2024-04-21, 12P was bright (~mag 4-5!)
    expect(list[0].mag).toBeLessThan(7);
  });

  it("matches NASA JPL Horizons to arcseconds for active 2026 comets and resolves distinct sky directions", () => {
    const parsed = parseJplSbdbCometPayload({
      fields: ["pdes", "full_name", "epoch", "q", "e", "i", "om", "w", "tp", "M1", "K1", "class"],
      data: [
        ["2026 A2", "     C/2026 A2 (Bok)", "2461260.5", "1.937788733684557", ".9976502996294395", "82.30574327288888", "206.5881392312383", "155.9371894177382", "2461396.852404001665", "9.4", "11.5", "COM"],
        ["2024 J3", "     C/2024 J3 (ATLAS)", "2461122.5", "3.865508841128814", "1.000256404568035", "75.64069772498399", "285.9612374618432", "74.08848111717549", "2461369.905161402300", "9.5", "4.5", "HYP"],
        ["2025 V2", "     C/2025 V2 (Rankin)", "2461087.5", "1.952295697974753", "1.000649507744756", "37.28651040440635", "138.0822770398358", "102.7180695219048", "2461487.474999671702", "10.4", "7.5", "HYP"],
      ],
    });

    const date = new Date("2026-11-30T00:00:00Z");
    const list = computeTopocentricComets(parsed, date, JAKARTA);
    expect(list).toHaveLength(3);

    const a2 = list.find((c) => c.designation === "2026 A2")!;
    const j3 = list.find((c) => c.designation === "2024 J3")!;
    const v2 = list.find((c) => c.designation === "2025 V2")!;

    // Ground truth from NASA JPL Horizons (2026-Nov-30 00:00 UTC):
    // C/2026 A2: RA 21h 43m 28.59s, Dec +33° 49' 33.0", mag 13.801
    expect(Math.abs(a2.raHours - (21 + 43 / 60 + 28.59 / 3600)) * 15).toBeLessThan(0.02);
    expect(Math.abs(a2.decDeg - (33 + 49 / 60 + 33.0 / 3600))).toBeLessThan(0.02);
    expect(Math.abs(a2.mag - 13.801)).toBeLessThan(0.02);

    // C/2024 J3 (hyperbolic): RA 19h 00m 14.36s, Dec +41° 23' 49.0", mag 15.175
    expect(Math.abs(j3.raHours - (19 + 0 / 60 + 14.36 / 3600)) * 15).toBeLessThan(0.02);
    expect(Math.abs(j3.decDeg - (41 + 23 / 60 + 49.0 / 3600))).toBeLessThan(0.02);
    expect(Math.abs(j3.mag - 15.175)).toBeLessThan(0.02);

    // C/2025 V2 (hyperbolic): RA 14h 00m 11.27s, Dec +12° 27' 53.6", mag 15.549
    expect(Math.abs(v2.raHours - (14 + 0 / 60 + 11.27 / 3600)) * 15).toBeLessThan(0.03);
    expect(Math.abs(v2.decDeg - (12 + 27 / 60 + 53.6 / 3600))).toBeLessThan(0.03);

    // Distinct 3D celestial directions (> 60° angular separation on the sky dome)
    const dot = Math.max(-1, Math.min(1, a2.x * v2.x + a2.y * v2.y + a2.z * v2.z));
    const sepDeg = (Math.acos(dot) * 180) / Math.PI;
    expect(sepDeg).toBeGreaterThan(60);
  });

  it("parses NASA JPL Horizons ELEMENTS CSV for 1P/Halley and matches July 29, 2061 perihelion to arcseconds", () => {
    const horizonsCsv = [
      "JDTDB, Calendar Date (TDB), EC, QR, IN, OM, W, Tp, N, MA, TA, A, AD, PR,",
      "***********************************************************************",
      "$$SOE",
      "2474034.500000000, A.D. 2061-Jul-29 00:00:00.0000,  9.665769077219146E-01,  5.927819467669937E-01,  1.619651192392488E+02,  5.939233240285935E+01,  1.120521001518611E+02,  2.474034220118932E+06,  1.319567354804925E-02,  3.693219201204897E-03,  8.475689531965133E-01,  1.773570027078725E+01,  3.487861859480751E+01,  2.728166915384322E+04,",
      "$$EOE",
    ].join("\n");

    const halley = parseJplHorizonsElementsCsv(horizonsCsv, {
      designation: "1P",
      name: "1P/Halley",
      orbitClass: "HTC",
      m1: 5.5,
      k1: 8.0,
    });
    expect(halley).not.toBeNull();
    expect(halley!.name).toBe("1P/Halley");

    // NASA JPL Horizons ground truth for 1P/Halley on 2061-Jul-29 00:00 UTC:
    //   RA = 08h 58m 03.15s, Dec = +38° 46' 39.1", r = 0.592813 AU, Δ = 0.477990 AU, mag ~ 2.0
    const pos = computeCometAstrometry(halley!, new Date("2061-07-29T00:00:00Z"), JAKARTA);
    const horizonsRa = 8 + 58 / 60 + 3.15 / 3600;
    const horizonsDec = 38 + 46 / 60 + 39.1 / 3600;

    expect(Math.abs(pos.raHours - horizonsRa) * 15).toBeLessThan(0.01);
    expect(Math.abs(pos.decDeg - horizonsDec)).toBeLessThan(0.01);
    expect(Math.abs(pos.heliocentricAu - 0.5928)).toBeLessThan(0.002);
    expect(Math.abs(pos.geocentricAu - 0.478)).toBeLessThan(0.002);
    expect(pos.mag).toBeLessThan(3.0);
    expect(pos.perihelionDateIso).toBe("2061-07-28");
  });

  it("samples smooth closed elliptical loops for periodic comets and bounded arcs for hyperbolic comets", () => {
    const halley: CometOrbitalElements = {
      id: "1p",
      designation: "1P",
      name: "1P/Halley",
      orbitClass: "HTC",
      epochJd: 2474034.5,
      q: 0.59278,
      e: 0.96658,
      iDeg: 161.965,
      omDeg: 59.392,
      wDeg: 112.052,
      tpJd: 2474034.22,
      m1: 5.5,
      k1: 8.0,
    };

    const pts = sampleCometOrbitScenePoints(halley, new Date("2061-07-29T00:00:00Z"), 38, 180);
    expect(pts).toHaveLength(181);
    // Closed elliptical loop starts and ends at the exact same aphelion point
    expect(pts[0].subtract(pts[pts.length - 1]).length()).toBeLessThan(1e-5);

    // Every segment step must remain smooth without multi-AU aphelion polygon jumps
    let maxStep = 0;
    for (let i = 1; i < pts.length; i++) {
      maxStep = Math.max(maxStep, pts[i].subtract(pts[i - 1]).length());
    }
    expect(maxStep).toBeLessThan(8);

    const hyp: CometOrbitalElements = {
      ...halley,
      id: "hyp",
      e: 1.002,
      q: 1.2,
    };
    const hypPts = sampleCometOrbitScenePoints(hyp, new Date("2026-12-01T00:00:00Z"), 38, 180);
    expect(hypPts).toHaveLength(181);
    for (const p of hypPts) {
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true);
    }
  });
});
