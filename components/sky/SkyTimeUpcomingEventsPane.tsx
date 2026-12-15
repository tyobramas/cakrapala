"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, CalendarClock, Orbit, Sparkles } from "lucide-react";
import {
  computeLocalSolarMilestones,
  type ComputedEclipseEvent,
} from "@/lib/astronomy/skyEvents";
import {
  computeUpcomingAstronomicalEvents,
  type AstronomicalEventCategory,
  type AstronomicalSkyEvent,
} from "@/lib/astronomy/upcomingEvents";
import {
  formatObserverClock,
  type ObserverLocation,
} from "@/lib/astronomy/topocentricSky";
import {
  HorizonRiseIcon,
  HorizonSetIcon,
  LunarCrescentIcon,
  SolarCoronaIcon,
} from "@/components/mobile/BumantaraSpaceIcons";
import { LiveMoonPhaseIcon, MeteorShowerIcon } from "./SkyPremiumIcons";
import { useProEntitlement } from "@/components/subscription/ProEntitlementProvider";
import { isDateWithinFreeWindow } from "@/lib/subscription/proEntitlement";

type FilterTab = "all" | "eclipse" | "meteor" | "planets" | "lunar";

interface Props {
  /** Parsed Date representing the user's unsaved draft wheels (Sky Map untouched until Apply) */
  draftDate: Date;
  draftDayKey: string;
  draftDisplayDate: string;
  location: ObserverLocation;
  busy: boolean;
  onLoadDraftDate: (targetDate: Date) => void;
  onJumpToEclipse: (ev: ComputedEclipseEvent) => Promise<void> | void;
  onJumpToEvent?: (ev: AstronomicalSkyEvent) => Promise<void> | void;
}

function formatDeltaFromDraft(target: Date, draft: Date): string {
  const diffMs = target.getTime() - draft.getTime();
  if (diffMs <= 0) return "Now";
  const hours = diffMs / 3_600_000;
  if (hours < 24) return `+${Math.max(1, Math.round(hours))}h`;
  const days = diffMs / 86_400_000;
  if (days < 60) return `+${Math.round(days)}d`;
  const months = days / 30.4375;
  return `+${months.toFixed(months >= 10 ? 0 : 1)}mo`;
}

function EventCategoryIcon({
  category,
  title,
}: {
  category: AstronomicalEventCategory;
  title: string;
}) {
  if (category === "eclipse") {
    return title.toLowerCase().includes("solar") ? (
      <SolarCoronaIcon className="h-4 w-4 text-amber-300" />
    ) : (
      <LunarCrescentIcon className="h-4 w-4 text-rose-300" />
    );
  }
  if (category === "meteor") {
    return <MeteorShowerIcon className="h-4 w-4" />;
  }
  if (category === "conjunction") {
    return <Sparkles className="h-3.5 w-3.5 text-cyan-300" />;
  }
  if (category === "planet") {
    return <Orbit className="h-3.5 w-3.5 text-emerald-300" />;
  }
  return (
    <LiveMoonPhaseIcon
      phaseDeg={title.includes("Full") ? 180 : 0}
      className="h-4 w-4 text-slate-200"
    />
  );
}

function categoryToneClasses(
  category: AstronomicalEventCategory,
  title: string,
): {
  card: string;
  badge: string;
  iconBg: string;
} {
  if (category === "eclipse") {
    return title.toLowerCase().includes("solar")
      ? {
          card: "border-amber-300/22 bg-amber-500/[0.06] hover:border-amber-300/45 hover:bg-amber-500/[0.11]",
          badge: "border-amber-300/30 bg-amber-400/12 text-amber-200",
          iconBg: "bg-amber-400/14",
        }
      : {
          card: "border-rose-300/22 bg-rose-500/[0.06] hover:border-rose-300/45 hover:bg-rose-500/[0.11]",
          badge: "border-rose-300/30 bg-rose-400/12 text-rose-200",
          iconBg: "bg-rose-400/14",
        };
  }
  if (category === "meteor") {
    return {
      card: "border-sky-300/22 bg-sky-500/[0.06] hover:border-sky-300/45 hover:bg-sky-500/[0.11]",
      badge: "border-sky-300/30 bg-sky-400/12 text-sky-200",
      iconBg: "bg-sky-400/14",
    };
  }
  if (category === "conjunction") {
    return {
      card: "border-cyan-300/24 bg-cyan-500/[0.06] hover:border-cyan-300/48 hover:bg-cyan-500/[0.12]",
      badge: "border-cyan-300/32 bg-cyan-400/12 text-cyan-200",
      iconBg: "bg-cyan-400/14",
    };
  }
  if (category === "planet") {
    return {
      card: "border-emerald-300/22 bg-emerald-500/[0.06] hover:border-emerald-300/45 hover:bg-emerald-500/[0.11]",
      badge: "border-emerald-300/30 bg-emerald-400/12 text-emerald-200",
      iconBg: "bg-emerald-400/14",
    };
  }
  return {
    card: "border-slate-300/18 bg-slate-500/[0.06] hover:border-slate-300/38 hover:bg-slate-500/[0.11]",
    badge: "border-slate-300/25 bg-slate-400/12 text-slate-200",
    iconBg: "bg-slate-400/14",
  };
}

export function SkyTimeUpcomingEventsPane({
  draftDate,
  draftDayKey,
  draftDisplayDate,
  location,
  busy,
  onLoadDraftDate,
  onJumpToEclipse,
  onJumpToEvent,
}: Props) {
  const { isMobileGated, requirePro } = useProEntitlement();
  const [filterTab, setFilterTab] = useState<FilterTab>("all");

  const draftDayLocKey = `${draftDayKey}_${location.latitude.toFixed(2)}_${location.longitude.toFixed(2)}`;

  // Recomputes live whenever the user adjusts Year, Month, or Day wheels — Sky Dome stays untouched until Apply!
  const milestones = useMemo(
    () => computeLocalSolarMilestones(draftDate, location),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draftDayLocKey],
  );

  const upcomingEvents = useMemo(
    () => computeUpcomingAstronomicalEvents(draftDate, { horizonDays: 365 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draftDayKey],
  );

  const filteredEvents = useMemo(() => {
    const base =
      filterTab === "all"
        ? upcomingEvents
        : filterTab === "planets"
          ? upcomingEvents.filter(
              (ev) => ev.category === "conjunction" || ev.category === "planet",
            )
          : upcomingEvents.filter((ev) => ev.category === filterTab);
    return base.slice(0, 12);
  }, [upcomingEvents, filterTab]);

  const filterOptions: Array<{ id: FilterTab; label: string }> = [
    { id: "all", label: "All" },
    { id: "eclipse", label: "Eclipse" },
    { id: "meteor", label: "Meteor" },
    { id: "planets", label: "Planets" },
    { id: "lunar", label: "Moon" },
  ];

  const handleJump = async (ev: AstronomicalSkyEvent) => {
    if (ev.category === "eclipse" && ev.eclipse) {
      await onJumpToEclipse(ev.eclipse);
      return;
    }
    if (onJumpToEvent) {
      await onJumpToEvent(ev);
      return;
    }
    onLoadDraftDate(ev.peakDate);
  };

  return (
    <div className="flex min-h-0 flex-col gap-2.5 p-3 sm:overflow-y-auto sm:p-3.5">
      {/* Local Night Cycle synced live to Draft Date */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="block font-mono text-[9px] font-semibold tracking-[0.2em] text-sky-200/85 uppercase">
            Night Cycle · {location.name}
          </span>
          <span className="font-mono text-[9px] text-slate-400">
            {draftDisplayDate}
          </span>
        </div>
        {milestones.length > 0 ? (
          <div className="grid grid-cols-5 gap-1">
            {milestones.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={busy}
                onClick={() => onLoadDraftDate(m.date)}
                title={`${m.label} (${m.localTimeStr}) — Tap to load into draft`}
                className="flex cursor-pointer flex-col items-center gap-0.5 border border-white/[0.08] bg-white/[0.03] px-1 py-2 text-center transition-colors hover:border-sky-300/45 hover:bg-sky-400/14 active:scale-95 disabled:opacity-50"
              >
                {m.id === "sunset" ? (
                  <HorizonSetIcon className="h-3.5 w-3.5 text-amber-300" />
                ) : m.id === "sunrise" ? (
                  <HorizonRiseIcon className="h-3.5 w-3.5 text-amber-200" />
                ) : (
                  <LunarCrescentIcon className="h-3.5 w-3.5 text-sky-300" />
                )}
                <span className="font-mono text-[8px] text-slate-400 uppercase">
                  {m.shortLabel}
                </span>
                <span className="font-mono text-[10px] font-semibold text-white tabular-nums">
                  {m.localTimeStr}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="border border-white/[0.07] bg-white/[0.02] px-2.5 py-2 font-mono text-[9.5px] text-slate-400">
            Polar continuous day/night at this latitude.
          </p>
        )}
      </div>

      {/* Real-Time Multi-Category Upcoming Astronomical Events */}
      <div className="flex min-h-0 flex-1 flex-col space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <CalendarClock className="h-3 w-3 text-sky-300" />
            <span className="font-mono text-[9px] font-semibold tracking-[0.18em] text-sky-200/90 uppercase">
              Upcoming Sky Events
            </span>
          </div>
          <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[8.5px] text-slate-400">
            After {draftDisplayDate}
          </span>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-1">
          {filterOptions.map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`cursor-pointer border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wider uppercase transition ${
                  active
                    ? "border-sky-300/50 bg-sky-500/20 text-sky-100"
                    : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25 hover:text-slate-200"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Real-Time Event Feed */}
        <div className="max-h-[215px] space-y-1.5 overflow-y-auto pr-0.5 sm:max-h-[245px]">
          {filteredEvents.map((ev) => {
            const tones = categoryToneClasses(ev.category, ev.title);
            const clock = formatObserverClock(ev.peakDate, location);
            const deltaLabel = formatDeltaFromDraft(ev.peakDate, draftDate);
            const eventLocked = !isDateWithinFreeWindow(ev.peakDate);

            return (
              <div
                key={ev.id}
                className={`flex items-center justify-between gap-2 border px-2.5 py-1.5 transition ${tones.card}`}
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (isMobileGated && eventLocked) {
                      requirePro("upcoming_events");
                      return;
                    }
                    onLoadDraftDate(ev.peakDate);
                  }}
                  title="Preview event date in scroll wheels (Sky Map waits for Apply)"
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                >
                  <div
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded ${tones.iconBg}`}
                  >
                    <EventCategoryIcon category={ev.category} title={ev.title} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[11px] font-semibold text-white">
                        {ev.title}
                      </span>
                      <span
                        className={`shrink-0 border px-1 py-px font-mono text-[8px] font-bold tracking-wider uppercase ${tones.badge}`}
                      >
                        {deltaLabel}
                      </span>
                      {isMobileGated && eventLocked && (
                        <span className="shrink-0 rounded border border-[#e8c682]/45 bg-[#e8c682]/15 px-1 py-px font-mono text-[7.5px] font-bold text-[#f5dfb3] uppercase">
                          PRO
                        </span>
                      )}
                    </div>
                    <div className="truncate font-mono text-[9.5px] text-slate-300 tabular-nums">
                      {clock.dateStr} · {clock.time} {clock.tzLabel}
                    </div>
                    <div className="truncate text-[9.5px] text-slate-400">
                      {ev.subtitle}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (isMobileGated && eventLocked) {
                      requirePro("upcoming_events");
                      return;
                    }
                    void handleJump(ev);
                  }}
                  title="Apply event time and center Sky Map directly"
                  className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 border border-white/15 bg-white/[0.06] px-2 py-1 font-mono text-[9px] font-semibold text-sky-200 uppercase transition hover:border-sky-300/45 hover:bg-sky-500/20 hover:text-white active:scale-95 disabled:opacity-50"
                >
                  Jump
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              </div>
            );
          })}

          {filteredEvents.length === 0 && (
            <div className="border border-white/10 bg-white/[0.02] px-3 py-4 text-center font-mono text-[10px] text-slate-400">
              No events in this filter within +365 days of {draftDisplayDate}.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
