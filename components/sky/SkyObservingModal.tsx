"use client";

/**
 * SkyObservingModal — Compact Luxury Landscape Lunar Phase & Sky Brief.
 *
 * Features:
 *  - Photorealistic 3D-lit Moon rendered directly on Canvas from NASA's lunar texture
 *    (`/textures/planets/hd/moon.webp`) with exact astronomical phase terminator,
 *    Lambertian limb darkening, subtle Earthshine on the unlit hemisphere, and soft lunar halo.
 *  - Compact 2-column landscape layout designed to fit cleanly in one viewport on phones
 *    with zero visual clutter or confusing nested scrolls.
 */

import { useMemo } from "react";
import {
  ReticleCloseIcon as X,
  HorizonRiseIcon as Sunrise,
  HorizonSetIcon as Sunset,
  MeridianTransitIcon as ArrowUp,
  AvionicsSlidersIcon as SlidersHorizontal,
} from "@/components/mobile/BumantaraSpaceIcons";
import { CelestialChronoIcon as Clock } from "./SkyPremiumIcons";
import {
  formatObserverClock,
  type ObserverLocation,
} from "@/lib/astronomy/topocentricSky";
import {
  computeMoonObservingReport,
  type MoonObservingReport,
} from "@/lib/astronomy/moonObserving";
import {
  computeElevationTelemetry,
} from "@/lib/astronomy/observerElevation";
import {
  GyroAstrolabeIcon,
  LiveMoonPhaseIcon,
  MeteorShowerIcon,
  MilkyWayGalaxyIcon,
  HorizonLandscapeIcon,
} from "./SkyPremiumIcons";
import RealisticMoonCanvas from "./RealisticMoonCanvas";
import type { TopocentricMeteorShower } from "@/lib/astronomy/topocentricMeteors";
import type { TopocentricCneosFireball } from "@/lib/astronomy/cneosFireballs";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  location: ObserverLocation;
  observationDate: Date;
  onJumpToDate: (targetDate: Date) => void;
  onOpenLocationModal: () => void;
  onCenterMoon: (azDeg: number, altDeg: number) => void;
  activeMeteors?: TopocentricMeteorShower[];
  recentFireballs?: TopocentricCneosFireball[];
  onSelectMeteor?: (shower: TopocentricMeteorShower) => void;
  onSelectFireball?: (fireball: TopocentricCneosFireball) => void;
}

function formatDuration(hours: number): string {
  const totalMin = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function ratingTone(rating: MoonObservingReport["darknessRating"]): string {
  switch (rating) {
    case "Optimal Dark":
      return "border-emerald-400/35 bg-emerald-400/15 text-emerald-200";
    case "Partial Dark Window":
      return "border-sky-400/35 bg-sky-400/15 text-sky-200";
    case "Moonlit Night":
      return "border-amber-400/35 bg-amber-400/15 text-amber-200";
    default:
      return "border-slate-500/35 bg-slate-500/15 text-slate-300";
  }
}

export default function SkyObservingModal({
  isOpen,
  onClose,
  location,
  observationDate,
  onJumpToDate,
  onOpenLocationModal,
  onCenterMoon,
  activeMeteors = [],
  recentFireballs = [],
  onSelectMeteor,
  onSelectFireball,
}: Props) {
  const snappedEpochMs = Math.floor(observationDate.getTime() / 60_000) * 60_000;

  const report = useMemo(() => {
    if (!isOpen) return null;
    return computeMoonObservingReport(new Date(snappedEpochMs), location);
  }, [isOpen, snappedEpochMs, location]);

  const elevTelemetry = useMemo(
    () => computeElevationTelemetry(location.elevationMeters ?? 0),
    [location.elevationMeters],
  );

  const tzLabel = useMemo(
    () => formatObserverClock(observationDate, location, false).tzLabel,
    [observationDate, location],
  );

  if (!isOpen || !report) return null;

  const fmtTime = (d: Date | null) =>
    d ? formatObserverClock(d, location, false).time : "--:--";
  const fmtDate = (d: Date | null) =>
    d ? formatObserverClock(d, location, false).dateStr : "—";

  const firstDarkWindow = report.moonlessWindows[0] ?? null;

  return (
    <div
      onClick={onClose}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-3 backdrop-blur-md px-safe pt-safe pb-safe"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#e8c682]/22 bg-[#040916]/95 shadow-[0_32px_90px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-2xl"
      >
        {/* Compact Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#e8c682]/30 bg-[#e8c682]/10 text-[#e8c682]">
              <LiveMoonPhaseIcon phaseDeg={report.phaseDeg} className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-xs font-semibold tracking-wide text-white sm:text-sm">
                Lunar &amp; Dark Sky Brief
              </h2>
              <p className="font-mono text-[10px] text-slate-400">
                {location.name} · {elevTelemetry.elevationMeters} m ASL · {tzLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close observing brief"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-slate-200 transition-colors hover:bg-white/12 hover:text-white active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Compact 2-Column Landscape Dashboard (fits cleanly in 1 screen on phones!) */}
        <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto p-3.5 md:grid-cols-12 sm:p-4">
          {/* LEFT (5 cols): Photorealistic Moon + Rise/Transit/Set */}
          <section className="flex flex-col justify-between gap-3 rounded-2xl border border-white/[0.09] bg-white/[0.025] p-3.5 md:col-span-5">
            <div className="flex items-center gap-3.5">
              <RealisticMoonCanvas phaseDeg={report.phaseDeg} />
              <div className="min-w-0 space-y-1">
                <span
                  className={`inline-block rounded-full px-2 py-0.5 font-mono text-[9px] font-medium ${
                    report.isAboveHorizon
                      ? "bg-emerald-400/18 text-emerald-300"
                      : "bg-slate-700/60 text-slate-300"
                  }`}
                >
                  {report.isAboveHorizon ? "Above Horizon" : "Below Horizon"}
                </span>
                <div className="truncate text-sm font-semibold text-white">
                  {report.phaseName}
                </div>
                <div className="font-mono text-xs font-semibold text-[#f3dfb8] tabular-nums">
                  {report.illuminationPct.toFixed(1)}% · Age {report.lunarAgeDays.toFixed(1)}d
                </div>
                <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                  {Math.round(report.distanceKm).toLocaleString()} km · Mag {report.magnitude.toFixed(1)}
                </div>
              </div>
            </div>

            {/* Compact 3-cell Rise / Transit / Set */}
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-xl bg-white/[0.035] py-2">
                <Sunrise className="mx-auto h-3.5 w-3.5 text-amber-300" />
                <span className="mt-0.5 block font-mono text-[8.5px] text-slate-400">RISE</span>
                <span className="block font-mono text-[11px] font-semibold text-white tabular-nums">
                  {fmtTime(report.moonrise)}
                </span>
              </div>
              <div className="rounded-xl bg-white/[0.035] py-2">
                <ArrowUp className="mx-auto h-3.5 w-3.5 text-sky-300" />
                <span className="mt-0.5 block font-mono text-[8.5px] text-slate-400">PEAK</span>
                <span className="block font-mono text-[11px] font-semibold text-white tabular-nums">
                  {fmtTime(report.moonTransit)}
                </span>
              </div>
              <div className="rounded-xl bg-white/[0.035] py-2">
                <Sunset className="mx-auto h-3.5 w-3.5 text-rose-300" />
                <span className="mt-0.5 block font-mono text-[8.5px] text-slate-400">SET</span>
                <span className="block font-mono text-[11px] font-semibold text-white tabular-nums">
                  {fmtTime(report.moonset)}
                </span>
              </div>
            </div>

            {/* Locate Moon CTA */}
            <button
              type="button"
              onClick={() => {
                onCenterMoon(report.azimuthDeg, report.altitudeDeg);
                onClose();
              }}
              className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#e8c682]/35 bg-[#e8c682]/14 font-mono text-[11px] font-semibold text-[#fdf6e7] transition-colors hover:bg-[#e8c682]/24 active:scale-[0.98]"
            >
              <GyroAstrolabeIcon className="h-4 w-4 text-[#e8c682]" />
              <span>Locate Moon in Sky</span>
            </button>
          </section>

          {/* RIGHT (7 cols): Dark Window + Observer Altitude + Next Phases */}
          <div className="flex flex-col justify-between gap-2.5 md:col-span-7">
            {/* 1. Tonight's Dark Sky Window */}
            <section className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.16em] text-slate-200 uppercase">
                  <MilkyWayGalaxyIcon className="h-4 w-4 text-[#e8c682]" />
                  <span>Dark Sky Window</span>
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-medium ${ratingTone(
                    report.darknessRating,
                  )}`}
                >
                  {report.darknessRating}
                </span>
              </div>

              {report.nightStatus === "no_astronomical_night" || !report.astronomicalNight ? (
                <p className="mt-2 text-[11px] text-slate-400">
                  Continuous twilight at this latitude (Sun stays above −18°).
                </p>
              ) : (
                <div className="mt-2 space-y-1.5 font-mono text-[10.5px]">
                  <div className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-1.5">
                    <span className="text-slate-400">Astro Night</span>
                    <span className="font-semibold text-white tabular-nums">
                      {fmtTime(report.astronomicalNight.start)} – {fmtTime(report.astronomicalNight.end)}{" "}
                      <span className="text-slate-400">({formatDuration(report.astronomicalNight.durationHours)})</span>
                    </span>
                  </div>

                  {firstDarkWindow ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.08] px-3 py-1.5">
                      <div>
                        <span className="block text-[9px] text-emerald-300/90 uppercase">Best Moonless Window</span>
                        <span className="font-semibold text-white tabular-nums">
                          {fmtTime(firstDarkWindow.start)} – {fmtTime(firstDarkWindow.end)} ({formatDuration(firstDarkWindow.durationHours)})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const target = new Date(
                            firstDarkWindow.start.getTime() +
                              Math.min(30 * 60_000, (firstDarkWindow.end.getTime() - firstDarkWindow.start.getTime()) * 0.25),
                          );
                          onJumpToDate(target);
                          onClose();
                        }}
                        className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-emerald-400/20 px-2.5 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-400/30 active:scale-95"
                      >
                        <Clock className="h-3 w-3" />
                        <span>Jump</span>
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-3 py-1.5 text-[10.5px] text-amber-200">
                      Moon stays above horizon all night ({report.illuminationPct.toFixed(0)}% lit).
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* 2. Observer Altitude & Horizon Dip */}
            <section className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.16em] text-slate-200 uppercase">
                  <HorizonLandscapeIcon className="h-4 w-4 text-sky-300" />
                  <span>Altitude &amp; Horizon</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLocationModal();
                  }}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-white/12 bg-white/[0.05] px-2.5 font-mono text-[9.5px] text-slate-200 hover:bg-white/12 active:scale-95"
                >
                  <SlidersHorizontal className="h-3 w-3 text-[#e8c682]" />
                  <span>Edit ASL</span>
                </button>
              </div>

              <div className="mt-2 grid grid-cols-4 gap-1.5 font-mono text-center">
                <div className="rounded-xl bg-white/[0.03] px-1.5 py-1.5">
                  <span className="block text-[8px] text-slate-400">ELEV</span>
                  <span className="text-[11px] font-semibold text-white tabular-nums">
                    {elevTelemetry.elevationMeters}m
                  </span>
                </div>
                <div className="rounded-xl bg-white/[0.03] px-1.5 py-1.5">
                  <span className="block text-[8px] text-slate-400">DIP</span>
                  <span className="text-[11px] font-semibold text-[#f3dfb8] tabular-nums">
                    −{elevTelemetry.apparentHorizonDipDeg.toFixed(2)}°
                  </span>
                </div>
                <div className="rounded-xl bg-white/[0.03] px-1.5 py-1.5">
                  <span className="block text-[8px] text-slate-400">HORIZON</span>
                  <span className="text-[11px] font-semibold text-white tabular-nums">
                    {elevTelemetry.opticalHorizonDistanceKm.toFixed(1)}km
                  </span>
                </div>
                <div className="rounded-xl bg-white/[0.03] px-1.5 py-1.5">
                  <span className="block text-[8px] text-slate-400">PRESS</span>
                  <span className="text-[11px] font-semibold text-white tabular-nums">
                    {Math.round(elevTelemetry.pressureHpa)}hPa
                  </span>
                </div>
              </div>
            </section>

            {/* 3. Next 4 Lunar Phases (1-tap Time Jump) */}
            <div className="grid grid-cols-4 gap-1.5 font-mono">
              {[
                { label: "New Moon", date: report.nextNewMoon },
                { label: "1st Qtr", date: report.nextFirstQuarter },
                { label: "Full Moon", date: report.nextFullMoon },
                { label: "Last Qtr", date: report.nextLastQuarter },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  disabled={!p.date}
                  onClick={() => {
                    if (!p.date) return;
                    onJumpToDate(p.date);
                    onClose();
                  }}
                  className="cursor-pointer rounded-xl border border-white/[0.07] bg-white/[0.025] px-2 py-1.5 text-left transition-colors hover:border-[#e8c682]/35 hover:bg-white/[0.06] active:scale-95 disabled:opacity-40"
                >
                  <span className="block truncate text-[8.5px] text-slate-400 uppercase">{p.label}</span>
                  <span className="mt-0.5 block truncate text-[10px] font-semibold text-white tabular-nums">
                    {fmtDate(p.date)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* FULL-WIDTH BOTTOM STRIP: Active Meteor Predictions (IMO/IAU) + NASA CNEOS Fireballs */}
          <section className="grid grid-cols-1 gap-2.5 md:col-span-12 md:grid-cols-2">
            {/* Active Meteor Showers on Selected Date */}
            <div className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.14em] text-sky-200 uppercase">
                  <MeteorShowerIcon className="h-4 w-4" />
                  <span>Meteor Predictions ({activeMeteors.length})</span>
                </div>
                <span className="font-mono text-[8.5px] text-slate-400">IAU MDC · IMO</span>
              </div>

              {activeMeteors.length === 0 ? (
                <p className="py-2 font-mono text-[10px] text-slate-400">
                  No major visual shower active on this date. Use Search → Meteors to jump to any annual peak.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {activeMeteors.slice(0, 3).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onSelectMeteor?.(m);
                        onClose();
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-2.5 py-1.5 text-left transition-colors hover:border-sky-400/35 hover:bg-sky-400/10"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[11px] font-semibold text-white">
                            {m.name}
                          </span>
                          <span
                            className={`rounded px-1 py-0.5 font-mono text-[8px] font-semibold uppercase ${
                              m.status === "peak"
                                ? "bg-amber-400/20 text-amber-200"
                                : "bg-sky-400/15 text-sky-200"
                            }`}
                          >
                            {m.status}
                          </span>
                        </div>
                        <span className="block truncate font-mono text-[9.5px] text-slate-400">
                          {m.visibilityLabel} · ZHR {Math.round(m.predictedZhrNow)}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[10.5px] font-semibold text-sky-200 tabular-nums">
                        {m.predictedHourlyRate >= 1
                          ? `~${Math.round(m.predictedHourlyRate)}/hr`
                          : m.predictedHourlyRate > 0
                            ? "<1/hr"
                            : "0/hr"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Observed NASA JPL CNEOS Fireballs */}
            <div className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.14em] text-amber-200 uppercase">
                  <MeteorShowerIcon className="h-4 w-4" />
                  <span>NASA CNEOS Fireballs</span>
                </div>
                <span className="font-mono text-[8.5px] text-slate-400">Observed Bolides</span>
              </div>

              {recentFireballs.length === 0 ? (
                <p className="py-2 font-mono text-[10px] text-slate-400">
                  Syncing official NASA/JPL CNEOS atmospheric bolide telemetry…
                </p>
              ) : (
                <div className="space-y-1.5">
                  {recentFireballs.slice(0, 3).map((fb) => (
                    <button
                      key={fb.id}
                      type="button"
                      onClick={() => {
                        onSelectFireball?.(fb);
                        onClose();
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-2.5 py-1.5 text-left transition-colors hover:border-amber-400/35 hover:bg-amber-400/10"
                    >
                      <div className="min-w-0">
                        <span className="block truncate font-mono text-[10.5px] font-semibold text-white tabular-nums">
                          {fb.dateLabel.slice(0, 16)} UTC
                        </span>
                        <span className="block truncate font-mono text-[9.5px] text-slate-400">
                          {Math.abs(fb.latitude).toFixed(1)}°{fb.latitude >= 0 ? "N" : "S"},{" "}
                          {Math.abs(fb.longitude).toFixed(1)}°{fb.longitude >= 0 ? "E" : "W"}
                          {fb.altitudeKm !== null ? ` · Alt ${fb.altitudeKm.toFixed(0)}km` : ""}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[10.5px] font-semibold text-amber-200 tabular-nums">
                        {fb.impactEnergyKt.toFixed(2)} kt
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
