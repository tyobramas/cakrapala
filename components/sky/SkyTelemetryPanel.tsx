"use client";

import { useMemo } from "react";
import {
  ReticleCloseIcon as X,
  HorizonRiseIcon as Sunrise,
  HorizonSetIcon as Sunset,
  MeridianTransitIcon as ArrowUp,
  TargetReticleIcon as Crosshair,
  StarburstIntroIcon as Sparkles,
  ExternalBeamIcon as ExternalLink,
} from "@/components/mobile/BumantaraSpaceIcons";
import { CelestialChronoIcon as Clock } from "./SkyPremiumIcons";
import {
  computeRiseTransitSet,
  formatRaDec,
  formatObserverClock,
  type ObserverLocation,
  type TopocentricNebula,
} from "@/lib/astronomy/topocentricSky";
import type {
  SelectedSatellitePassArc,
  TopocentricSatellite,
} from "@/lib/astronomy/topocentricSatellites";
import type { TopocentricComet } from "@/lib/astronomy/topocentricComets";
import type { TopocentricMeteorShower } from "@/lib/astronomy/topocentricMeteors";
import type { TopocentricCneosFireball } from "@/lib/astronomy/cneosFireballs";
import type {
  PlanetaryMoonTelemetry,
  SaturnRingGeometry,
} from "@/lib/astronomy/planetaryMoons";
import {
  STAR_PROFILES,
  BODY_PROFILES,
} from "@/lib/astronomy/celestialObjectProfiles";
import {
  getConstellationProfile,
  type ConstellationProfile,
} from "@/lib/astronomy/constellationProfiles";
import RealisticMoonCanvas from "./RealisticMoonCanvas";

export interface SelectedSkyTarget {
  id: string;
  name: string;
  type:
    | "star"
    | "planet"
    | "moon"
    | "sun"
    | "constellation"
    | "nebula"
    | "satellite"
    | "comet"
    | "meteor"
    | "fireball";
  azimuthDeg: number;
  altitudeDeg: number;
  raDeg?: number;
  decDeg?: number;
  mag: number;
  colorHex: string;
  phaseDeg?: number;
  illuminationFraction?: number;
  nebulaInfo?: TopocentricNebula;
  satelliteInfo?: TopocentricSatellite;
  cometInfo?: TopocentricComet;
  meteorInfo?: TopocentricMeteorShower;
  fireballInfo?: TopocentricCneosFireball;
  constellationProfile?: ConstellationProfile;
}

interface NasaImageState {
  loading: boolean;
  imageUrl: string;
  title: string;
  photographer: string;
}

interface Props {
  target: SelectedSkyTarget | null;
  location: ObserverLocation;
  observationDate: Date;
  nasaImage: NasaImageState | null;
  satPassArc?: SelectedSatellitePassArc | null;
  planetMoons?: PlanetaryMoonTelemetry[];
  saturnRings?: SaturnRingGeometry | null;
  horizonsMoonsLoading?: boolean;
  onFocusMoon?: (azDeg: number, altDeg: number) => void;
  onClose: () => void;
  onCenterCamera: (az: number, alt: number) => void;
  onJumpToRise: (hoursFromNow: number) => void;
  onJumpToDate?: (targetDate: Date) => void;
}

function compassBearing(azDeg: number): string {
  const dirs = [
    "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
    "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
  ];
  return dirs[Math.round((((azDeg % 360) + 360) % 360) / 22.5) % 16];
}

function moonPhaseName(phaseDeg: number): string {
  const p = ((phaseDeg % 360) + 360) % 360;
  if (p < 15 || p >= 345) return "New Moon";
  if (p < 75) return "Waxing Crescent";
  if (p < 105) return "First Quarter";
  if (p < 165) return "Waxing Gibbous";
  if (p < 195) return "Full Moon";
  if (p < 255) return "Waning Gibbous";
  if (p < 285) return "Last Quarter";
  return "Waning Crescent";
}

export default function SkyTelemetryPanel({
  target,
  location,
  observationDate,
  nasaImage,
  satPassArc = null,
  planetMoons = [],
  saturnRings = null,
  horizonsMoonsLoading = false,
  onFocusMoon,
  onClose,
  onCenterCamera,
  onJumpToRise,
  onJumpToDate,
}: Props) {
  const ephemeris = useMemo(() => {
    if (!target || target.type === "satellite" || target.type === "fireball") return null;
    // Meteor radiant rises/transits/sets as a J2000 celestial coordinate (raDeg, decDeg)
    const riseType = target.type === "meteor" ? ("star" as const) : target.type;
    return computeRiseTransitSet(
      {
        id: target.id,
        type: riseType,
        raDeg: target.raDeg,
        decDeg: target.decDeg,
        azimuthDeg: target.azimuthDeg,
        altitudeDeg: target.altitudeDeg,
      },
      location,
      observationDate,
    );
  }, [target, location, observationDate]);

  const raDecFormatted = useMemo(() => {
    if (!target || typeof target.raDeg !== "number" || typeof target.decDeg !== "number") {
      return null;
    }
    return formatRaDec(target.raDeg, target.decDeg);
  }, [target]);

  const tzLabel = useMemo(
    () => formatObserverClock(observationDate, location, false).tzLabel,
    [observationDate, location],
  );

  if (!target) return null;

  const isAbove = target.altitudeDeg >= 0;
  const cProfile =
    target.type === "constellation"
      ? target.constellationProfile || getConstellationProfile(target.id || target.name)
      : null;

  const starProfile =
    target.type === "star"
      ? STAR_PROFILES[target.id] ||
        Object.values(STAR_PROFILES).find(
          (p) => p.name?.toLowerCase() === target.name.toLowerCase(),
        )
      : null;

  const bodyProfile =
    target.type === "planet" || target.type === "moon" || target.type === "sun"
      ? BODY_PROFILES[target.id.toLowerCase()]
      : null;

  const description =
    cProfile?.mythology ||
    target.nebulaInfo?.description ||
    starProfile?.description ||
    bodyProfile?.description ||
    (target.type === "comet" && target.cometInfo
      ? `Active ${target.cometInfo.orbitClass} comet propagated live from official NASA/JPL SBDB osculating orbital elements (Epoch JD ${target.cometInfo.epochJd.toFixed(1)}). Ion tail points physically anti-solar at PA ${Math.round(target.cometInfo.tailPaDeg)}°.`
      : target.type === "meteor" && target.meteorInfo
        ? `${target.meteorInfo.note} Radiant position and local rate predicted from J2000 solar longitude (λ☉ = ${target.meteorInfo.currentSolarLonDeg.toFixed(2)}°), radiant elevation, and lunar glare.`
        : target.type === "fireball" && target.fireballInfo
          ? `Observed atmospheric bolide recorded by US Government sensors and published via the NASA/JPL CNEOS Fireball Data API on ${target.fireballInfo.dateLabel} UTC.`
          : target.type === "satellite" && target.satelliteInfo
            ? `${target.satelliteInfo.categoryLabel} actively tracked via real-time SGP4 orbital propagation.`
            : `Recognized IAU celestial object observed from ${location.name}.`);

  const funFact =
    target.nebulaInfo?.funFact ||
    starProfile?.funFact ||
    bodyProfile?.funFact ||
    null;

  const distanceLabel =
    target.nebulaInfo?.distanceLy ||
    starProfile?.distanceLy ||
    bodyProfile?.distanceLy ||
    (target.cometInfo ? `${target.cometInfo.geocentricAu.toFixed(3)} AU` : null) ||
    (target.fireballInfo
      ? `${Math.round(target.fireballInfo.groundDistanceKm).toLocaleString()} km ground`
      : null) ||
    (target.satelliteInfo ? `${Math.round(target.satelliteInfo.rangeKm).toLocaleString()} km slant` : null);

  const artFile = cProfile?.artworkFile || null;

  return (
    <aside
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        clipPath:
          "polygon(14px 0%, calc(100% - 14px) 0%, 100% 14px, 100% calc(100% - 14px), calc(100% - 14px) 100%, 14px 100%, 0% calc(100% - 14px), 0% 14px)",
      }}
      className="pointer-events-auto fixed inset-x-3 bottom-18 z-30 flex max-h-[58dvh] sm:inset-x-auto sm:top-16 sm:right-5 sm:bottom-20 sm:max-h-none sm:w-[336px]"
    >
      <div
        style={{
          clipPath:
            "polygon(14px 0%, calc(100% - 14px) 0%, 100% 14px, 100% calc(100% - 14px), calc(100% - 14px) 100%, 14px 100%, 0% calc(100% - 14px), 0% 14px)",
        }}
        className="relative flex h-full w-full flex-col overflow-hidden bg-[#030917]/68 shadow-[inset_0_0_0_1px_rgba(125,211,252,0.22)] backdrop-blur-2xl"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-6 h-[1.5px] w-16 bg-gradient-to-r from-sky-400 to-transparent opacity-90"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-6 bottom-0 h-[1.5px] w-16 bg-gradient-to-l from-sky-400 to-transparent opacity-90"
        />
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-5 pt-4 pb-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[9.5px] font-medium tracking-[0.22em] text-sky-300 uppercase">
              {target.type === "constellation"
                ? `IAU Constellation${cProfile?.abbreviation ? ` · ${cProfile.abbreviation}` : ""}`
                : target.type === "nebula"
                  ? target.nebulaInfo?.messierNgc || "Deep Sky"
                  : target.type === "satellite"
                    ? `NORAD ${target.satelliteInfo?.noradId ?? ""}`
                    : target.type === "meteor" && target.meteorInfo
                      ? `IAU #${String(target.meteorInfo.iauNumber).padStart(3, "0")} · ${target.meteorInfo.code}`
                      : target.type === "fireball"
                        ? "NASA CNEOS Fireball"
                        : target.type}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-medium ${
                isAbove
                  ? "bg-emerald-400/15 text-emerald-300"
                  : "bg-slate-700/60 text-slate-400"
              }`}
            >
              {isAbove ? "Visible" : "Below Horizon"}
            </span>
          </div>
          <h3 className="mt-1 truncate text-base font-semibold tracking-tight text-white">
            {target.name}
          </h3>
          {cProfile?.englishName && (
            <p className="text-[11px] text-slate-400">{cProfile.englishName}</p>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close telemetry panel"
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/12 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {/* Visual Banner: Photorealistic 3D-Lit NASA Moon Phase OR Constellation Art OR NASA Imagery */}
        {target.type === "moon" && typeof target.phaseDeg === "number" && (
          <div className="flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
            <RealisticMoonCanvas phaseDeg={target.phaseDeg} sizePx={74} />
            <div className="space-y-1">
              <div className="text-xs font-semibold text-white">
                {moonPhaseName(target.phaseDeg)}
              </div>
              <div className="font-mono text-[11px] text-sky-300">
                {Math.round((target.illuminationFraction ?? 0.5) * 100)}% Illuminated
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                Phase Angle {target.phaseDeg.toFixed(1)}°
              </div>
            </div>
          </div>
        )}

        {target.type === "constellation" && artFile && (
          <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#020612]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/textures/constellations/${artFile}`}
              alt={target.name}
              className="h-36 w-full object-contain p-2 opacity-90"
            />
            {cProfile?.monthBestSeen && (
              <span className="absolute right-2.5 bottom-2 rounded-full border border-white/10 bg-black/70 px-2.5 py-0.5 font-mono text-[9.5px] text-sky-200 backdrop-blur-md">
                Best: {cProfile.monthBestSeen}
              </span>
            )}
          </div>
        )}

        {(target.type === "meteor" || target.type === "fireball") && (
          <div className="flex items-center gap-3.5 rounded-2xl border border-sky-300/20 bg-white/[0.03] p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/textures/meteor-icon.png"
              alt={target.name}
              className="h-14 w-14 shrink-0 object-contain drop-shadow-[0_0_10px_rgba(255,255,255,0.75)]"
            />
            <div className="min-w-0 space-y-1">
              {target.type === "meteor" && target.meteorInfo && (
                <>
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                      target.meteorInfo.status === "peak"
                        ? "bg-amber-400/20 text-amber-200"
                        : target.meteorInfo.status === "active"
                          ? "bg-sky-400/20 text-sky-200"
                          : "bg-slate-700/60 text-slate-300"
                    }`}
                  >
                    {target.meteorInfo.visibilityLabel}
                  </span>
                  <div className="font-mono text-xs font-semibold text-white tabular-nums">
                    {target.meteorInfo.predictedHourlyRate >= 1
                      ? `~${Math.round(target.meteorInfo.predictedHourlyRate)} meteors/hr`
                      : target.meteorInfo.predictedHourlyRate > 0
                        ? "< 1 meteor/hr"
                        : "0 / hr right now"}
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-400">
                    Parent: {target.meteorInfo.parentBody}
                  </div>
                </>
              )}
              {target.type === "fireball" && target.fireballInfo && (
                <>
                  <span className="inline-block rounded-full bg-amber-400/20 px-2 py-0.5 font-mono text-[9px] font-semibold text-amber-200 uppercase">
                    Observed Atmospheric Impact
                  </span>
                  <div className="font-mono text-xs font-semibold text-white tabular-nums">
                    {target.fireballInfo.impactEnergyKt.toFixed(2)} kt TNT
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-400">
                    {target.fireballInfo.dateLabel} UTC
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {target.type !== "moon" &&
          target.type !== "constellation" &&
          target.type !== "satellite" &&
          target.type !== "meteor" &&
          target.type !== "fireball" &&
          nasaImage?.imageUrl && (
            <div className="relative overflow-hidden border border-white/[0.1] bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={nasaImage.imageUrl}
                alt={nasaImage.title}
                className={`h-40 w-full ${
                  target.type === "planet" || target.type === "sun"
                    ? "object-contain p-1.5"
                    : "object-cover"
                }`}
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3 py-1.5 font-mono text-[9px] text-slate-300">
                {nasaImage.photographer}
              </div>
            </div>
          )}

        {/* Topocentric Coordinates Grid */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
            <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
              Azimuth
            </span>
            <span className="mt-0.5 block font-mono text-xs font-semibold text-white">
              {target.azimuthDeg.toFixed(1)}°{" "}
              <span className="text-sky-300">{compassBearing(target.azimuthDeg)}</span>
            </span>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
            <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
              Altitude
            </span>
            <span
              className={`mt-0.5 block font-mono text-xs font-semibold ${
                isAbove ? "text-emerald-300" : "text-slate-400"
              }`}
            >
              {target.altitudeDeg >= 0 ? "+" : ""}
              {target.altitudeDeg.toFixed(2)}°
            </span>
          </div>

          {raDecFormatted && (
            <>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  RA (J2000)
                </span>
                <span className="mt-0.5 block font-mono text-[11px] text-slate-200">
                  {raDecFormatted.raStr}
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Dec (J2000)
                </span>
                <span className="mt-0.5 block font-mono text-[11px] text-slate-200">
                  {raDecFormatted.decStr}
                </span>
              </div>
            </>
          )}

          {target.type === "comet" && target.cometInfo && (
            <>
              <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/[0.06] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-cyan-200/80 uppercase">
                  Sun Dist (r)
                </span>
                <span className="mt-0.5 block font-mono text-xs text-white">
                  {target.cometInfo.heliocentricAu.toFixed(3)} AU
                </span>
              </div>
              <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/[0.06] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-cyan-200/80 uppercase">
                  Perihelion (q)
                </span>
                <span className="mt-0.5 block font-mono text-xs text-white">
                  {target.cometInfo.perihelionAu.toFixed(3)} AU
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Perihelion Date
                </span>
                <span className="mt-0.5 block font-mono text-[11px] text-cyan-200">
                  {target.cometInfo.perihelionDateIso}
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Elong / Tail PA
                </span>
                <span className="mt-0.5 block font-mono text-[11px] text-slate-200">
                  {target.cometInfo.elongationDeg.toFixed(1)}° · {Math.round(target.cometInfo.tailPaDeg)}°
                </span>
              </div>
              <div className="col-span-2 flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-1.5 font-mono text-[9.5px] text-slate-400">
                <span>Eccentricity e = {target.cometInfo.eccentricity.toFixed(4)}</span>
                <span className="text-cyan-300/90">NASA/JPL SBDB</span>
              </div>
            </>
          )}

          {target.type === "meteor" && target.meteorInfo && (
            <>
              <div className="rounded-xl border border-sky-400/20 bg-sky-400/[0.06] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-sky-200/80 uppercase">
                  Predicted Rate
                </span>
                <span className="mt-0.5 block font-mono text-xs font-semibold text-white tabular-nums">
                  {target.meteorInfo.predictedHourlyRate >= 1
                    ? `~${Math.round(target.meteorInfo.predictedHourlyRate)} / hr`
                    : target.meteorInfo.predictedHourlyRate > 0
                      ? "< 1 / hr"
                      : "0 / hr"}
                </span>
              </div>
              <div className="rounded-xl border border-sky-400/20 bg-sky-400/[0.06] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-sky-200/80 uppercase">
                  ZHR (Now / Peak)
                </span>
                <span className="mt-0.5 block font-mono text-xs text-white tabular-nums">
                  {Math.round(target.meteorInfo.predictedZhrNow)} /{" "}
                  {target.meteorInfo.isVariable ? `${target.meteorInfo.zhrMax}*` : target.meteorInfo.zhrMax}
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Entry Velocity
                </span>
                <span className="mt-0.5 block font-mono text-xs text-white tabular-nums">
                  {target.meteorInfo.velocityKmS} km/s
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Pop Index / LM
                </span>
                <span className="mt-0.5 block font-mono text-[11px] text-slate-200 tabular-nums">
                  r={target.meteorInfo.popIndexR.toFixed(1)} ·{" "}
                  {target.meteorInfo.limitingMag > 0
                    ? `${target.meteorInfo.limitingMag.toFixed(1)}m`
                    : "Day"}
                </span>
              </div>
              <div className="col-span-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Predicted Peak (λ☉ {target.meteorInfo.peakSolarLonDeg.toFixed(2)}°)
                </span>
                <span className="mt-0.5 block font-mono text-[11px] text-amber-200 tabular-nums">
                  {target.meteorInfo.peakDateIso.replace("T", " ").slice(0, 16)} UTC
                </span>
              </div>
              <div className="col-span-2 flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-1.5 font-mono text-[9.5px] text-slate-400">
                <span>Moon {Math.round(target.meteorInfo.moonIllumination * 100)}%</span>
                <span className="text-sky-300/90">IAU MDC · IMO Working List</span>
              </div>
            </>
          )}

          {target.type === "fireball" && target.fireballInfo && (
            <>
              <div className="rounded-xl border border-amber-400/22 bg-amber-400/[0.06] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-amber-200/85 uppercase">
                  Impact Energy
                </span>
                <span className="mt-0.5 block font-mono text-xs font-semibold text-white tabular-nums">
                  {target.fireballInfo.impactEnergyKt.toFixed(2)} kt TNT
                </span>
              </div>
              <div className="rounded-xl border border-amber-400/22 bg-amber-400/[0.06] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-amber-200/85 uppercase">
                  Burst Alt
                </span>
                <span className="mt-0.5 block font-mono text-xs text-white tabular-nums">
                  {target.fireballInfo.altitudeKm !== null
                    ? `${target.fireballInfo.altitudeKm.toFixed(1)} km`
                    : "Unreported"}
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Velocity
                </span>
                <span className="mt-0.5 block font-mono text-xs text-white tabular-nums">
                  {target.fireballInfo.velocityKmS !== null
                    ? `${target.fireballInfo.velocityKmS.toFixed(1)} km/s`
                    : "Unreported"}
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Radiated Energy
                </span>
                <span className="mt-0.5 block font-mono text-[11px] text-slate-200 tabular-nums">
                  {target.fireballInfo.radiatedEnergy10e10J.toFixed(1)}×10¹⁰ J
                </span>
              </div>
              <div className="col-span-2 flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-1.5 font-mono text-[9.5px] text-slate-400">
                <span>
                  {Math.abs(target.fireballInfo.latitude).toFixed(1)}°
                  {target.fireballInfo.latitude >= 0 ? "N" : "S"},{" "}
                  {Math.abs(target.fireballInfo.longitude).toFixed(1)}°
                  {target.fireballInfo.longitude >= 0 ? "E" : "W"}
                </span>
                <span className="text-amber-300/90">NASA/JPL CNEOS</span>
              </div>
            </>
          )}

          {target.type === "satellite" && target.satelliteInfo ? (
            <>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Orbit Alt
                </span>
                <span className="mt-0.5 block font-mono text-xs text-emerald-300">
                  {Math.round(target.satelliteInfo.altitudeKm).toLocaleString()} km
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Velocity
                </span>
                <span className="mt-0.5 block font-mono text-xs text-white">
                  {target.satelliteInfo.speedKmS.toFixed(2)} km/s
                </span>
              </div>
              <div className="col-span-2 flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 font-mono text-[10px]">
                <span className="text-slate-400">Illumination (ECI Shadow)</span>
                <span
                  className={
                    target.satelliteInfo.isSunlit ? "font-semibold text-amber-300" : "text-sky-300"
                  }
                >
                  {target.satelliteInfo.isSunlit ? "Sunlit (Reflective)" : "In Earth Shadow"}
                </span>
              </div>
              {satPassArc && (
                <div className="col-span-2 space-y-1.5 rounded-xl border border-amber-300/20 bg-amber-300/[0.05] px-3 py-2 font-mono text-[10px]">
                  <div className="flex items-center justify-between">
                    <span className="text-amber-200/90 uppercase">
                      {satPassArc.isUpcoming ? "Next SGP4 Pass Arc" : "Active SGP4 Pass Arc"}
                    </span>
                    <span className="text-white tabular-nums">Max {satPassArc.maxAltDeg}°</span>
                  </div>
                  <div className="flex items-center justify-between text-[9.5px] text-slate-300 tabular-nums">
                    <span>
                      Peak{" "}
                      {formatObserverClock(new Date(satPassArc.peakTimeIso), location, false).time}
                    </span>
                    <span className="text-slate-400">
                      <span className="text-amber-300">━ Sunlit</span> ·{" "}
                      <span className="text-sky-300">┄ Eclipse</span>
                    </span>
                  </div>
                </div>
              )}
            </>
          ) : target.type !== "meteor" && target.type !== "fireball" ? (
            <>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Magnitude
                </span>
                <span className="mt-0.5 block font-mono text-xs text-white">
                  {Number.isFinite(target.mag) ? `${target.mag.toFixed(2)} V` : "—"}
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Distance
                </span>
                <span className="mt-0.5 block truncate font-mono text-[11px] text-slate-200">
                  {distanceLabel || (cProfile?.quadrant ? `Quad ${cProfile.quadrant}` : "—")}
                </span>
              </div>
            </>
          ) : null}
        </div>

        {/* Telescopic Eyepiece Preview & Live Planetary Moons (Jupiter / Saturn / Mars / Ice Giants) */}
        {target.type === "planet" &&
          (target.id === "jupiter" ||
            target.id === "saturn" ||
            target.id === "mars" ||
            target.id === "uranus" ||
            target.id === "neptune") && (
            <div className="space-y-2 rounded-2xl border border-sky-300/20 bg-white/[0.025] p-3.5">
              <div className="flex items-center justify-between font-mono text-[9.5px] tracking-[0.14em] text-sky-200 uppercase">
                <span>
                  {target.id === "jupiter"
                    ? "Galilean Moons (Live Optics)"
                    : target.id === "saturn"
                      ? "Saturn Rings & Moons"
                      : "Natural Satellites (JPL)"}
                </span>
                {target.id === "saturn" && saturnRings && (
                  <span className="text-amber-200 tabular-nums">
                    Tilt {saturnRings.ringTiltDeg >= 0 ? "+" : ""}
                    {saturnRings.ringTiltDeg.toFixed(1)}°
                  </span>
                )}
              </div>

              {/* Jupiter Galilean Inline Diagram OR Saturn Ring Tilt Diagram */}
              {(target.id === "jupiter" || (target.id === "saturn" && saturnRings)) && (
                <div className="flex items-center justify-center rounded-xl border border-white/[0.07] bg-[#02050d] py-2">
                  <svg viewBox="-120 -34 240 68" className="h-16 w-full max-w-[260px]">
                    <line x1="-114" y1="0" x2="114" y2="0" stroke="rgba(148,163,184,0.16)" strokeDasharray="2 3" />
                    {target.id === "jupiter" ? (
                      <>
                        <circle cx="0" cy="0" r="8" fill="#f5deb3" stroke="#d97706" strokeWidth="0.8" />
                        <line x1="-7" y1="-2.2" x2="7" y2="-2.2" stroke="#b45309" strokeWidth="1.2" opacity="0.65" />
                        <line x1="-7" y1="2.2" x2="7" y2="2.2" stroke="#b45309" strokeWidth="1.2" opacity="0.65" />
                        {planetMoons.map((m) => {
                          const scale = 9.5; // px per arcmin
                          const px = Math.max(-110, Math.min(110, m.offsetEastArcmin * scale));
                          const py = Math.max(-24, Math.min(24, -m.offsetNorthArcmin * scale));
                          return (
                            <g key={m.id}>
                              <circle cx={px} cy={py} r="2.3" fill={m.colorHex} />
                              <text
                                x={px}
                                y={py >= 0 ? -9 : 14}
                                textAnchor="middle"
                                fontSize="7"
                                fill="#e2e8f0"
                                fontFamily="monospace"
                              >
                                {m.name[0]}
                              </text>
                            </g>
                          );
                        })}
                      </>
                    ) : (
                      saturnRings && (
                        <g transform={`rotate(${(saturnRings.northPolePaDeg % 180) - 90})`}>
                          <ellipse
                            cx="0"
                            cy="0"
                            rx="24"
                            ry={Math.max(1.8, Math.abs(Math.sin((saturnRings.ringTiltDeg * Math.PI) / 180)) * 24)}
                            fill="none"
                            stroke="#fde68a"
                            strokeWidth="3.2"
                            opacity="0.72"
                          />
                          <circle cx="0" cy="0" r="9" fill="#f3dfb8" />
                        </g>
                      )
                    )}
                  </svg>
                </div>
              )}

              {target.id === "saturn" && saturnRings && (
                <div className="flex items-center justify-between font-mono text-[9.5px] text-slate-400">
                  <span>Apparent A-Ring: {saturnRings.majorDiameterArcsec.toFixed(1)}″</span>
                  <span>PA {Math.round(saturnRings.northPolePaDeg)}°</span>
                </div>
              )}

              {horizonsMoonsLoading && planetMoons.length === 0 ? (
                <p className="font-mono text-[10px] text-slate-400">
                  Syncing ephemeris from NASA/JPL Horizons…
                </p>
              ) : planetMoons.length === 0 ? (
                <p className="font-mono text-[10px] text-slate-400">
                  Offline — connect once for this date to load NASA/JPL Horizons moons.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                  {planetMoons.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onFocusMoon?.(m.azDeg, m.altDeg)}
                      title={`Zoom 1.2° to ${m.name} in Sky Map`}
                      className="flex cursor-pointer items-center justify-between gap-1 rounded-lg border border-white/[0.07] bg-white/[0.03] px-2 py-1.5 text-left transition-colors hover:border-sky-300/40 hover:bg-sky-400/12"
                    >
                      <span className="truncate font-semibold text-white">{m.name}</span>
                      <span className="shrink-0 text-sky-300 tabular-nums">
                        {m.separationArcmin.toFixed(1)}′
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

        {/* Observer-Local Rise / Transit / Set Schedule */}
        {ephemeris && (
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5">
            <div className="mb-2 flex items-center justify-between font-mono text-[9px] tracking-[0.18em] text-slate-400 uppercase">
              <span>Local Schedule ({location.name})</span>
              <span className="text-slate-500">{tzLabel}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white/[0.03] py-2">
                <Sunrise className="mx-auto h-3.5 w-3.5 text-amber-300" />
                <span className="mt-1 block font-mono text-[9px] text-slate-400">
                  RISE
                </span>
                <span className="block font-mono text-[11px] font-semibold text-white">
                  {ephemeris.riseTime}
                </span>
              </div>
              <div className="rounded-xl bg-white/[0.03] py-2">
                <ArrowUp className="mx-auto h-3.5 w-3.5 text-sky-300" />
                <span className="mt-1 block font-mono text-[9px] text-slate-400">
                  TRANSIT
                </span>
                <span className="block font-mono text-[11px] font-semibold text-white">
                  {ephemeris.transitTime}
                </span>
              </div>
              <div className="rounded-xl bg-white/[0.03] py-2">
                <Sunset className="mx-auto h-3.5 w-3.5 text-rose-300" />
                <span className="mt-1 block font-mono text-[9px] text-slate-400">
                  SET
                </span>
                <span className="block font-mono text-[11px] font-semibold text-white">
                  {ephemeris.setTime}
                </span>
              </div>
            </div>
            {ephemeris.maxAltitudeDeg !== null && (
              <p className="mt-2 text-center font-mono text-[9.5px] text-slate-400">
                Max Culmination Altitude:{" "}
                <span className="text-slate-200">
                  {Math.min(90, ephemeris.maxAltitudeDeg).toFixed(1)}°
                </span>
              </p>
            )}
          </div>
        )}

        {/* Description & Fun Fact */}
        <p className="text-xs leading-relaxed text-slate-300">{description}</p>

        {funFact && (
          <div className="rounded-2xl border border-sky-400/20 bg-sky-400/[0.06] p-3 text-[11px] leading-relaxed text-sky-100/90">
            <span className="mb-1 inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.18em] text-sky-300 uppercase">
              <Sparkles className="h-3 w-3" />
              Astrophysics Note
            </span>
            <p>{funFact}</p>
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="flex items-center gap-2 border-t border-white/[0.08] bg-white/[0.02] px-4 py-3">
        <button
          type="button"
          onClick={() => onCenterCamera(target.azimuthDeg, target.altitudeDeg)}
          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.06] py-2 text-[11px] font-medium text-white transition-colors hover:bg-white/[0.12]"
        >
          <Crosshair className="h-3.5 w-3.5 text-sky-300" />
          <span>Center</span>
        </button>

        {target.type === "meteor" && target.meteorInfo && onJumpToDate && (
          <button
            type="button"
            onClick={() => onJumpToDate(new Date(target.meteorInfo!.peakDateIso))}
            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-sky-400 py-2 text-[11px] font-semibold text-slate-950 transition-colors hover:bg-sky-300"
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Jump to Peak</span>
          </button>
        )}

        {target.type === "fireball" && target.fireballInfo && onJumpToDate && (
          <button
            type="button"
            onClick={() => onJumpToDate(new Date(target.fireballInfo!.dateUtcIso))}
            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-amber-300 py-2 text-[11px] font-semibold text-slate-950 transition-colors hover:bg-amber-200"
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Jump to Event</span>
          </button>
        )}

        {!isAbove &&
          target.type !== "meteor" &&
          target.type !== "fireball" &&
          ephemeris &&
          ephemeris.hoursUntilRise &&
          ephemeris.hoursUntilRise > 0 && (
          <button
            type="button"
            onClick={() => onJumpToRise(ephemeris.hoursUntilRise! + 0.25)}
            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-sky-400 py-2 text-[11px] font-semibold text-slate-950 transition-colors hover:bg-sky-300"
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Jump to Rise</span>
          </button>
        )}

        {target.type === "constellation" && (
          <a
            href={`https://en.wikipedia.org/wiki/${encodeURIComponent(target.name)}_(constellation)`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-[11px] text-slate-300 hover:bg-white/[0.1] hover:text-white"
            title="Read IAU reference on Wikipedia"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
      </div>
    </aside>
  );
}
