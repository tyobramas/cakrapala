"use client";

/**
 * SkyTimeModal — Zero-Lag Scroll-Wheel + Tap-to-Type Observation Chrono Console.
 *
 * Mobile-first UX redesign:
 *  - Pure local draft state: scrolling/editing Year, Month, Day, Hour, Minute NEVER triggers
 *    heavy 3D SkyDome re-renders until the user explicitly taps "Apply".
 *  - 5 smooth touch-scrollable wheel drums (YEAR 1900–2150, MON, DAY, HR, MIN) PLUS direct
 *    tap-to-type numeric entry so jumping to 2061 or 2100 takes 1 second instead of 70 clicks.
 *  - Explicit "Apply" button shows a clean syncing spinner while re-computing the sky and
 *    fetching live epoch-accurate NASA/JPL SBDB + Horizons comet data (including 1P/Halley!).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SkyHudFrame from "./SkyHudFrame";
import {
  EpochCalendarIcon,
  EpochResetIcon,
  OrbitalSpinnerIcon,
  ReticleCloseIcon,
  VerifiedTickIcon,
} from "@/components/mobile/BumantaraSpaceIcons";
import {
  formatObserverClock,
  parseObserverLocalInput,
  type ObserverLocation,
} from "@/lib/astronomy/topocentricSky";
import type { ComputedEclipseEvent } from "@/lib/astronomy/skyEvents";
import type { AstronomicalSkyEvent } from "@/lib/astronomy/upcomingEvents";
import { SkyTimeUpcomingEventsPane } from "./SkyTimeUpcomingEventsPane";
import { triggerLightHaptic } from "@/lib/mobile/nativeBridge";
import { useProEntitlement } from "@/components/subscription/ProEntitlementProvider";
import { isDateWithinFreeWindow } from "@/lib/subscription/proEntitlement";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  observationDate: Date;
  location: ObserverLocation;
  isLive: boolean;
  onSyncLive: () => Promise<void> | void;
  onApplyDate: (targetDate: Date) => Promise<void> | void;
  onJumpToEclipse: (event: ComputedEclipseEvent) => Promise<void> | void;
  onJumpToEvent?: (event: AstronomicalSkyEvent) => Promise<void> | void;
}

const MIN_YEAR = 1900;
const MAX_YEAR = 2150;
const WHEEL_ITEM_H = 32;

const YEARS = Array.from({ length: MAX_YEAR - MIN_YEAR + 1 }, (_, i) => MIN_YEAR + i);
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

const MONTH_SHORT = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
] as const;

interface DraftDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseIsoLocalParts(isoLocalInput: string): DraftDateParts {
  const [datePart = "2026-01-01", timePart = "00:00"] = isoLocalInput.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm] = timePart.split(":").map(Number);
  const year = Number.isFinite(y) ? Math.max(MIN_YEAR, Math.min(MAX_YEAR, y)) : 2026;
  const month = Number.isFinite(m) ? Math.max(1, Math.min(12, m)) : 1;
  const maxD = daysInMonth(year, month);
  const day = Number.isFinite(d) ? Math.max(1, Math.min(maxD, d)) : 1;
  return {
    year,
    month,
    day,
    hour: Number.isFinite(hh) ? Math.max(0, Math.min(23, hh)) : 0,
    minute: Number.isFinite(mm) ? Math.max(0, Math.min(59, mm)) : 0,
  };
}

// ── Smooth Touch-Scrollable + Tap-to-Type Wheel Drum ─────────────────────────
function ScrollWheelDrum({
  label,
  values,
  selectedValue,
  formatItem,
  minNumeric,
  maxNumeric,
  onChange,
}: {
  label: string;
  values: number[];
  selectedValue: number;
  formatItem: (v: number) => string;
  minNumeric: number;
  maxNumeric: number;
  onChange: (next: number) => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const isProgrammaticScrollRef = useRef(false);
  const [isEditing, setIsEditing] = useState(false);
  const [textDraft, setTextDraft] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Keep scroll position synced when selectedValue changes programmatically (e.g. +10Y or typed input)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || isEditing) return;
    const idx = values.indexOf(selectedValue);
    if (idx < 0) return;
    const targetTop = idx * WHEEL_ITEM_H;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      isProgrammaticScrollRef.current = true;
      el.scrollTo({ top: targetTop, behavior: "auto" });
      window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 60);
    }
  }, [selectedValue, values, isEditing]);

  useEffect(() => {
    if (isEditing) {
      const t = window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 25);
      return () => window.clearTimeout(t);
    }
  }, [isEditing]);

  const handleScroll = () => {
    if (isProgrammaticScrollRef.current) return;
    const el = scrollRef.current;
    if (!el) return;
    if (scrollTimerRef.current !== null) {
      window.clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = window.setTimeout(() => {
      const idx = Math.max(
        0,
        Math.min(values.length - 1, Math.round(el.scrollTop / WHEEL_ITEM_H)),
      );
      const nextVal = values[idx];
      if (nextVal !== selectedValue) {
        onChange(nextVal);
      }
    }, 55);
  };

  const commitTyped = () => {
    const parsed = Number(textDraft.trim());
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(minNumeric, Math.min(maxNumeric, Math.round(parsed)));
      onChange(clamped);
    }
    setIsEditing(false);
  };

  return (
    <div className="flex flex-col items-center border border-white/[0.09] bg-white/[0.025]">
      {/* Column Label Header (Also tap-to-type hint) */}
      <button
        type="button"
        onClick={() => {
          setTextDraft(String(selectedValue));
          setIsEditing(true);
        }}
        title={`Tap to type ${label}`}
        className="w-full cursor-pointer border-b border-white/[0.07] py-1 text-center font-mono text-[8px] font-semibold tracking-[0.16em] text-sky-300/85 uppercase transition-colors hover:bg-sky-400/12 hover:text-white"
      >
        {label}
      </button>

      {isEditing ? (
        <div className="flex h-[96px] w-full flex-col items-center justify-center gap-1.5 px-1">
          <input
            ref={inputRef}
            type="number"
            inputMode="numeric"
            min={minNumeric}
            max={maxNumeric}
            value={textDraft}
            onChange={(e) => setTextDraft(e.target.value)}
            onBlur={commitTyped}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitTyped();
              if (e.key === "Escape") setIsEditing(false);
            }}
            aria-label={`Enter ${label}`}
            className="w-full border border-sky-400/70 bg-black/55 py-1.5 text-center font-mono text-sm font-semibold text-white outline-none"
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={commitTyped}
            className="w-full cursor-pointer border border-sky-400/45 bg-sky-400/22 py-0.5 font-mono text-[8.5px] font-semibold text-sky-100 uppercase"
          >
            OK
          </button>
        </div>
      ) : (
        <div className="relative h-[96px] w-full overflow-hidden">
          {/* Center Selection Reticle Highlight Band */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-[32px] h-[32px] border-y border-sky-300/40 bg-sky-400/12"
          />
          {/* Top & Bottom Depth Fade Masks */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-6 bg-gradient-to-b from-[#040a18]/90 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-6 bg-gradient-to-t from-[#040a18]/90 to-transparent"
          />

          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="no-scrollbar h-full w-full snap-y snap-mandatory overflow-y-auto overscroll-contain"
            style={{
              paddingTop: `${WHEEL_ITEM_H}px`,
              paddingBottom: `${WHEEL_ITEM_H}px`,
            }}
          >
            {values.map((val) => {
              const isSel = val === selectedValue;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    if (isSel) {
                      // Tap active centered value to type directly (e.g. jump straight to 2061!)
                      setTextDraft(String(val));
                      setIsEditing(true);
                    } else {
                      void triggerLightHaptic();
                      onChange(val);
                    }
                  }}
                  style={{ height: `${WHEEL_ITEM_H}px` }}
                  className={`flex w-full shrink-0 snap-center cursor-pointer items-center justify-center font-mono tabular-nums transition-colors ${
                    isSel
                      ? "text-[13px] font-semibold text-white"
                      : "text-[11px] text-slate-400/75 hover:text-slate-200"
                  }`}
                >
                  {formatItem(val)}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function SkyTimeModal({
  isOpen,
  onClose,
  observationDate,
  location,
  isLive,
  onSyncLive,
  onApplyDate,
  onJumpToEclipse,
  onJumpToEvent,
}: Props) {
  const { isMobileGated, requirePro } = useProEntitlement();
  const committedClock = useMemo(
    () => formatObserverClock(observationDate, location, true),
    [observationDate, location],
  );

  // Pure local draft state: 0 live 3D re-renders while user scrolls or edits date!
  const [draft, setDraft] = useState<DraftDateParts>(() =>
    parseIsoLocalParts(committedClock.isoLocalInput),
  );
  const [isApplying, setIsApplying] = useState(false);

  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      setDraft(parseIsoLocalParts(committedClock.isoLocalInput));
      setIsApplying(false);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, committedClock.isoLocalInput]);

  const maxDayForDraft = daysInMonth(draft.year, draft.month);
  const daysArray = useMemo(
    () => Array.from({ length: maxDayForDraft }, (_, i) => i + 1),
    [maxDayForDraft],
  );

  const updateDraft = useCallback((patch: Partial<DraftDateParts>) => {
    setDraft((prev) => {
      const nextYear = Math.max(
        MIN_YEAR,
        Math.min(MAX_YEAR, patch.year ?? prev.year),
      );
      const nextMonth = Math.max(1, Math.min(12, patch.month ?? prev.month));
      const maxD = daysInMonth(nextYear, nextMonth);
      const nextDay = Math.max(1, Math.min(maxD, patch.day ?? prev.day));
      const nextHour = Math.max(0, Math.min(23, patch.hour ?? prev.hour));
      const nextMinute = Math.max(0, Math.min(59, patch.minute ?? prev.minute));
      return {
        year: nextYear,
        month: nextMonth,
        day: nextDay,
        hour: nextHour,
        minute: nextMinute,
      };
    });
  }, []);

  const nudgeDraft = useCallback((unit: "year" | "day", delta: number) => {
    void triggerLightHaptic();
    setDraft((prev) => {
      const dt = new Date(
        Date.UTC(
          prev.year + (unit === "year" ? delta : 0),
          prev.month - 1,
          prev.day + (unit === "day" ? delta : 0),
          prev.hour,
          prev.minute,
        ),
      );
      const y = Math.max(MIN_YEAR, Math.min(MAX_YEAR, dt.getUTCFullYear()));
      const m = dt.getUTCMonth() + 1;
      const d = Math.min(daysInMonth(y, m), dt.getUTCDate());
      return {
        year: y,
        month: m,
        day: d,
        hour: dt.getUTCHours(),
        minute: dt.getUTCMinutes(),
      };
    });
  }, []);

  const draftDayKey = `${draft.year}-${pad2(draft.month)}-${pad2(draft.day)}`;
  const draftIsoLocal = `${draftDayKey}T${pad2(draft.hour)}:${pad2(draft.minute)}`;
  const draftDateForEvents = useMemo(
    () => parseObserverLocalInput(`${draftDayKey}T00:00`, location) ?? observationDate,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draftDayKey, location.latitude, location.longitude],
  );
  const draftDisplayDate = `${pad2(draft.day)} ${MONTH_SHORT[draft.month - 1]} ${draft.year}`;

  const loadDateIntoDraft = useCallback(
    (targetDate: Date) => {
      void triggerLightHaptic();
      const clock = formatObserverClock(targetDate, location, true);
      setDraft(parseIsoLocalParts(clock.isoLocalInput));
    },
    [location],
  );

  if (!isOpen) return null;

  const draftDisplayStr = `${pad2(draft.day)} ${MONTH_SHORT[draft.month - 1]} ${draft.year} · ${pad2(draft.hour)}:${pad2(draft.minute)}`;

  const handleApply = async () => {
    const parsed = parseObserverLocalInput(draftIsoLocal, location);
    if (!parsed || isApplying) return;
    if (isMobileGated && !isDateWithinFreeWindow(parsed)) {
      requirePro("time_machine");
      return;
    }
    void triggerLightHaptic();
    setIsApplying(true);
    try {
      await onApplyDate(parsed);
      onClose();
    } finally {
      setIsApplying(false);
    }
  };

  const handleQuickSyncLive = async () => {
    if (isApplying) return;
    void triggerLightHaptic();
    setIsApplying(true);
    try {
      await onSyncLive();
      onClose();
    } finally {
      setIsApplying(false);
    }
  };

  const handleQuickEclipse = async (ev: ComputedEclipseEvent) => {
    if (isApplying) return;
    void triggerLightHaptic();
    setIsApplying(true);
    try {
      await onJumpToEclipse(ev);
      onClose();
    } finally {
      setIsApplying(false);
    }
  };

  const handleQuickEvent = async (ev: AstronomicalSkyEvent) => {
    if (isApplying) return;
    void triggerLightHaptic();
    setIsApplying(true);
    try {
      if (onJumpToEvent) {
        await onJumpToEvent(ev);
      } else {
        await onApplyDate(ev.peakDate);
      }
      onClose();
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div
      onClick={() => {
        if (!isApplying) onClose();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/74 p-2.5 backdrop-blur-md px-safe pt-safe pb-safe sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[820px]"
      >
        <SkyHudFrame
          chamferPx={14}
          tone="cyan"
          density="frosted"
          accentNotches
          className="h-[min(88dvh,660px)] w-full sm:h-[min(93dvh,415px)]"
        >
          <div className="flex h-full w-full flex-col overflow-hidden text-slate-100">
            {/* Compact Header */}
            <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] px-3.5 sm:px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <EpochCalendarIcon className="h-4 w-4 shrink-0 text-sky-300" />
                <div className="min-w-0">
                  <span className="block truncate font-[family-name:var(--font-orbitron)] text-[10.5px] font-semibold tracking-[0.2em] text-white uppercase">
                    Observation Chrono
                  </span>
                  <span className="block truncate font-mono text-[9.5px] text-slate-400">
                    {location.name} ({committedClock.tzLabel}) · Scroll or Tap Number to Type
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={isApplying}
                  onClick={() => void handleQuickSyncLive()}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1.5 border px-2.5 font-mono text-[9.5px] font-semibold tracking-[0.12em] uppercase transition-all active:scale-95 disabled:opacity-50 ${
                    isLive
                      ? "border-emerald-400/50 bg-emerald-400/18 text-emerald-200"
                      : "border-sky-300/35 bg-sky-400/14 text-sky-100 hover:bg-sky-400/24"
                  }`}
                >
                  <EpochResetIcon className="h-3.5 w-3.5" />
                  <span>Live</span>
                </button>
                <button
                  type="button"
                  disabled={isApplying}
                  onClick={() => {
                    void triggerLightHaptic();
                    onClose();
                  }}
                  aria-label="Close Observation Chrono"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center border border-white/12 bg-white/[0.04] text-slate-300 transition-colors hover:border-sky-300/45 hover:bg-sky-400/14 hover:text-white active:scale-90 disabled:opacity-50"
                >
                  <ReticleCloseIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* 2-Pane Split Flight-Deck Body */}
            <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-white/[0.08] overflow-y-auto sm:grid-cols-[1.22fr_1fr] sm:divide-x sm:divide-y-0 sm:overflow-hidden">
              {/* LEFT PANE: Zero-Lag Draft Wheel Drums + Era Jumps + Explicit Apply Button */}
              <div className="flex flex-col justify-between gap-2 p-3 sm:p-3.5">
                {/* 5 Smooth Scrollable + Tap-to-Type Wheel Drums */}
                <div className="grid grid-cols-5 gap-1.5">
                  <ScrollWheelDrum
                    label="YEAR"
                    values={YEARS}
                    selectedValue={draft.year}
                    formatItem={(v) => String(v)}
                    minNumeric={MIN_YEAR}
                    maxNumeric={MAX_YEAR}
                    onChange={(year) => updateDraft({ year })}
                  />
                  <ScrollWheelDrum
                    label="MON"
                    values={MONTHS}
                    selectedValue={draft.month}
                    formatItem={(v) => MONTH_SHORT[v - 1] ?? pad2(v)}
                    minNumeric={1}
                    maxNumeric={12}
                    onChange={(month) => updateDraft({ month })}
                  />
                  <ScrollWheelDrum
                    label="DAY"
                    values={daysArray}
                    selectedValue={draft.day}
                    formatItem={pad2}
                    minNumeric={1}
                    maxNumeric={maxDayForDraft}
                    onChange={(day) => updateDraft({ day })}
                  />
                  <ScrollWheelDrum
                    label="HR"
                    values={HOURS}
                    selectedValue={draft.hour}
                    formatItem={pad2}
                    minNumeric={0}
                    maxNumeric={23}
                    onChange={(hour) => updateDraft({ hour })}
                  />
                  <ScrollWheelDrum
                    label="MIN"
                    values={MINUTES}
                    selectedValue={draft.minute}
                    formatItem={pad2}
                    minNumeric={0}
                    maxNumeric={59}
                    onChange={(minute) => updateDraft({ minute })}
                  />
                </div>

                {/* Quick Era & Day Nudge Strip (Draft Only — 0ms Instant!) */}
                <div className="grid grid-cols-6 gap-1 font-mono text-[9.5px]">
                  {[
                    { label: "−10Y", unit: "year" as const, delta: -10 },
                    { label: "−1Y", unit: "year" as const, delta: -1 },
                    { label: "−1D", unit: "day" as const, delta: -1 },
                    { label: "+1D", unit: "day" as const, delta: 1 },
                    { label: "+1Y", unit: "year" as const, delta: 1 },
                    { label: "+10Y", unit: "year" as const, delta: 10 },
                  ].map((step) => (
                    <button
                      key={step.label}
                      type="button"
                      disabled={isApplying}
                      onClick={() => {
                        if (isMobileGated) {
                          void triggerLightHaptic();
                          requirePro("time_machine");
                          return;
                        }
                        nudgeDraft(step.unit, step.delta);
                      }}
                      className="cursor-pointer border border-white/[0.08] bg-white/[0.03] py-1.5 text-slate-200 transition-colors hover:border-sky-300/45 hover:bg-sky-400/14 hover:text-white active:scale-95 disabled:opacity-45"
                    >
                      {step.label}
                    </button>
                  ))}
                </div>

                {isMobileGated && (
                  <button
                    type="button"
                    onClick={() => requirePro("time_machine")}
                    className="flex w-full cursor-pointer items-center justify-between border border-[#e8c682]/35 bg-[#e8c682]/10 px-2.5 py-1.5 text-left font-mono text-[9.5px] text-[#f5dfb3] transition-colors hover:bg-[#e8c682]/18"
                  >
                    <span>GRATIS: ±4 JAM · PRO: TIME MACHINE (1900–2150)</span>
                    <span className="shrink-0 font-bold uppercase">PRO</span>
                  </button>
                )}

                {/* Selected Draft Preview + Explicit Apply Button (With Sync Loading State) */}
                <div className="flex items-center justify-between gap-2 border border-sky-300/25 bg-sky-400/[0.07] px-3 py-2">
                  <div className="min-w-0">
                    <span className="block font-mono text-[8.5px] tracking-[0.16em] text-sky-200/75 uppercase">
                      Target Epoch ({committedClock.tzLabel})
                    </span>
                    <span className="block truncate font-mono text-xs font-semibold text-white tabular-nums">
                      {draftDisplayStr}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={isApplying}
                    onClick={() => void handleApply()}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 border border-sky-300 bg-sky-400 px-3.5 font-mono text-[10px] font-bold tracking-[0.14em] text-slate-950 uppercase shadow-[0_0_16px_rgba(56,189,248,0.4)] transition-all hover:bg-sky-300 active:scale-95 disabled:cursor-wait disabled:opacity-80"
                  >
                    {isApplying ? (
                      <>
                        <OrbitalSpinnerIcon className="h-3.5 w-3.5 animate-spin" />
                        <span>Syncing…</span>
                      </>
                    ) : (
                      <>
                        <VerifiedTickIcon className="h-3.5 w-3.5" />
                        <span>Apply</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* RIGHT PANE: Draft-Synchronized Local Night Cycle & Multi-Category Upcoming Sky Events */}
              <SkyTimeUpcomingEventsPane
                draftDate={draftDateForEvents}
                draftDayKey={draftDayKey}
                draftDisplayDate={draftDisplayDate}
                location={location}
                busy={isApplying}
                onLoadDraftDate={loadDateIntoDraft}
                onJumpToEclipse={handleQuickEclipse}
                onJumpToEvent={handleQuickEvent}
              />
            </div>
          </div>
        </SkyHudFrame>
      </div>
    </div>
  );
}
