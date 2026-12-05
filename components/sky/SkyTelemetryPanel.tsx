"use client";

import mobileStyles from "./SkyMobileControls.module.css";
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
import {
  DEFAULT_SMALLSAT_SPRITE,
  resolveSatelliteSpritePath,
} from "@/lib/satellites/satelliteCatalog";
import { getNaturalSatelliteById } from "@/lib/astronomy/planetaryMoonCatalog";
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
    | "planetary_moon"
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
  planetaryMoonInfo?: PlanetaryMoonTelemetry;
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
  prestigeMobile?: boolean;
  target: SelectedSkyTarget | null;
  location: ObserverLocation;
  observationDate: Date;
  nasaImage: NasaImageState | null;
  satPassArc?: SelectedSatellitePassArc | null;
  planetMoons?: PlanetaryMoonTelemetry[];
  saturnRings?: SaturnRingGeometry | null;
  horizonsMoonsLoading?: boolean;
  onFocusMoon?: (azDeg: number, altDeg: number) => void;
  onSelectPlanetMoon?: (moon: PlanetaryMoonTelemetry) => void;
  onSelectParentPlanet?: (planetId: string) => void;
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
  prestigeMobile = false,
  target,
  location,
  observationDate,
  nasaImage,
  satPassArc = null,
  planetMoons = [],
  saturnRings = null,
  horizonsMoonsLoading = false,
  onFocusMoon,
  onSelectPlanetMoon,
  onSelectParentPlanet,
  onClose,
  onCenterCamera,
  onJumpToRise,
  onJumpToDate,
}: Props) {
  const ephemeris = useMemo(() => {
    if (!target || target.type === "satellite" || target.type === "fireball") return null;
    // Meteor radiant & planetary moons rise/transit/set as J2000 celestial coordinates (raDeg, decDeg)
    const riseType =
      target.type === "meteor" || target.type === "planetary_moon"
        ? ("star" as const)
        : target.type;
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

  const planetaryMoonCatalogDef =
    target.type === "planetary_moon" && target.planetaryMoonInfo
      ? getNaturalSatelliteById(target.planetaryMoonInfo.catalogId)
      : null;

  const description =
    cProfile?.mythology ||
    target.nebulaInfo?.description ||
    starProfile?.description ||
    bodyProfile?.description ||
    (target.type === "planetary_moon" && target.planetaryMoonInfo
      ? `${planetaryMoonCatalogDef?.summary ?? `Natural satellite of ${target.planetaryMoonInfo.parentId}.`} Tracked via ${target.planetaryMoonInfo.source}.`
      : target.type === "comet" && target.cometInfo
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

  const chamferStyle = prestigeMobile
    ? undefined
    : {
        clipPath:
          "polygon(14px 0%, calc(100% - 14px) 0%, 100% 14px, 100% calc(100% - 14px), calc(100% - 14px) 100%, 14px 100%, 0% calc(100% - 14px), 0% 14px)",
      };

  const accentText = prestigeMobile ? "text-[#e8c682]" : "text-sky-300";
  const accentSoftText = prestigeMobile ? "text-[#f6e4bc]" : "text-sky-200";
  const accentCard = prestigeMobile
    ? "border-[#e8c682]/24 bg-[#e8c682]/[0.06]"
    : "border-cyan-400/20 bg-cyan-400/[0.06]";
  const accentSkyCard = prestigeMobile
    ? "border-[#e8c682]/22 bg-[#e8c682]/[0.05]"
    : "border-sky-400/20 bg-sky-400/[0.06]";

  return (
    <aside
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={chamferStyle}
      className={
        prestigeMobile
          ? `${mobileStyles.targetPanel} pointer-events-auto inset-x-3 z-40 flex`
          : "pointer-events-auto fixed inset-x-3 bottom-18 z-30 flex max-h-[58dvh] sm:inset-x-auto sm:top-16 sm:right-5 sm:bottom-20 sm:max-h-none sm:w-[336px]"
      }
    >
      <div
        style={chamferStyle}
        className={
          prestigeMobile
            ? "relative flex h-full w-full flex-col overflow-hidden rounded-[22px] border border-white/[0.14] bg-[#030710]/88 shadow-[0_24px_56px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-2xl"
            : "relative flex h-full w-full flex-col overflow-hidden bg-[#030917]/68 shadow-[inset_0_0_0_1px_rgba(125,211,252,0.22)] backdrop-blur-2xl"
        }
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-0 left-6 h-[1.5px] w-16 opacity-90 ${
            prestigeMobile
              ? "bg-gradient-to-r from-[#e8c682] to-transparent"
              : "bg-gradient-to-r from-sky-400 to-transparent"
          }`}
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute right-6 bottom-0 h-[1.5px] w-16 opacity-90 ${
            prestigeMobile
              ? "bg-gradient-to-l from-[#e8c682]/75 to-transparent"
              : "bg-gradient-to-l from-sky-400 to-transparent"
          }`}
        />
      {/* Header */}
      <div
        className={`flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.08] ${
          prestigeMobile ? "px-4 pt-3.5 pb-3" : "px-5 pt-4 pb-3.5"
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`font-mono text-[9.5px] font-medium tracking-[0.20em] uppercase ${accentText}`}
            >
              {target.type === "constellation"
                ? `IAU Constellation${cProfile?.abbreviation ? ` · ${cProfile.abbreviation}` : ""}`
                : target.type === "nebula"
                  ? target.nebulaInfo?.messierNgc || "Deep Sky"
                  : target.type === "satellite"
                    ? `NORAD ${target.satelliteInfo?.noradId ?? ""}`
                    : target.type === "planetary_moon" && target.planetaryMoonInfo
                      ? `Moon of ${target.planetaryMoonInfo.parentId}${planetaryMoonCatalogDef ? ` · JPL ${planetaryMoonCatalogDef.jplId}` : ""}`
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
                  : "bg-white/[0.07] text-slate-400"
              }`}
            >
              {isAbove ? "Visible" : "Below Horizon"}
            </span>
          </div>
          <h3
            className={`mt-1 break-words text-white ${
              prestigeMobile
                ? "font-[family-name:var(--font-orbitron)] text-[14.5px] leading-snug font-normal tracking-[0.12em] uppercase"
                : "truncate text-base font-semibold tracking-tight"
            }`}
          >
            {target.name}
          </h3>
          {cProfile?.englishName && (
            <p className="mt-0.5 text-[11px] text-slate-400">{cProfile.englishName}</p>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close telemetry panel"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.05] text-slate-300 transition-colors hover:bg-white/12 hover:text-white active:scale-92"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div
        className={`flex-1 overflow-y-auto overscroll-contain ${
          prestigeMobile ? "space-y-3 px-4 py-3.5" : "space-y-4 p-5"
        }`}
      >
        {/* Visual Banner: Photorealistic 3D-Lit NASA Moon Phase OR Constellation Art OR NASA Imagery */}
        {target.type === "moon" && typeof target.phaseDeg === "number" && (
          <div className="flex items-center gap-3.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3">
            <RealisticMoonCanvas phaseDeg={target.phaseDeg} sizePx={prestigeMobile ? 64 : 74} />
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-semibold text-white">
                {moonPhaseName(target.phaseDeg)}
              </div>
              <div className={`font-mono text-[11px] ${accentText}`}>
                {Math.round((target.illuminationFraction ?? 0.5) * 100)}% Illuminated
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                Phase Angle {target.phaseDeg.toFixed(1)}°
              </div>
            </div>
          </div>
        )}

        {target.type === "constellation" && artFile && (
          <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#02050d]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/textures/constellations/${artFile}`}
              alt={target.name}
              className={`w-full object-contain p-2 opacity-90 ${prestigeMobile ? "h-28" : "h-36"}`}
            />
            {cProfile?.monthBestSeen && (
              <span
                className={`absolute right-2.5 bottom-2 rounded-full border border-white/10 bg-black/75 px-2.5 py-0.5 font-mono text-[9.5px] backdrop-blur-md ${accentSoftText}`}
              >
                Best: {cProfile.monthBestSeen}
              </span>
            )}
          </div>
        )}

        {(target.type === "meteor" || target.type === "fireball") && (
          <div className={`flex items-center gap-3 rounded-2xl border p-3 ${accentSkyCard}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/textures/meteor-icon.png"
              alt={target.name}
              className="h-12 w-12 shrink-0 object-contain drop-shadow-[0_0_10px_rgba(255,255,255,0.75)]"
            />
            <div className="min-w-0 space-y-1">
              {target.type === "meteor" && target.meteorInfo && (
                <>
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                      target.meteorInfo.status === "peak"
                        ? "bg-amber-400/20 text-amber-200"
                        : target.meteorInfo.status === "active"
                          ? prestigeMobile
                            ? "bg-[#e8c682]/18 text-[#f6e4bc]"
                            : "bg-sky-400/20 text-sky-200"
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
                  <div className="break-words font-mono text-[10px] text-slate-400">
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
                  <div className="break-words font-mono text-[10px] text-slate-400">
                    {target.fireballInfo.dateLabel} UTC
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {target.type === "satellite" && target.satelliteInfo && (() => {
          const satSpriteSrc = resolveSatelliteSpritePath({
            noradId: target.satelliteInfo.noradId,
            id: target.id,
            name: target.satelliteInfo.name,
          });
          const isSmallSatRender = satSpriteSrc === DEFAULT_SMALLSAT_SPRITE;
          return (
            <div
              className={`relative overflow-hidden border border-white/[0.1] bg-[radial-gradient(circle_at_50%_45%,rgba(14,34,62,0.78),rgba(2,6,18,0.98))] ${
                prestigeMobile ? "rounded-2xl" : "rounded-xl"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={satSpriteSrc}
                alt={target.satelliteInfo.name}
                className={`w-full ${prestigeMobile ? "h-28" : "h-36"} object-contain p-3 drop-shadow-[0_10px_24px_rgba(0,0,0,0.85)]`}
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3 py-1.5 font-mono text-[9px] text-slate-300">
                {isSmallSatRender
                  ? `Orbital Class Render · ${target.satelliteInfo.categoryLabel}`
                  : `Spacecraft Hardware Render · NORAD ${target.satelliteInfo.noradId}`}
              </div>
            </div>
          );
        })()}

        {target.type === "planetary_moon" && target.planetaryMoonInfo && planetaryMoonCatalogDef && (
          <div
            className={`relative overflow-hidden border border-white/[0.1] bg-[radial-gradient(circle_at_50%_45%,rgba(16,32,58,0.75),rgba(2,6,18,0.98))] ${
              prestigeMobile ? "rounded-2xl" : "rounded-xl"
            }`}
          >
            <div className={`flex items-center justify-center ${prestigeMobile ? "h-28" : "h-36"} p-3`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={planetaryMoonCatalogDef.texturePath}
                alt={planetaryMoonCatalogDef.name}
                className="h-20 w-20 rounded-full border border-white/20 object-cover shadow-[0_8px_24px_rgba(0,0,0,0.85)]"
              />
            </div>
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3 py-1.5 font-mono text-[9px] text-slate-300">
              <span>{target.planetaryMoonInfo.source}</span>
              <span>{target.planetaryMoonInfo.stateNote}</span>
            </div>
          </div>
        )}

        {target.type !== "moon" &&
          target.type !== "planetary_moon" &&
          target.type !== "constellation" &&
          target.type !== "satellite" &&
          target.type !== "meteor" &&
          target.type !== "fireball" &&
          nasaImage?.imageUrl && (
            <div
              className={`relative overflow-hidden border border-white/[0.1] bg-black ${
                prestigeMobile ? "rounded-2xl" : ""
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={nasaImage.imageUrl}
                alt={nasaImage.title}
                className={`w-full ${prestigeMobile ? "h-28" : "h-40"} ${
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
            <span className="mt-0.5 block font-mono text-xs font-semibold text-white tabular-nums">
              {target.azimuthDeg.toFixed(1)}°{" "}
              <span className={accentText}>{compassBearing(target.azimuthDeg)}</span>
            </span>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
            <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
              Altitude
            </span>
            <span
              className={`mt-0.5 block font-mono text-xs font-semibold tabular-nums ${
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
                <span className="mt-0.5 block font-mono text-[11px] text-slate-200 tabular-nums">
                  {raDecFormatted.raStr}
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Dec (J2000)
                </span>
                <span className="mt-0.5 block font-mono text-[11px] text-slate-200 tabular-nums">
                  {raDecFormatted.decStr}
                </span>
              </div>
            </>
          )}

          {target.type === "comet" && target.cometInfo && (
            <>
              <div className={`rounded-xl border px-3 py-2 ${accentCard}`}>
                <span className={`block font-mono text-[9px] tracking-[0.16em] uppercase ${accentSoftText}/85`}>
                  Sun Dist (r)
                </span>
                <span className="mt-0.5 block font-mono text-xs text-white tabular-nums">
                  {target.cometInfo.heliocentricAu.toFixed(3)} AU
                </span>
              </div>
              <div className={`rounded-xl border px-3 py-2 ${accentCard}`}>
                <span className={`block font-mono text-[9px] tracking-[0.16em] uppercase ${accentSoftText}/85`}>
                  Perihelion (q)
                </span>
                <span className="mt-0.5 block font-mono text-xs text-white tabular-nums">
                  {target.cometInfo.perihelionAu.toFixed(3)} AU
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Perihelion Date
                </span>
                <span className={`mt-0.5 block font-mono text-[11px] tabular-nums ${accentSoftText}`}>
                  {target.cometInfo.perihelionDateIso}
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Elong / Tail PA
                </span>
                <span className="mt-0.5 block font-mono text-[11px] text-slate-200 tabular-nums">
                  {target.cometInfo.elongationDeg.toFixed(1)}° · {Math.round(target.cometInfo.tailPaDeg)}°
                </span>
              </div>
              <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-1.5 font-mono text-[9.5px] text-slate-400">
                <span>Eccentricity e = {target.cometInfo.eccentricity.toFixed(4)}</span>
                <span className={accentText}>NASA/JPL SBDB</span>
              </div>
            </>
          )}

          {target.type === "meteor" && target.meteorInfo && (
            <>
              <div className={`rounded-xl border px-3 py-2 ${accentSkyCard}`}>
                <span className={`block font-mono text-[9px] tracking-[0.16em] uppercase ${accentSoftText}/85`}>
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
              <div className={`rounded-xl border px-3 py-2 ${accentSkyCard}`}>
                <span className={`block font-mono text-[9px] tracking-[0.16em] uppercase ${accentSoftText}/85`}>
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
              <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-1.5 font-mono text-[9.5px] text-slate-400">
                <span>Moon {Math.round(target.meteorInfo.moonIllumination * 100)}%</span>
                <span className={accentText}>IAU MDC · IMO Working List</span>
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

          {target.type === "planetary_moon" && target.planetaryMoonInfo && (
            <>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Parent Sep
                </span>
                <span className={`mt-0.5 block font-mono text-xs tabular-nums ${accentSoftText}`}>
                  {target.planetaryMoonInfo.separationArcmin.toFixed(2)}′
                </span>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                  Offset (E / N)
                </span>
                <span className="mt-0.5 block font-mono text-[11px] text-white tabular-nums">
                  {target.planetaryMoonInfo.offsetEastArcmin >= 0 ? "+" : ""}
                  {target.planetaryMoonInfo.offsetEastArcmin.toFixed(1)}′ /{" "}
                  {target.planetaryMoonInfo.offsetNorthArcmin >= 0 ? "+" : ""}
                  {target.planetaryMoonInfo.offsetNorthArcmin.toFixed(1)}′
                </span>
              </div>
              {planetaryMoonCatalogDef && (
                <>
                  <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                    <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                      Mean Radius
                    </span>
                    <span className="mt-0.5 block font-mono text-xs text-white tabular-nums">
                      {planetaryMoonCatalogDef.meanRadiusKm.toLocaleString()} km
                    </span>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
                    <span className="block font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
                      Orbital Period
                    </span>
                    <span className="mt-0.5 block font-mono text-xs text-white tabular-nums">
                      {planetaryMoonCatalogDef.orbitalPeriodDays < 2
                        ? `${(planetaryMoonCatalogDef.orbitalPeriodDays * 24).toFixed(2)} h`
                        : `${planetaryMoonCatalogDef.orbitalPeriodDays.toFixed(2)} d`}
                    </span>
                  </div>
                </>
              )}
              {onSelectParentPlanet && (
                <button
                  type="button"
                  onClick={() => onSelectParentPlanet(target.planetaryMoonInfo!.parentId)}
                  className={`col-span-2 flex min-h-9 cursor-pointer items-center justify-center rounded-xl border px-3 py-1.5 font-mono text-[10px] font-semibold tracking-[0.12em] uppercase transition-colors ${
                    prestigeMobile
                      ? "border-[#e8c682]/40 bg-[#e8c682]/14 text-[#f6e4bc] hover:bg-[#e8c682]/22"
                      : "border-sky-300/35 bg-sky-400/12 text-sky-100 hover:bg-sky-400/20"
                  }`}
                >
                  ← Back to {target.planetaryMoonInfo.parentId}
                </button>
              )}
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
                <span
                  className={`mt-0.5 block font-mono text-[11px] text-slate-200 ${
                    prestigeMobile ? "break-words leading-snug" : "truncate"
                  }`}
                >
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
            <div className={`space-y-2 rounded-2xl border p-3.5 ${accentSkyCard}`}>
              <div className={`flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] tracking-[0.14em] uppercase ${accentSoftText}`}>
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
                      onClick={() => {
                        if (onSelectPlanetMoon) {
                          onSelectPlanetMoon(m);
                        } else {
                          onFocusMoon?.(m.azDeg, m.altDeg);
                        }
                      }}
                      title={`Inspect & Zoom 1.2° to ${m.name} in Sky Map`}
                      className={`flex cursor-pointer items-center justify-between gap-1 rounded-xl border border-white/[0.07] bg-white/[0.03] px-2.5 py-1.5 text-left transition-colors ${
                        prestigeMobile
                          ? "hover:border-[#e8c682]/45 hover:bg-[#e8c682]/14"
                          : "hover:border-sky-300/40 hover:bg-sky-400/12"
                      }`}
                    >
                      <span className="truncate font-semibold text-white">{m.name}</span>
                      <span className={`shrink-0 tabular-nums ${accentText}`}>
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
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1 font-mono text-[9px] tracking-[0.16em] text-slate-400 uppercase">
              <span className="break-words">Local Schedule ({location.name})</span>
              <span className="shrink-0 text-slate-500">{tzLabel}</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-xl bg-white/[0.03] px-1 py-2">
                <Sunrise className="mx-auto h-3.5 w-3.5 text-[#e8c682]" />
                <span className="mt-1 block font-mono text-[8.5px] text-slate-400">
                  RISE
                </span>
                <span className="block font-mono text-[11px] font-semibold text-white tabular-nums">
                  {ephemeris.riseTime}
                </span>
              </div>
              <div className="rounded-xl bg-white/[0.03] px-1 py-2">
                <ArrowUp className={`mx-auto h-3.5 w-3.5 ${accentText}`} />
                <span className="mt-1 block font-mono text-[8.5px] text-slate-400">
                  TRANSIT
                </span>
                <span className="block font-mono text-[11px] font-semibold text-white tabular-nums">
                  {ephemeris.transitTime}
                </span>
              </div>
              <div className="rounded-xl bg-white/[0.03] px-1 py-2">
                <Sunset className="mx-auto h-3.5 w-3.5 text-rose-300" />
                <span className="mt-1 block font-mono text-[8.5px] text-slate-400">
                  SET
                </span>
                <span className="block font-mono text-[11px] font-semibold text-white tabular-nums">
                  {ephemeris.setTime}
                </span>
              </div>
            </div>
            {ephemeris.maxAltitudeDeg !== null && (
              <p className="mt-2 text-center font-mono text-[9.5px] text-slate-400">
                Max Culmination Altitude:{" "}
                <span className="text-slate-200 tabular-nums">
                  {Math.min(90, ephemeris.maxAltitudeDeg).toFixed(1)}°
                </span>
              </p>
            )}
          </div>
        )}

        {/* Description & Fun Fact */}
        <p className="text-xs leading-relaxed text-slate-300">{description}</p>

        {funFact && (
          <div
            className={`rounded-2xl border p-3 text-[11px] leading-relaxed ${
              prestigeMobile
                ? "border-[#e8c682]/22 bg-[#e8c682]/[0.06] text-[#f6e4bc]/90"
                : "border-sky-400/20 bg-sky-400/[0.06] text-sky-100/90"
            }`}
          >
            <span className={`mb-1 inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.18em] uppercase ${accentText}`}>
              <Sparkles className="h-3 w-3" />
              Astrophysics Note
            </span>
            <p>{funFact}</p>
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div
        className={`flex shrink-0 items-center gap-2 border-t border-white/[0.08] bg-white/[0.02] ${
          prestigeMobile ? "px-4 py-2.5" : "px-4 py-3"
        }`}
      >
        <button
          type="button"
          onClick={() => onCenterCamera(target.azimuthDeg, target.altitudeDeg)}
          className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 border border-white/[0.13] bg-white/[0.06] py-2 text-[11px] font-medium text-white transition-colors hover:bg-white/[0.12] active:scale-95 ${
            prestigeMobile ? "rounded-full" : "rounded-xl"
          }`}
        >
          <Crosshair className={`h-3.5 w-3.5 ${accentText}`} />
          <span>Center</span>
        </button>

        {target.type === "meteor" && target.meteorInfo && onJumpToDate && (
          <button
            type="button"
            onClick={() => onJumpToDate(new Date(target.meteorInfo!.peakDateIso))}
            className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 py-2 text-[11px] font-semibold text-[#050811] transition-colors active:scale-95 ${
              prestigeMobile
                ? "rounded-full bg-[#e8c682] hover:bg-[#f3d99e]"
                : "rounded-xl bg-sky-400 text-slate-950 hover:bg-sky-300"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Jump to Peak</span>
          </button>
        )}

        {target.type === "fireball" && target.fireballInfo && onJumpToDate && (
          <button
            type="button"
            onClick={() => onJumpToDate(new Date(target.fireballInfo!.dateUtcIso))}
            className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 py-2 text-[11px] font-semibold text-[#050811] transition-colors active:scale-95 ${
              prestigeMobile
                ? "rounded-full bg-[#e8c682] hover:bg-[#f3d99e]"
                : "rounded-xl bg-amber-300 text-slate-950 hover:bg-amber-200"
            }`}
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
            className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 py-2 text-[11px] font-semibold text-[#050811] transition-colors active:scale-95 ${
              prestigeMobile
                ? "rounded-full bg-[#e8c682] hover:bg-[#f3d99e]"
                : "rounded-xl bg-sky-400 text-slate-950 hover:bg-sky-300"
            }`}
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
            className={`inline-flex cursor-pointer items-center justify-center gap-1 border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-[11px] text-slate-300 hover:bg-white/[0.12] hover:text-white ${
              prestigeMobile ? "rounded-full" : "rounded-xl"
            }`}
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
