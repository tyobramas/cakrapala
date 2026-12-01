"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  VerifiedTickIcon as Check,
  ReticleCloseIcon as X,
  StarburstIntroIcon as Star,
} from "@/components/mobile/BumantaraSpaceIcons";
import {
  CelestialSearchIcon,
  CometOrbitIcon,
  ConstellationLinesIcon,
  DeepSkyNebulaIcon,
  MeteorShowerIcon,
  OrbitalSatelliteIcon,
  SolarPlanetsIcon,
} from "./SkyPremiumIcons";

export type SkySearchCategory =
  | "planet"
  | "comet"
  | "meteor"
  | "fireball"
  | "constellation"
  | "nebula"
  | "star"
  | "satellite";

export type SkySearchFilter =
  | "all"
  | "constellation"
  | "planet"
  | "comet"
  | "meteor"
  | "star"
  | "nebula"
  | "satellite";

export interface SkySearchItem {
  id: string;
  name: string;
  category: SkySearchCategory;
  categoryLabel: string;
  subtitle: string;
  azimuthDeg: number;
  altitudeDeg: number;
  raDeg?: number;
  decDeg?: number;
  mag?: number;
  colorHex?: string;
  isAboveHorizon: boolean;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  query: string;
  onQueryChange: (val: string) => void;
  category: SkySearchFilter;
  onCategoryChange: (cat: SkySearchFilter) => void;
  results: SkySearchItem[];
  onSelect: (item: SkySearchItem) => void;
}

const CATEGORIES: ReadonlyArray<{ id: SkySearchFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "constellation", label: "Constellations" },
  { id: "planet", label: "Planets" },
  { id: "comet", label: "Comets" },
  { id: "meteor", label: "Meteors" },
  { id: "star", label: "Stars" },
  { id: "nebula", label: "Deep Sky" },
  { id: "satellite", label: "Satellites" },
];

function CategoryIcon({ cat }: { cat: SkySearchItem["category"] }) {
  switch (cat) {
    case "planet":
      return <SolarPlanetsIcon className="h-4 w-4 text-amber-300" />;
    case "comet":
      return <CometOrbitIcon className="h-5 w-5" />;
    case "meteor":
    case "fireball":
      return <MeteorShowerIcon className="h-5 w-5" />;
    case "constellation":
      return <ConstellationLinesIcon className="h-4 w-4 text-sky-300" />;
    case "nebula":
      return <DeepSkyNebulaIcon className="h-4 w-4 text-fuchsia-300" />;
    case "satellite":
      return <OrbitalSatelliteIcon className="h-4 w-4 text-emerald-300" />;
    default:
      return <Star className="h-4 w-4 text-blue-200" />;
  }
}

export default function SkySearchModal({
  isOpen,
  onClose,
  query,
  onQueryChange,
  category,
  onCategoryChange,
  results,
  onSelect,
}: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const dismissKeyboard = useCallback(() => {
    inputRef.current?.blur();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(id);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      onClick={() => {
        dismissKeyboard();
        onClose();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/68 px-3 pt-4 backdrop-blur-md sm:px-4 sm:pt-14 px-safe pt-safe"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[#e8c682]/22 bg-[#040916]/95 shadow-[0_32px_90px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-2xl"
      >
        {/* Form wrapper ensures Android/iOS keyboard checkmark (Done/Search) hides the keyboard immediately */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            dismissKeyboard();
          }}
          className="flex shrink-0 items-center gap-2.5 border-b border-white/[0.08] px-4 py-3 sm:px-5 sm:py-3.5"
        >
          <CelestialSearchIcon className="h-4.5 w-4.5 shrink-0 text-[#e8c682]" />
          <input
            ref={inputRef}
            type="search"
            inputMode="search"
            enterKeyHint="done"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                dismissKeyboard();
              } else if (e.key === "Escape") {
                dismissKeyboard();
                onClose();
              }
            }}
            placeholder="Search Perseids, Geminids, Halley, Orion, Jupiter, ISS..."
            className="h-9 w-full bg-transparent text-sm text-white placeholder-slate-500 outline-none [&::-webkit-search-cancel-button]:hidden"
          />

          {query && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              aria-label="Clear search"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-slate-300 hover:bg-white/15 hover:text-white active:scale-95"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          {/* Explicit Checkmark / Hide-Keyboard Confirm Button */}
          <button
            type="submit"
            onClick={dismissKeyboard}
            aria-label="Hide keyboard and show results"
            title="Done (Hide Keyboard)"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-400/18 text-emerald-200 transition-colors hover:bg-emerald-400/30 active:scale-95"
          >
            <Check className="h-4.5 w-4.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              dismissKeyboard();
              onClose();
            }}
            aria-label="Close search"
            className="flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] px-3 font-mono text-[10.5px] text-slate-300 hover:text-white active:scale-95"
          >
            CLOSE
          </button>
        </form>

        {/* Category Pills (enlarged touch targets; tapping blurs keyboard so full list is visible) */}
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-white/[0.06] px-4 py-2.5 sm:px-5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                dismissKeyboard();
                onCategoryChange(c.id);
              }}
              className={`shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium transition-all active:scale-95 ${
                category === c.id
                  ? "bg-[#f5efe3] text-slate-950 font-semibold"
                  : "bg-white/[0.05] text-slate-300 hover:bg-white/[0.1] hover:text-white"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Results (scrolling or touching list automatically dismisses mobile keyboard) */}
        <div
          onTouchStart={dismissKeyboard}
          onScroll={dismissKeyboard}
          className="min-h-0 flex-1 overflow-y-auto divide-y divide-white/[0.05]"
        >
          {results.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-slate-400">
              No celestial objects matched &ldquo;{query}&rdquo;.
            </div>
          ) : (
            results.slice(0, 40).map((item) => (
              <button
                key={`${item.category}-${item.id}`}
                type="button"
                onClick={() => {
                  dismissKeyboard();
                  onSelect(item);
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-white/[0.06] active:bg-white/[0.1] sm:px-5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04]">
                    <CategoryIcon cat={item.category} />
                  </div>
                  <div className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-white">
                      {item.name}
                    </span>
                    <span className="block truncate text-[11px] text-slate-400">
                      {item.subtitle}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-0.5 font-mono text-[10.5px]">
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      item.isAboveHorizon ? "text-emerald-300" : "text-slate-500"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        item.isAboveHorizon ? "bg-emerald-400" : "bg-slate-600"
                      }`}
                    />
                    Alt {item.altitudeDeg >= 0 ? "+" : ""}
                    {item.altitudeDeg.toFixed(1)}°
                  </span>
                  <span className="text-slate-400">
                    Az {Math.round(item.azimuthDeg)}°{" "}
                    {
                      ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][
                        Math.round((((item.azimuthDeg % 360) + 360) % 360) / 45) % 8
                      ]
                    }
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
