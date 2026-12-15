"use client";

/**
 * SolarChronoAndDistanceModal — Custom 1900–2150 Epoch Time Travel &
 * Real Heliocentric Inter-Body Distance / Radio Light-Time Telemetry Ruler.
 */

import { useMemo, useState } from "react";
import {
  AvionicsSlidersIcon,
  EpochCalendarIcon,
  EpochResetIcon,
  ReticleCloseIcon as X,
} from "@/components/mobile/BumantaraSpaceIcons";
import SkyHudFrame from "@/components/sky/SkyHudFrame";
import { SkyRasterIcon } from "@/components/sky/SkyRasterIcon";
import {
  computeInterBodyDistance,
  formatLightTimeDuration,
} from "@/lib/astronomy/solarSystemPhysics";
import type { CometOrbitalElements } from "@/lib/astronomy/topocentricComets";
import { PLANET_DATA } from "@/lib/astronomy/planetData";
import { useProEntitlement } from "@/components/subscription/ProEntitlementProvider";
import { isDateWithinFreeWindow } from "@/lib/subscription/proEntitlement";

interface Props {
  isOpen: boolean;
  initialTab?: "chrono" | "distance";
  prestigeMobile?: boolean;
  onClose: () => void;
  simDate: Date;
  comets: CometOrbitalElements[];
  onApplyEpoch: (targetDate: Date) => Promise<void> | void;
  onSyncNow: () => void;
}

const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

const MILESTONE_DATES = [
  { label: "1P/Halley 2061", dateIso: "2061-07-28T18:00:00Z" },
  { label: "1P/Halley 1986", dateIso: "1986-02-09T11:00:00Z" },
  { label: "Mars 2035 Oppos.", dateIso: "2035-09-15T18:00:00Z" },
  { label: "Saturn 2025 Edge-On", dateIso: "2025-03-23T16:00:00Z" },
] as const;

export default function SolarChronoAndDistanceModal({
  isOpen,
  initialTab = "chrono",
  prestigeMobile = false,
  onClose,
  simDate,
  comets,
  onApplyEpoch,
  onSyncNow,
}: Props) {
  const { isMobileGated, requirePro } = useProEntitlement();
  const [tab, setTab] = useState<"chrono" | "distance">(initialTab);
  const [year, setYear] = useState<number>(() => simDate.getUTCFullYear());
  const [month, setMonth] = useState<number>(() => simDate.getUTCMonth() + 1);
  const [day, setDay] = useState<number>(() => simDate.getUTCDate());
  const [hour, setHour] = useState<number>(() => simDate.getUTCHours());
  const [minute, setMinute] = useState<number>(() => simDate.getUTCMinutes());
  const [applying, setApplying] = useState(false);

  const [bodyA, setBodyA] = useState<string>("earth");
  const [bodyB, setBodyB] = useState<string>("mars");

  const draftDate = useMemo(() => {
    const safeYear = Math.max(1900, Math.min(2150, year));
    const maxDay = new Date(Date.UTC(safeYear, month, 0)).getUTCDate();
    const safeDay = Math.max(1, Math.min(maxDay, day));
    return new Date(Date.UTC(safeYear, month - 1, safeDay, hour, minute, 0));
  }, [year, month, day, hour, minute]);

  const selectableBodies = useMemo(() => {
    const base = [
      { id: "sun", name: "Sun (Heliocenter)" },
      { id: "moon", name: "Moon (Earth Luna)" },
      ...PLANET_DATA.map((p) => ({ id: p.id, name: p.name })),
    ];
    for (const c of comets.slice(0, 10)) {
      base.push({ id: `comet:${c.id}`, name: `Comet ${c.name}` });
    }
    return base;
  }, [comets]);

  const distanceResult = useMemo(
    () => computeInterBodyDistance(bodyA, bodyB, simDate, comets),
    [bodyA, bodyB, simDate, comets],
  );

  const nudgeDraftDays = (deltaDays: number) => {
    const next = new Date(draftDate.getTime() + deltaDays * 86400_000);
    setYear(Math.max(1900, Math.min(2150, next.getUTCFullYear())));
    setMonth(next.getUTCMonth() + 1);
    setDay(next.getUTCDate());
    setHour(next.getUTCHours());
    setMinute(next.getUTCMinutes());
  };

  const applyTargetDate = async (d: Date) => {
    if (isMobileGated && !isDateWithinFreeWindow(d)) {
      requirePro("time_machine");
      return;
    }
    setApplying(true);
    try {
      await onApplyEpoch(d);
      onClose();
    } finally {
      setApplying(false);
    }
  };

  if (!isOpen) return null;

  const activeTabBtn = prestigeMobile
    ? "rounded-xl border-[#e8c682]/55 bg-[#e8c682]/18 text-[#f6e4bc]"
    : "border-sky-300/60 bg-sky-400/20 text-white";
  const idleTabBtn = prestigeMobile
    ? "rounded-xl border-white/10 bg-white/[0.03] text-slate-300"
    : "border-white/10 bg-white/[0.03] text-slate-300";
  const headingAccent = prestigeMobile ? "text-[#e8c682]" : "text-sky-200";
  const cardRadius = prestigeMobile ? "rounded-2xl" : "";
  const fieldClass = prestigeMobile
    ? "h-9 w-full rounded-xl border border-white/14 bg-black/40 px-2 text-center text-white outline-none focus:border-[#e8c682]/65"
    : "h-9 w-full border border-white/15 bg-black/40 px-2 text-center text-white outline-none focus:border-sky-400";
  const selectClass = prestigeMobile
    ? "h-9 w-full rounded-xl border border-white/14 bg-[#050b18] px-2 text-white outline-none focus:border-[#e8c682]/65"
    : "h-9 w-full border border-white/15 bg-[#050b18] px-1 text-center text-white outline-none focus:border-sky-400";

  const modalInner = (
    <div className="flex h-full w-full flex-col overflow-hidden text-slate-100">
      {/* Header + Tabs */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] px-4">
        <div className="flex min-w-0 items-center gap-2">
          {prestigeMobile ? (
            <span className="text-[#e8c682]">
              <SkyRasterIcon name="calendar" />
            </span>
          ) : (
            <EpochCalendarIcon className="h-4 w-4 text-sky-300" />
          )}
          <span className="truncate font-[family-name:var(--font-orbitron)] text-[11px] font-medium tracking-[0.14em] text-white uppercase">
            Solar Ephemeris &amp; Range
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab("chrono")}
            className={`cursor-pointer border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase ${
              tab === "chrono" ? activeTabBtn : idleTabBtn
            }`}
          >
            Epoch Time
          </button>
          <button
            type="button"
            onClick={() => setTab("distance")}
            className={`inline-flex cursor-pointer items-center gap-1 border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase ${
              tab === "distance" ? activeTabBtn : idleTabBtn
            }`}
          >
            <AvionicsSlidersIcon className="h-3 w-3" />
            Distance
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={
              prestigeMobile
                ? "ml-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-white/14 bg-white/[0.05] text-slate-300 hover:border-[#e8c682]/45 hover:text-white active:scale-90"
                : "ml-1 flex h-7 w-7 cursor-pointer items-center justify-center border border-white/12 bg-white/[0.04] text-slate-300 hover:text-white"
            }
          >
            {prestigeMobile ? (
              <SkyRasterIcon name="close" />
            ) : (
              <X className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-4">
        {tab === "chrono" ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.2fr_1fr]">
            <div className={`space-y-2.5 border border-white/10 bg-white/[0.025] p-3 ${cardRadius}`}>
              <span className={`block font-mono text-[10px] font-semibold tracking-wider uppercase ${headingAccent}`}>
                Select UTC Epoch (1900 – 2150)
              </span>

              <div className="grid grid-cols-5 gap-1.5 font-mono text-xs">
                <label className="space-y-1">
                  <span className="block text-[9px] text-slate-400">YEAR</span>
                  <input
                    type="number"
                    min={1900}
                    max={2150}
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value) || 2026)}
                    className={fieldClass}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[9px] text-slate-400">MON</span>
                  <select
                    value={month}
                    onChange={(e) => setMonth(Number(e.target.value))}
                    className={`${selectClass} text-center`}
                  >
                    {MONTHS_SHORT.map((m, i) => (
                      <option key={m} value={i + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block text-[9px] text-slate-400">DAY</span>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={day}
                    onChange={(e) => setDay(Math.max(1, Math.min(31, Number(e.target.value) || 1)))}
                    className={fieldClass}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[9px] text-slate-400">HR</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={hour}
                    onChange={(e) => setHour(Math.max(0, Math.min(23, Number(e.target.value) || 0)))}
                    className={fieldClass}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[9px] text-slate-400">MIN</span>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={minute}
                    onChange={(e) => setMinute(Math.max(0, Math.min(59, Number(e.target.value) || 0)))}
                    className={fieldClass}
                  />
                </label>
              </div>

              <div className="grid grid-cols-6 gap-1 font-mono text-[9.5px]">
                {[
                  { label: "-10Y", d: -3652 },
                  { label: "-1Y", d: -365 },
                  { label: "-30D", d: -30 },
                  { label: "+30D", d: 30 },
                  { label: "+1Y", d: 365 },
                  { label: "+10Y", d: 3652 },
                ].map((n) => (
                  <button
                    key={n.label}
                    type="button"
                    onClick={() => {
                      if (isMobileGated) {
                        requirePro("time_machine");
                        return;
                      }
                      nudgeDraftDays(n.d);
                    }}
                    className={`h-8 cursor-pointer border border-white/12 bg-white/[0.04] text-slate-200 active:scale-95 ${
                      prestigeMobile
                        ? "rounded-lg hover:border-[#e8c682]/40 hover:bg-[#e8c682]/14"
                        : "hover:bg-sky-400/18"
                    }`}
                  >
                    {n.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => void applyTargetDate(draftDate)}
                  className={`h-9 flex-1 cursor-pointer border font-mono text-xs font-semibold active:scale-95 disabled:opacity-60 ${
                    prestigeMobile
                      ? "rounded-xl border-[#e8c682]/55 bg-[#e8c682]/20 text-[#f6e4bc] hover:bg-[#e8c682]/30"
                      : "border-emerald-400/55 bg-emerald-400/20 text-emerald-100 hover:bg-emerald-400/30"
                  }`}
                >
                  {applying ? "Syncing Planets & JPL Comets…" : "Apply Epoch"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSyncNow();
                    onClose();
                  }}
                  className={`inline-flex h-9 cursor-pointer items-center gap-1 border px-3 font-mono text-[10.5px] font-semibold active:scale-95 ${
                    prestigeMobile
                      ? "rounded-xl border-emerald-400/40 bg-emerald-400/14 text-emerald-200 hover:bg-emerald-400/22"
                      : "border-sky-300/35 bg-sky-400/14 text-sky-100 hover:bg-sky-400/24"
                  }`}
                >
                  <EpochResetIcon className="h-3.5 w-3.5" />
                  Live Now
                </button>
              </div>
            </div>

            {/* Astronomical Epoch Shortcuts */}
            <div className={`space-y-2 border border-white/10 bg-white/[0.025] p-3 ${cardRadius}`}>
              <span className={`block font-mono text-[10px] font-semibold tracking-wider uppercase ${headingAccent}`}>
                Notable Ephemeris Jumps
              </span>
              <div className="space-y-1.5 font-mono">
                {MILESTONE_DATES.map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    disabled={applying}
                    onClick={() => void applyTargetDate(new Date(m.dateIso))}
                    className={`flex w-full cursor-pointer items-center justify-between border border-white/10 bg-white/[0.03] px-2.5 py-2 text-left text-[10.5px] text-slate-200 active:scale-95 ${
                      prestigeMobile
                        ? "rounded-xl hover:border-[#e8c682]/45 hover:bg-[#e8c682]/14"
                        : "hover:border-sky-300/45 hover:bg-sky-400/14"
                    }`}
                  >
                    <span className="font-semibold text-white">{m.label}</span>
                    <span className={prestigeMobile ? "text-[#e8c682]" : "text-sky-300"}>
                      {m.dateIso.slice(0, 10)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className={`space-y-3 border border-white/10 bg-white/[0.025] p-3.5 ${cardRadius}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`font-mono text-[10px] font-semibold tracking-wider uppercase ${headingAccent}`}>
                True J2000 Heliocentric Distance &amp; Radio Light Time
              </span>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                Epoch: {simDate.toISOString().replace("T", " ").slice(0, 16)} UTC
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="space-y-1 font-mono text-[10px]">
                <span className="block text-slate-400 uppercase">Origin Body</span>
                <select
                  value={bodyA}
                  onChange={(e) => setBodyA(e.target.value)}
                  className={`${selectClass} px-2.5 text-xs`}
                >
                  {selectableBodies.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 font-mono text-[10px]">
                <span className="block text-slate-400 uppercase">Target Body</span>
                <select
                  value={bodyB}
                  onChange={(e) => setBodyB(e.target.value)}
                  className={`${selectClass} px-2.5 text-xs`}
                >
                  {selectableBodies.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {distanceResult && (
              <div className="grid grid-cols-1 gap-2 font-mono sm:grid-cols-3">
                <div
                  className={`border px-3 py-2.5 ${
                    prestigeMobile
                      ? "rounded-xl border-[#e8c682]/26 bg-[#e8c682]/[0.07]"
                      : "border-sky-300/25 bg-sky-400/[0.08]"
                  }`}
                >
                  <span
                    className={`block text-[9px] uppercase ${
                      prestigeMobile ? "text-[#e8c682]/85" : "text-sky-200/80"
                    }`}
                  >
                    Separation (AU)
                  </span>
                  <strong className="mt-1 block text-base text-white tabular-nums">
                    {distanceResult.distanceAu.toFixed(4)} AU
                  </strong>
                </div>
                <div
                  className={`border border-white/10 bg-black/35 px-3 py-2.5 ${
                    prestigeMobile ? "rounded-xl" : ""
                  }`}
                >
                  <span className="block text-[9px] text-slate-400 uppercase">Physical Range</span>
                  <strong className="mt-1 block text-sm text-white tabular-nums">
                    {Math.round(distanceResult.distanceKm).toLocaleString()} km
                  </strong>
                </div>
                <div
                  className={`border border-[#e8c682]/25 bg-[#e8c682]/[0.06] px-3 py-2.5 ${
                    prestigeMobile ? "rounded-xl" : ""
                  }`}
                >
                  <span className="block text-[9px] text-[#e8c682]/85 uppercase">
                    1-Way / 2-Way Signal
                  </span>
                  <strong className="mt-1 block text-sm text-[#f6e4bc] tabular-nums">
                    {distanceResult.lightTimeFormatted}
                  </strong>
                  <span className="block text-[9.5px] text-slate-400 tabular-nums">
                    RTT {formatLightTimeDuration(distanceResult.lightTimeSec * 2)}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      onClick={onClose}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/74 p-2.5 backdrop-blur-md px-safe pt-safe pb-safe sm:p-4"
    >
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[740px]">
        {prestigeMobile ? (
          <div className="relative h-[min(86dvh,560px)] w-full overflow-hidden rounded-[22px] border border-white/[0.14] bg-[#030710]/92 shadow-[0_24px_60px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-2xl sm:h-[min(90dvh,400px)]">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-6 h-[1.5px] w-16 bg-gradient-to-r from-[#e8c682] to-transparent opacity-90"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-6 bottom-0 h-[1.5px] w-16 bg-gradient-to-l from-[#e8c682]/75 to-transparent opacity-90"
            />
            {modalInner}
          </div>
        ) : (
          <SkyHudFrame
            chamferPx={14}
            tone="cyan"
            density="frosted"
            accentNotches
            className="h-[min(86dvh,560px)] w-full sm:h-[min(90dvh,400px)]"
          >
            {modalInner}
          </SkyHudFrame>
        )}
      </div>
    </div>
  );
}
