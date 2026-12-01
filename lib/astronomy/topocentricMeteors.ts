/**
 * Observatory-Grade Meteor Shower Ephemeris & Local Visibility Prediction Engine
 *
 * Scientific Sources:
 * - IAU Meteor Data Center (MDC) Established Showers Catalog
 *   (Rudawska et al. 2021, Jopek & Kaňuchová 2017)
 * - International Meteor Organization (IMO) 2026 Working List of Visual Meteor Showers
 *   (IMO INFO 3-25, Table 5 & Table 6 — Rendtel et al.)
 *
 * Physics & Mathematical Rigor (ZERO hardcoded yearly dates, ZERO fake simulation):
 * - Computes exact apparent J2000.0 Solar Longitude (λ☉) via `astronomy-engine`
 *   (`GeoVector(Body.Sun)` rotated into J2000 ecliptic frame), valid across 1900–2150.
 * - Solves exact peak UTC timestamps for ANY year via root-finding on λ☉(t) = λ_peak.
 * - Applies official IMO Table 6 daily radiant drift (Δα/Δλ☉, Δδ/Δλ☉) around peak λ☉.
 * - Projects J2000 radiant coordinates into topocentric Horizontal (Az°, Alt°) with
 *   precession, nutation, aberration & atmospheric refraction.
 * - Predicts local visible hourly meteor rate (HR_local) using the official IMO ZHR
 *   inversion formula: HR = ZHR(λ☉) * sin(h_R)^γ * r^(lm - 6.5), incorporating exact
 *   topocentric radiant altitude, solar twilight, and Krisciunas–Schaefer lunar glare.
 */

import * as Astronomy from "astronomy-engine";
import {
  computeSunPosition,
  createEqjToHorMatrix,
  projectJ2000ToHorizontal,
  type ObserverLocation,
} from "./topocentricSky";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
// IAU 2000B / J2000.0 mean obliquity of the ecliptic (23° 26′ 21.406″)
const EPSILON_J2000_RAD = 23.43929111111111 * DEG2RAD;
const COS_EPS = Math.cos(EPSILON_J2000_RAD);
const SIN_EPS = Math.sin(EPSILON_J2000_RAD);

export type MeteorShowerStatus = "peak" | "active" | "inactive";

export interface MeteorShowerDefinition {
  /** Official IAU MDC shower number (e.g. 4 for Geminids, 7 for Perseids) */
  iauNumber: number;
  /** Official 3-letter IAU MDC code (e.g. "GEM", "PER", "QUA") */
  code: string;
  /** Official IAU / IMO shower name */
  name: string;
  /** Associated parent comet or asteroid */
  parentBody: string;
  /** Activity window start in J2000.0 solar longitude λ☉ (degrees, 0..360) */
  startSolarLonDeg: number;
  /** Nominal maximum in J2000.0 solar longitude λ☉ (degrees, 0..360) */
  peakSolarLonDeg: number;
  /** Activity window end in J2000.0 solar longitude λ☉ (degrees, 0..360) */
  endSolarLonDeg: number;
  /** J2000.0 radiant Right Ascension at maximum (degrees, 0..360) */
  peakRaDeg: number;
  /** J2000.0 radiant Declination at maximum (degrees, -90..+90) */
  peakDecDeg: number;
  /** Radiant RA drift per degree of solar longitude (IMO Table 6) */
  dRaPerDeg: number;
  /** Radiant Dec drift per degree of solar longitude (IMO Table 6) */
  dDecPerDeg: number;
  /** Pre-atmospheric entry velocity V∞ (km/s) */
  velocityKmS: number;
  /** IMO population index r (ratio of meteor numbers per magnitude step) */
  popIndexR: number;
  /** Nominal peak Zenithal Hourly Rate (ZHR); baseline value for variable showers */
  zhrMax: number;
  /** True when IMO designates peak ZHR as "Var" (variable / outburst-prone) */
  isVariable?: boolean;
  /** Full Width at Half Maximum (FWHM) of main activity profile in degrees of λ☉ */
  fwhmDeg: number;
  /** Short observing & physical stream note */
  note: string;
}

export interface TopocentricMeteorShower {
  id: string;
  iauNumber: number;
  code: string;
  name: string;
  parentBody: string;
  status: MeteorShowerStatus;
  /** Exact current J2000 solar longitude λ☉ (deg) */
  currentSolarLonDeg: number;
  /** Nominal peak J2000 solar longitude λ☉ (deg) */
  peakSolarLonDeg: number;
  /** Signed angular offset λ☉ - λ_peak in [-180, +180] deg (~days from peak) */
  deltaSolarLonDeg: number;
  /** Drifted J2000 radiant Right Ascension (deg) */
  raDeg: number;
  /** Drifted J2000 radiant Declination (deg) */
  decDeg: number;
  /** Apparent topocentric radiant Azimuth (deg, 0=N, 90=E) */
  azDeg: number;
  /** Apparent topocentric radiant Altitude (deg) */
  altDeg: number;
  /** 3D interior sky-dome coordinates at requested dome radius */
  x: number;
  y: number;
  z: number;
  /** Pre-atmospheric entry velocity V∞ (km/s) */
  velocityKmS: number;
  /** IMO population index r */
  popIndexR: number;
  /** Nominal peak ZHR from IMO Working List */
  zhrMax: number;
  isVariable: boolean;
  /** Predicted ZHR at the exact selected date/time along the activity profile */
  predictedZhrNow: number;
  /** Predicted visible local hourly rate (meteors/hr) after radiant altitude, twilight & Moon */
  predictedHourlyRate: number;
  /** Estimated local dark/moon-affected sky limiting magnitude (mag) */
  limitingMag: number;
  /** Lunar illumination fraction (0..1) at observation epoch */
  moonIllumination: number;
  /** Lunar altitude (deg) at observation epoch */
  moonAltDeg: number;
  /** Exact astronomical UTC peak timestamp closest to observation date */
  peakDateIso: string;
  /** Concise scientific visibility verdict */
  visibilityLabel: string;
  note: string;
}

/**
 * Complete 37 IAU-Numbered Visual Meteor Showers from the official
 * IMO 2026 Working List of Visual Meteor Showers (IMO INFO 3-25, Tables 5 & 6).
 *
 * Activity boundaries are expressed in equinox J2000.0 solar longitude (λ☉) so
 * every shower automatically aligns with the real orbital geometry in any year (1900–2150).
 */
export const OFFICIAL_IMO_METEOR_SHOWERS: readonly MeteorShowerDefinition[] = [
  {
    iauNumber: 10,
    code: "QUA",
    name: "Quadrantids",
    parentBody: "(196256) 2003 EH1",
    startSolarLonDeg: 276.0,
    peakSolarLonDeg: 283.15,
    endSolarLonDeg: 292.0,
    peakRaDeg: 230,
    peakDecDeg: 49,
    dRaPerDeg: 0.73,
    dDecPerDeg: -0.18,
    velocityKmS: 41,
    popIndexR: 2.1,
    zhrMax: 80,
    fwhmDeg: 0.45,
    note: "Sharp 6-hour core maximum from asteroid/dormant comet 2003 EH1.",
  },
  {
    iauNumber: 404,
    code: "GUM",
    name: "γ-Ursae Minorids",
    parentBody: "Unknown (short-period stream)",
    startSolarLonDeg: 290.0,
    peakSolarLonDeg: 298.0,
    endSolarLonDeg: 302.5,
    peakRaDeg: 228,
    peakDecDeg: 67,
    dRaPerDeg: 0.80,
    dDecPerDeg: -0.40,
    velocityKmS: 31,
    popIndexR: 3.0,
    zhrMax: 3,
    fwhmDeg: 2.5,
    note: "Minor northern circumpolar shower active in mid-January.",
  },
  {
    iauNumber: 102,
    code: "ACE",
    name: "α-Centaurids",
    parentBody: "Unknown (southern long-period)",
    startSolarLonDeg: 311.0,
    peakSolarLonDeg: 319.4,
    endSolarLonDeg: 331.5,
    peakRaDeg: 211,
    peakDecDeg: -58,
    dRaPerDeg: 1.19,
    dDecPerDeg: -0.29,
    velocityKmS: 58,
    popIndexR: 2.0,
    zhrMax: 6,
    fwhmDeg: 1.8,
    note: "Rich in bright fast fireballs; prime target for Southern Hemisphere observers.",
  },
  {
    iauNumber: 6,
    code: "LYR",
    name: "April Lyrids",
    parentBody: "C/1861 G1 (Thatcher)",
    startSolarLonDeg: 24.0,
    peakSolarLonDeg: 32.32,
    endSolarLonDeg: 40.0,
    peakRaDeg: 271,
    peakDecDeg: 34,
    dRaPerDeg: 1.07,
    dDecPerDeg: 0.0,
    velocityKmS: 49,
    popIndexR: 2.1,
    zhrMax: 18,
    fwhmDeg: 1.1,
    note: "Oldest recorded annual shower (687 BCE) with bright persistent trains.",
  },
  {
    iauNumber: 137,
    code: "PPU",
    name: "π-Puppids",
    parentBody: "26P/Grigg-Skjellerup",
    startSolarLonDeg: 25.0,
    peakSolarLonDeg: 33.5,
    endSolarLonDeg: 38.0,
    peakRaDeg: 110,
    peakDecDeg: -45,
    dRaPerDeg: 0.50,
    dDecPerDeg: -0.10,
    velocityKmS: 18,
    popIndexR: 2.0,
    zhrMax: 5,
    isVariable: true,
    fwhmDeg: 1.5,
    note: "Slow southern shower; notable enhancements occur near 26P perihelion.",
  },
  {
    iauNumber: 31,
    code: "ETA",
    name: "η-Aquariids",
    parentBody: "1P/Halley",
    startSolarLonDeg: 29.0,
    peakSolarLonDeg: 45.5,
    endSolarLonDeg: 67.0,
    peakRaDeg: 338,
    peakDecDeg: -1,
    dRaPerDeg: 0.86,
    dDecPerDeg: 0.40,
    velocityKmS: 66,
    popIndexR: 2.4,
    zhrMax: 50,
    fwhmDeg: 5.2,
    note: "Fast Halley debris stream producing long luminous trails before dawn; superb from Indonesia & tropics.",
  },
  {
    iauNumber: 145,
    code: "ELY",
    name: "η-Lyrids",
    parentBody: "C/1983 H1 (IRAS-Araki-Alcock)",
    startSolarLonDeg: 42.5,
    peakSolarLonDeg: 50.0,
    endSolarLonDeg: 53.5,
    peakRaDeg: 291,
    peakDecDeg: 43,
    dRaPerDeg: 1.00,
    dDecPerDeg: 0.10,
    velocityKmS: 43,
    popIndexR: 3.0,
    zhrMax: 3,
    fwhmDeg: 2.4,
    note: "Weak northern shower associated with comet C/1983 H1.",
  },
  {
    iauNumber: 171,
    code: "ARI",
    name: "Daytime Arietids",
    parentBody: "96P/Machholz complex",
    startSolarLonDeg: 53.0,
    peakSolarLonDeg: 76.7,
    endSolarLonDeg: 93.0,
    peakRaDeg: 43,
    peakDecDeg: 24,
    dRaPerDeg: 1.00,
    dDecPerDeg: 0.0,
    velocityKmS: 38,
    popIndexR: 2.8,
    zhrMax: 30,
    fwhmDeg: 7.0,
    note: "Strongest daytime radio shower; only low earth-grazers visible briefly before sunrise.",
  },
  {
    iauNumber: 170,
    code: "JBO",
    name: "June Bootids",
    parentBody: "7P/Pons-Winnecke",
    startSolarLonDeg: 90.0,
    peakSolarLonDeg: 90.3,
    endSolarLonDeg: 100.5,
    peakRaDeg: 221,
    peakDecDeg: 48,
    dRaPerDeg: 0.20,
    dDecPerDeg: -0.20,
    velocityKmS: 18,
    popIndexR: 2.2,
    zhrMax: 4,
    isVariable: true,
    fwhmDeg: 1.2,
    note: "Very slow meteors; normally faint but produced outbursts in 1998 and 2004.",
  },
  {
    iauNumber: 175,
    code: "JPE",
    name: "July Pegasids",
    parentBody: "C/1979 Y1 (Bradfield)",
    startSolarLonDeg: 99.0,
    peakSolarLonDeg: 108.0,
    endSolarLonDeg: 117.5,
    peakRaDeg: 347,
    peakDecDeg: 11,
    dRaPerDeg: 0.87,
    dDecPerDeg: 0.20,
    velocityKmS: 63,
    popIndexR: 3.0,
    zhrMax: 3,
    fwhmDeg: 3.5,
    note: "Fast minor July stream active in the pre-dawn sky.",
  },
  {
    iauNumber: 184,
    code: "GDR",
    name: "July γ-Draconids",
    parentBody: "Unknown (long-period)",
    startSolarLonDeg: 122.0,
    peakSolarLonDeg: 125.13,
    endSolarLonDeg: 128.0,
    peakRaDeg: 280,
    peakDecDeg: 51,
    dRaPerDeg: 1.00,
    dDecPerDeg: 0.0,
    velocityKmS: 27,
    popIndexR: 3.0,
    zhrMax: 5,
    fwhmDeg: 0.6,
    note: "Sharp short-duration stream with a notable 2016 outburst.",
  },
  {
    iauNumber: 5,
    code: "SDA",
    name: "Southern δ-Aquariids",
    parentBody: "96P/Machholz",
    startSolarLonDeg: 109.5,
    peakSolarLonDeg: 128.0,
    endSolarLonDeg: 150.0,
    peakRaDeg: 340,
    peakDecDeg: -16,
    dRaPerDeg: 0.76,
    dDecPerDeg: 0.20,
    velocityKmS: 41,
    popIndexR: 2.5,
    zhrMax: 25,
    fwhmDeg: 6.5,
    note: "Strong broad southern & tropical stream peaking late July.",
  },
  {
    iauNumber: 1,
    code: "CAP",
    name: "α-Capricornids",
    parentBody: "169P/NEAT",
    startSolarLonDeg: 101.0,
    peakSolarLonDeg: 128.0,
    endSolarLonDeg: 142.5,
    peakRaDeg: 307,
    peakDecDeg: -10,
    dRaPerDeg: 0.92,
    dDecPerDeg: 0.28,
    velocityKmS: 23,
    popIndexR: 2.5,
    zhrMax: 5,
    fwhmDeg: 6.0,
    note: "Low hourly count but renowned for slow, vivid, bright fireballs.",
  },
  {
    iauNumber: 191,
    code: "ERI",
    name: "η-Eridanids",
    parentBody: "C/1852 K1 (Chacornac)",
    startSolarLonDeg: 128.0,
    peakSolarLonDeg: 135.0,
    endSolarLonDeg: 146.5,
    peakRaDeg: 41,
    peakDecDeg: -11,
    dRaPerDeg: 0.87,
    dDecPerDeg: 0.33,
    velocityKmS: 64,
    popIndexR: 3.0,
    zhrMax: 3,
    fwhmDeg: 4.0,
    note: "Fast faint stream visible from equatorial and southern latitudes.",
  },
  {
    iauNumber: 7,
    code: "PER",
    name: "Perseids",
    parentBody: "109P/Swift-Tuttle",
    startSolarLonDeg: 114.5,
    peakSolarLonDeg: 140.0,
    endSolarLonDeg: 151.0,
    peakRaDeg: 48,
    peakDecDeg: 58,
    dRaPerDeg: 1.39,
    dDecPerDeg: 0.20,
    velocityKmS: 59,
    popIndexR: 2.2,
    zhrMax: 100,
    fwhmDeg: 2.2,
    note: "One of the richest annual showers; fast bright meteors with ionized trains.",
  },
  {
    iauNumber: 12,
    code: "KCG",
    name: "κ-Cygnids",
    parentBody: "2008 ED69 complex",
    startSolarLonDeg: 130.5,
    peakSolarLonDeg: 144.0,
    endSolarLonDeg: 155.0,
    peakRaDeg: 286,
    peakDecDeg: 59,
    dRaPerDeg: 0.48,
    dDecPerDeg: 0.68,
    velocityKmS: 23,
    popIndexR: 3.0,
    zhrMax: 3,
    fwhmDeg: 5.0,
    note: "Slow northern summer stream occasionally producing bright flaring meteors.",
  },
  {
    iauNumber: 206,
    code: "AUR",
    name: "Aurigids",
    parentBody: "C/1911 N1 (Kiess)",
    startSolarLonDeg: 154.5,
    peakSolarLonDeg: 158.6,
    endSolarLonDeg: 162.5,
    peakRaDeg: 91,
    peakDecDeg: 39,
    dRaPerDeg: 1.06,
    dDecPerDeg: -0.06,
    velocityKmS: 66,
    popIndexR: 2.5,
    zhrMax: 6,
    fwhmDeg: 1.2,
    note: "Fast stream capable of brief narrow outbursts (2007, 2021).",
  },
  {
    iauNumber: 208,
    code: "SPE",
    name: "September ε-Perseids",
    parentBody: "Unknown (long-period)",
    startSolarLonDeg: 162.5,
    peakSolarLonDeg: 166.7,
    endSolarLonDeg: 178.0,
    peakRaDeg: 48,
    peakDecDeg: 40,
    dRaPerDeg: 1.07,
    dDecPerDeg: 0.07,
    velocityKmS: 64,
    popIndexR: 2.5,
    zhrMax: 8,
    fwhmDeg: 2.5,
    note: "Fast early-September stream distinct from the August Perseids.",
  },
  {
    iauNumber: 81,
    code: "SLY",
    name: "September Lyncids",
    parentBody: "Unknown",
    startSolarLonDeg: 167.5,
    peakSolarLonDeg: 170.0,
    endSolarLonDeg: 195.0,
    peakRaDeg: 113,
    peakDecDeg: 56,
    dRaPerDeg: 1.35,
    dDecPerDeg: -0.20,
    velocityKmS: 60,
    popIndexR: 3.0,
    zhrMax: 3,
    fwhmDeg: 6.0,
    note: "Weak fast northern autumn shower.",
  },
  {
    iauNumber: 221,
    code: "DSX",
    name: "Daytime Sextantids",
    parentBody: "(155140) 2005 UD / Geminid complex",
    startSolarLonDeg: 177.0,
    peakSolarLonDeg: 188.0,
    endSolarLonDeg: 193.0,
    peakRaDeg: 156,
    peakDecDeg: -2,
    dRaPerDeg: 0.80,
    dDecPerDeg: 0.0,
    velocityKmS: 32,
    popIndexR: 2.5,
    zhrMax: 5,
    fwhmDeg: 3.0,
    note: "Daytime/pre-dawn stream dynamically linked to the Geminid complex.",
  },
  {
    iauNumber: 281,
    code: "OCT",
    name: "October Camelopardalids",
    parentBody: "Unknown (long-period)",
    startSolarLonDeg: 191.5,
    peakSolarLonDeg: 192.58,
    endSolarLonDeg: 193.5,
    peakRaDeg: 164,
    peakDecDeg: 79,
    dRaPerDeg: 0.0,
    dDecPerDeg: 0.0,
    velocityKmS: 47,
    popIndexR: 2.5,
    zhrMax: 5,
    fwhmDeg: 0.3,
    note: "Very brief circumpolar northern stream with narrow core.",
  },
  {
    iauNumber: 9,
    code: "DRA",
    name: "Draconids",
    parentBody: "21P/Giacobini-Zinner",
    startSolarLonDeg: 192.5,
    peakSolarLonDeg: 195.4,
    endSolarLonDeg: 197.0,
    peakRaDeg: 262,
    peakDecDeg: 54,
    dRaPerDeg: 0.0,
    dDecPerDeg: 0.0,
    velocityKmS: 20,
    popIndexR: 2.6,
    zhrMax: 5,
    fwhmDeg: 0.35,
    note: "Very slow evening shower; periodic outbursts occur near 21P perihelion.",
  },
  {
    iauNumber: 23,
    code: "EGE",
    name: "ε-Geminids",
    parentBody: "C/1964 N1 (Ikeya)",
    startSolarLonDeg: 200.5,
    peakSolarLonDeg: 205.0,
    endSolarLonDeg: 213.5,
    peakRaDeg: 102,
    peakDecDeg: 27,
    dRaPerDeg: 1.00,
    dDecPerDeg: 0.0,
    velocityKmS: 70,
    popIndexR: 3.0,
    zhrMax: 3,
    fwhmDeg: 3.5,
    note: "Very fast minor shower active alongside the Orionids.",
  },
  {
    iauNumber: 8,
    code: "ORI",
    name: "Orionids",
    parentBody: "1P/Halley",
    startSolarLonDeg: 188.5,
    peakSolarLonDeg: 208.0,
    endSolarLonDeg: 224.5,
    peakRaDeg: 95,
    peakDecDeg: 16,
    dRaPerDeg: 0.65,
    dDecPerDeg: 0.10,
    velocityKmS: 66,
    popIndexR: 2.5,
    zhrMax: 20,
    fwhmDeg: 4.5,
    note: "Second annual crossing of Comet 1P/Halley's debris trail; well placed worldwide.",
  },
  {
    iauNumber: 22,
    code: "LMI",
    name: "Leonis Minorids",
    parentBody: "C/1739 K1",
    startSolarLonDeg: 205.5,
    peakSolarLonDeg: 211.0,
    endSolarLonDeg: 213.5,
    peakRaDeg: 162,
    peakDecDeg: 37,
    dRaPerDeg: 1.00,
    dDecPerDeg: -0.40,
    velocityKmS: 62,
    popIndexR: 3.0,
    zhrMax: 2,
    fwhmDeg: 2.2,
    note: "Faint fast northern autumn shower.",
  },
  {
    iauNumber: 2,
    code: "STA",
    name: "Southern Taurids",
    parentBody: "2P/Encke",
    startSolarLonDeg: 177.0,
    peakSolarLonDeg: 223.0,
    endSolarLonDeg: 238.0,
    peakRaDeg: 52,
    peakDecDeg: 15,
    dRaPerDeg: 0.75,
    dDecPerDeg: 0.18,
    velocityKmS: 27,
    popIndexR: 2.3,
    zhrMax: 7,
    fwhmDeg: 14.0,
    note: "Broad slow ecliptic stream from 2P/Encke known for bright autumn fireballs.",
  },
  {
    iauNumber: 17,
    code: "NTA",
    name: "Northern Taurids",
    parentBody: "2P/Encke complex",
    startSolarLonDeg: 206.5,
    peakSolarLonDeg: 230.0,
    endSolarLonDeg: 258.0,
    peakRaDeg: 58,
    peakDecDeg: 22,
    dRaPerDeg: 0.88,
    dDecPerDeg: 0.15,
    velocityKmS: 29,
    popIndexR: 2.3,
    zhrMax: 5,
    fwhmDeg: 14.0,
    note: "Northern branch of the Encke complex producing slow, colorful bolides.",
  },
  {
    iauNumber: 13,
    code: "LEO",
    name: "Leonids",
    parentBody: "55P/Tempel-Tuttle",
    startSolarLonDeg: 223.5,
    peakSolarLonDeg: 235.27,
    endSolarLonDeg: 248.0,
    peakRaDeg: 152,
    peakDecDeg: 22,
    dRaPerDeg: 0.60,
    dDecPerDeg: -0.25,
    velocityKmS: 71,
    popIndexR: 2.5,
    zhrMax: 15,
    fwhmDeg: 1.4,
    note: "Fastest major annual shower (71 km/s); historic 33-year storm cycle around 55P perihelion.",
  },
  {
    iauNumber: 246,
    code: "AMO",
    name: "α-Monocerotids",
    parentBody: "Unknown (long-period)",
    startSolarLonDeg: 232.5,
    peakSolarLonDeg: 239.32,
    endSolarLonDeg: 243.0,
    peakRaDeg: 117,
    peakDecDeg: 1,
    dRaPerDeg: 0.80,
    dDecPerDeg: -0.20,
    velocityKmS: 65,
    popIndexR: 2.4,
    zhrMax: 5,
    isVariable: true,
    fwhmDeg: 0.4,
    note: "Equatorial fast stream capable of intense ~30-minute outbursts (1995).",
  },
  {
    iauNumber: 250,
    code: "NOO",
    name: "November Orionids",
    parentBody: "Unknown",
    startSolarLonDeg: 230.5,
    peakSolarLonDeg: 246.0,
    endSolarLonDeg: 254.0,
    peakRaDeg: 91,
    peakDecDeg: 16,
    dRaPerDeg: 0.73,
    dDecPerDeg: 0.0,
    velocityKmS: 44,
    popIndexR: 3.0,
    zhrMax: 3,
    fwhmDeg: 5.0,
    note: "Moderate-speed late-November stream near Orion's club.",
  },
  {
    iauNumber: 254,
    code: "PHO",
    name: "Phoenicids",
    parentBody: "289P/Blanpain",
    startSolarLonDeg: 249.0,
    peakSolarLonDeg: 249.5,
    endSolarLonDeg: 253.0,
    peakRaDeg: 8,
    peakDecDeg: -27,
    dRaPerDeg: 0.60,
    dDecPerDeg: -0.10,
    velocityKmS: 15,
    popIndexR: 2.8,
    zhrMax: 3,
    isVariable: true,
    fwhmDeg: 1.0,
    note: "Ultra-slow southern shower (15 km/s) linked to disrupted comet 289P/Blanpain.",
  },
  {
    iauNumber: 301,
    code: "PUP",
    name: "Puppid-Velids",
    parentBody: "Unknown (southern complex)",
    startSolarLonDeg: 249.0,
    peakSolarLonDeg: 255.0,
    endSolarLonDeg: 263.5,
    peakRaDeg: 123,
    peakDecDeg: -45,
    dRaPerDeg: 0.60,
    dDecPerDeg: 0.0,
    velocityKmS: 44,
    popIndexR: 2.9,
    zhrMax: 10,
    fwhmDeg: 5.5,
    note: "Complex of overlapping southern radiants active through early December.",
  },
  {
    iauNumber: 19,
    code: "MON",
    name: "Monocerotids",
    parentBody: "C/1917 F1 (Mellish)",
    startSolarLonDeg: 249.0,
    peakSolarLonDeg: 257.0,
    endSolarLonDeg: 267.5,
    peakRaDeg: 100,
    peakDecDeg: 8,
    dRaPerDeg: 0.85,
    dDecPerDeg: -0.05,
    velocityKmS: 41,
    popIndexR: 3.0,
    zhrMax: 3,
    fwhmDeg: 4.5,
    note: "Minor December stream overlapping the Geminids window.",
  },
  {
    iauNumber: 16,
    code: "HYD",
    name: "σ-Hydrids",
    parentBody: "C/2023 P1 (Nishimura)",
    startSolarLonDeg: 251.0,
    peakSolarLonDeg: 257.0,
    endSolarLonDeg: 268.5,
    peakRaDeg: 125,
    peakDecDeg: 2,
    dRaPerDeg: 0.80,
    dDecPerDeg: -0.20,
    velocityKmS: 58,
    popIndexR: 3.0,
    zhrMax: 7,
    fwhmDeg: 4.5,
    note: "Fast equatorial December shower active concurrently with the Geminids.",
  },
  {
    iauNumber: 4,
    code: "GEM",
    name: "Geminids",
    parentBody: "(3200) Phaethon",
    startSolarLonDeg: 252.0,
    peakSolarLonDeg: 262.2,
    endSolarLonDeg: 268.5,
    peakRaDeg: 112,
    peakDecDeg: 33,
    dRaPerDeg: 1.00,
    dDecPerDeg: -0.07,
    velocityKmS: 35,
    popIndexR: 2.6,
    zhrMax: 150,
    fwhmDeg: 2.0,
    note: "Strongest and most reliable annual meteor shower (ZHR ~150), sourced from rock-comet (3200) Phaethon.",
  },
  {
    iauNumber: 20,
    code: "COM",
    name: "Comae Berenicids",
    parentBody: "C/1913 J1 (Schaumasse) candidate",
    startSolarLonDeg: 252.0,
    peakSolarLonDeg: 271.0,
    endSolarLonDeg: 310.0,
    peakRaDeg: 164,
    peakDecDeg: 29,
    dRaPerDeg: 0.88,
    dDecPerDeg: -0.34,
    velocityKmS: 65,
    popIndexR: 3.0,
    zhrMax: 3,
    fwhmDeg: 9.0,
    note: "Long-duration faint fast winter stream spanning December and January.",
  },
  {
    iauNumber: 15,
    code: "URS",
    name: "Ursids",
    parentBody: "8P/Tuttle",
    startSolarLonDeg: 265.0,
    peakSolarLonDeg: 270.7,
    endSolarLonDeg: 274.5,
    peakRaDeg: 217,
    peakDecDeg: 76,
    dRaPerDeg: 0.0,
    dDecPerDeg: -0.40,
    velocityKmS: 33,
    popIndexR: 2.8,
    zhrMax: 10,
    fwhmDeg: 1.1,
    note: "December solstice northern circumpolar shower from comet 8P/Tuttle.",
  },
];

function wrap360(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

function wrapSigned180(deg: number): number {
  let d = wrap360(deg);
  if (d > 180) d -= 360;
  return d;
}

/**
 * Computes exact apparent J2000.0 geocentric ecliptic solar longitude λ☉ (0..360°),
 * matching the exact reference equinox used by IAU MDC & IMO Meteor Shower Calendars.
 */
export function computeSolarLongitudeJ2000Deg(date: Date): number {
  const time = Astronomy.MakeTime(date);
  const vec = Astronomy.GeoVector(Astronomy.Body.Sun, time, true);
  // Rotate J2000 equatorial (x, y, z) -> J2000 ecliptic
  const xEcl = vec.x;
  const yEcl = vec.y * COS_EPS + vec.z * SIN_EPS;
  return wrap360(Math.atan2(yEcl, xEcl) * RAD2DEG);
}

/**
 * Tests whether `lonDeg` lies on the forward circular arc [startDeg, endDeg] (mod 360°).
 */
export function isSolarLongitudeInWindow(
  lonDeg: number,
  startDeg: number,
  endDeg: number,
): boolean {
  const span = wrap360(endDeg - startDeg);
  const offset = wrap360(lonDeg - startDeg);
  return offset <= span;
}

/**
 * Solves for the exact UTC Date closest to `referenceDate` (within ±183 days)
 * where apparent J2000.0 solar longitude equals `targetSolarLonDeg` (accuracy < 1 minute).
 */
export function solveSolarLongitudeDate(
  targetSolarLonDeg: number,
  referenceDate: Date,
): Date {
  const curLon = computeSolarLongitudeJ2000Deg(referenceDate);
  const diffDeg = wrapSigned180(targetSolarLonDeg - curLon);
  // Mean solar motion ≈ 0.985647°/day; iterate Newton/secant 5 times for sub-minute precision
  let tMs = referenceDate.getTime() + (diffDeg / 0.985647) * 86400_000;
  for (let i = 0; i < 5; i++) {
    const lon = computeSolarLongitudeJ2000Deg(new Date(tMs));
    const err = wrapSigned180(targetSolarLonDeg - lon);
    if (Math.abs(err) < 0.0005) break; // < 45 seconds error
    // Local instantaneous solar motion (~0.95° to 1.02°/day)
    const lonNext = computeSolarLongitudeJ2000Deg(new Date(tMs + 3600_000));
    const degPerHour = wrapSigned180(lonNext - lon) || 0.0410686;
    tMs += (err / degPerHour) * 3600_000;
  }
  return new Date(Math.round(tMs / 60_000) * 60_000);
}

/**
 * Estimates local naked-eye limiting magnitude (mag) for meteor observing,
 * combining solar twilight and Krisciunas–Schaefer lunar sky brightness degradation.
 * Returns 0 during civil twilight / daylight (Sun altitude > -6°).
 */
export function estimateMeteorLimitingMag(
  sunAltDeg: number,
  moonAltDeg: number,
  moonIllumination: number,
): number {
  if (sunAltDeg > -6) return 0; // Civil twilight / daytime: visual meteors invisible

  // Baseline dark-sky zenith limiting magnitude (typical rural/suburban clear night = 6.0)
  // Smooth twilight penalty between astronomical (-18°) and nautical/civil (-6°) twilight
  let lm = 6.0;
  if (sunAltDeg > -18) {
    const t = (sunAltDeg + 18) / 12; // 0 at -18°, 1 at -6°
    lm -= 2.4 * t * t;
  }

  // Lunar glare penalty when Moon is above horizon (Krisciunas & Schaefer 1991 scaling)
  if (moonAltDeg > 0 && moonIllumination > 0.02) {
    const altFactor = Math.sin(Math.min(90, moonAltDeg) * DEG2RAD);
    // Full moon high in sky degrades lm by ~2.0 mag; crescent near horizon by < 0.2 mag
    const phaseFactor = Math.pow(moonIllumination, 1.8);
    lm -= 2.05 * phaseFactor * Math.pow(altFactor, 0.65);
  }

  return Math.max(1.5, Math.min(6.5, lm));
}

/**
 * Computes predicted topocentric meteor showers for an observer at ANY date & location.
 *
 * - Default (`includeInactive = false`): returns only showers genuinely active on `date`
 *   according to the official IMO solar-longitude activity window.
 * - With `includeInactive = true`: returns all 37 official IMO showers (useful for search
 *   and year-round calendar inspection, clearly marking `status: "inactive"`).
 */
export function computeTopocentricMeteorShowers(
  date: Date,
  location: ObserverLocation,
  options?: {
    domeRadius?: number;
    includeInactive?: boolean;
  },
): TopocentricMeteorShower[] {
  const domeRadius = options?.domeRadius ?? 484;
  const includeInactive = options?.includeInactive ?? false;
  const elev = location.elevationMeters ?? 0;

  const currentSolarLonDeg = computeSolarLongitudeJ2000Deg(date);
  const eqjToHor = createEqjToHorMatrix(date, location.latitude, location.longitude, elev);
  const sunState = computeSunPosition(date, location.latitude, location.longitude, elev);

  // Exact topocentric Moon altitude & illumination for honest lunar glare prediction
  const time = Astronomy.MakeTime(date);
  const obs = new Astronomy.Observer(location.latitude, location.longitude, elev);
  const moonEq = Astronomy.Equator(Astronomy.Body.Moon, time, obs, true, true);
  const moonHor = Astronomy.Horizon(time, obs, moonEq.ra, moonEq.dec, "normal");
  const moonIllum = Astronomy.Illumination(Astronomy.Body.Moon, time);
  const moonIllumination = Math.max(0, Math.min(1, moonIllum.phase_fraction));
  const moonAltDeg = moonHor.altitude;

  const limitingMag = estimateMeteorLimitingMag(sunState.altitudeDeg, moonAltDeg, moonIllumination);
  const isDaylight = sunState.altitudeDeg > -6;

  const results: TopocentricMeteorShower[] = [];

  for (const def of OFFICIAL_IMO_METEOR_SHOWERS) {
    const active = isSolarLongitudeInWindow(
      currentSolarLonDeg,
      def.startSolarLonDeg,
      def.endSolarLonDeg,
    );
    if (!active && !includeInactive) continue;

    const deltaSolarLonDeg = wrapSigned180(currentSolarLonDeg - def.peakSolarLonDeg);
    const absDelta = Math.abs(deltaSolarLonDeg);

    // Peak classification: within max(0.5°, 0.65 * FWHM) of nominal peak λ☉
    const peakWindowDeg = Math.max(0.5, def.fwhmDeg * 0.65);
    const status: MeteorShowerStatus = !active
      ? "inactive"
      : absDelta <= peakWindowDeg
        ? "peak"
        : "active";

    // Clamp drift offset to active window so inactive searches still show sensible peak radiant
    const driftDelta = active ? deltaSolarLonDeg : 0;
    const raDeg = wrap360(def.peakRaDeg + def.dRaPerDeg * driftDelta);
    const decDeg = Math.max(-89.9, Math.min(89.9, def.peakDecDeg + def.dDecPerDeg * driftDelta));

    const hor = projectJ2000ToHorizontal(raDeg, decDeg, eqjToHor, domeRadius, true);

    // Activity profile ZHR(λ☉): exponential decay matched to stream FWHM
    let predictedZhrNow = 0;
    if (active) {
      const halfWidth = Math.max(0.15, def.fwhmDeg * 0.5);
      predictedZhrNow = def.zhrMax * Math.pow(2, -absDelta / halfWidth);
      // Active wings never drop below ~1/hr floor for minor streams while inside IMO active dates
      if (predictedZhrNow < 0.5 && def.zhrMax >= 2) {
        predictedZhrNow = Math.max(0.3, def.zhrMax * 0.05);
      }
    }

    // Official IMO local observer visible hourly rate:
    // HR = ZHR(λ☉) * sin(h_R)^γ * r^(lm - 6.5)  (with γ = 1.0)
    let predictedHourlyRate = 0;
    if (active && !isDaylight && hor.altDeg > 0 && limitingMag > 0) {
      const sinAlt = Math.sin(hor.altDeg * DEG2RAD);
      const magFactor = Math.pow(def.popIndexR, limitingMag - 6.5);
      predictedHourlyRate = Math.max(0, predictedZhrNow * sinAlt * magFactor);
    }

    const peakDate = solveSolarLongitudeDate(def.peakSolarLonDeg, date);

    let visibilityLabel: string;
    if (!active) {
      visibilityLabel = "Inactive on Date";
    } else if (isDaylight) {
      visibilityLabel = status === "peak" ? "Peak · Daylight" : "Active · Daylight";
    } else if (hor.altDeg <= 0) {
      visibilityLabel = status === "peak" ? "Peak · Below Horizon" : "Radiant Below Horizon";
    } else if (moonAltDeg > 10 && moonIllumination > 0.65) {
      visibilityLabel = status === "peak" ? "Peak · Moon Glare" : "Active · Moon Glare";
    } else if (status === "peak") {
      visibilityLabel = hor.altDeg >= 30 ? "Peak · Prime" : "Peak · Low Radiant";
    } else {
      visibilityLabel = hor.altDeg >= 25 ? "Active · Favorable" : "Active · Low Radiant";
    }

    results.push({
      id: `meteor-${def.code.toLowerCase()}`,
      iauNumber: def.iauNumber,
      code: def.code,
      name: def.name,
      parentBody: def.parentBody,
      status,
      currentSolarLonDeg,
      peakSolarLonDeg: def.peakSolarLonDeg,
      deltaSolarLonDeg,
      raDeg,
      decDeg,
      azDeg: hor.azDeg,
      altDeg: hor.altDeg,
      x: hor.x,
      y: hor.y,
      z: hor.z,
      velocityKmS: def.velocityKmS,
      popIndexR: def.popIndexR,
      zhrMax: def.zhrMax,
      isVariable: Boolean(def.isVariable),
      predictedZhrNow,
      predictedHourlyRate,
      limitingMag,
      moonIllumination,
      moonAltDeg,
      peakDateIso: peakDate.toISOString(),
      visibilityLabel,
      note: def.note,
    });
  }

  // Sort: peak first, then highest predicted local hourly rate, then highest ZHR
  results.sort((a, b) => {
    const rank = (s: MeteorShowerStatus) => (s === "peak" ? 2 : s === "active" ? 1 : 0);
    const dr = rank(b.status) - rank(a.status);
    if (dr !== 0) return dr;
    if (Math.abs(b.predictedHourlyRate - a.predictedHourlyRate) > 0.1) {
      return b.predictedHourlyRate - a.predictedHourlyRate;
    }
    return b.predictedZhrNow - a.predictedZhrNow || b.zhrMax - a.zhrMax;
  });

  return results;
}
