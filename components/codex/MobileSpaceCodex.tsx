"use client";

/**
 * MobileSpaceCodex — Bumantara Celestial Archive & Monograph Reader (/codex).
 *
 * Rendered ONLY inside packaged Capacitor native apps (`BUILD_TARGET=mobile` / `isCapacitorNative()`).
 * Desktop Web continues rendering the original `SpaceCodexContainer` with zero regression.
 *
 * Design Language (100% cohesive with Bumantara Celestial Arch Home):
 *  - Pure obsidian deep-sky canvas (#02040a) with whisper-subtle Milky Way depth,
 *    fine 1px antique champagne-gold (#e8c682) hairlines, and 4-point star dividers.
 *  - Zero generic AI card grids, zero blur-3xl glow orbs, zero rainbow badge clutter.
 *  - Landscape Split-Spread Book Layout: Left Archival Index Ledger + Right Live Monograph Reader
 *    with 1-tap Full-Screen Reading Mode, engraved Governing Equation plate, observational marginalia,
 *    cross-referenced folio hops, and seamless Previous/Next page turning.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Maximize2,
  Minimize2,
  Shuffle,
  Sigma,
  X,
} from "lucide-react";
import {
  CODEX_CATEGORIES,
  CODEX_ENTRIES,
  type CodexCategory,
  type CodexEntry,
} from "@/lib/astronomy/spaceCodexData";
import {
  formatFolioNumber,
  formatReadableFormula,
} from "@/lib/astronomy/codexFormatting";
import { CelestialSearchIcon } from "@/components/sky/SkyPremiumIcons";
import { triggerLightHaptic } from "@/lib/mobile/nativeBridge";

const BOOKMARKS_KEY = "cakrapala_codex_bookmarks_v1";
const CATEGORY_LIST = Object.values(CODEX_CATEGORIES);

/** Precomputed permanent archival folio number per entry ID (1..N in master catalog). */
const MASTER_FOLIO_MAP = new Map<string, string>(
  CODEX_ENTRIES.map((entry, idx) => [entry.id, formatFolioNumber(idx)]),
);

function FourPointStar({ className = "h-3 w-3" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 1 L13.8 10.2 L23 12 L13.8 13.8 L12 23 L10.2 13.8 L1 12 L10.2 10.2 Z"
        fill="currentColor"
      />
    </svg>
  );
}

export default function MobileSpaceCodex() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<CodexCategory | "all">("all");
  const [bookmarksOnly, setBookmarksOnly] = useState(false);
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [selectedEntryId, setSelectedEntryId] = useState<string>(
    () => CODEX_ENTRIES[0]?.id ?? "",
  );
  const [isReaderFocused, setIsReaderFocused] = useState(false);
  const [isPortraitReaderOpen, setIsPortraitReaderOpen] = useState(false);
  const [copiedFormula, setCopiedFormula] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const readerScrollRef = useRef<HTMLDivElement | null>(null);

  const dismissKeyboard = useCallback(() => {
    searchInputRef.current?.blur();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  // Load saved bookmarks cleanly
  useEffect(() => {
    try {
      const raw = localStorage.getItem(BOOKMARKS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          queueMicrotask(() => setBookmarks(parsed.filter((x) => typeof x === "string")));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Android hardware Back exits full-screen/portrait reader before leaving Codex
  useEffect(() => {
    const onNativeBack = (e: Event) => {
      if (isReaderFocused) {
        e.preventDefault();
        setIsReaderFocused(false);
        return;
      }
      if (isPortraitReaderOpen) {
        e.preventDefault();
        setIsPortraitReaderOpen(false);
      }
    };
    window.addEventListener("cakrapala:back", onNativeBack);
    return () => window.removeEventListener("cakrapala:back", onNativeBack);
  }, [isReaderFocused, isPortraitReaderOpen]);

  const toggleBookmark = useCallback((id: string) => {
    void triggerLightHaptic();
    setBookmarks((prev) => {
      const next = prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id];
      try {
        localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CODEX_ENTRIES.filter((entry) => {
      if (selectedCategory !== "all" && entry.category !== selectedCategory) return false;
      if (bookmarksOnly && !bookmarks.includes(entry.id)) return false;
      if (!q) return true;
      return (
        entry.term.toLowerCase().includes(q) ||
        entry.shortDefinition.toLowerCase().includes(q) ||
        entry.tags.some((t) => t.toLowerCase().includes(q)) ||
        (entry.iauStandardNotation?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [searchQuery, selectedCategory, bookmarksOnly, bookmarks]);

  // Always keep a valid active monograph synced to the current filter
  const activeEntry = useMemo(() => {
    const exact = CODEX_ENTRIES.find((e) => e.id === selectedEntryId);
    if (exact && (filteredEntries.length === 0 || filteredEntries.some((f) => f.id === exact.id))) {
      return exact;
    }
    return filteredEntries[0] ?? exact ?? null;
  }, [selectedEntryId, filteredEntries]);

  const activeIndexInFiltered = useMemo(() => {
    if (!activeEntry) return -1;
    return filteredEntries.findIndex((e) => e.id === activeEntry.id);
  }, [activeEntry, filteredEntries]);

  const prevEntry = activeIndexInFiltered > 0 ? filteredEntries[activeIndexInFiltered - 1] : null;
  const nextEntry =
    activeIndexInFiltered >= 0 && activeIndexInFiltered < filteredEntries.length - 1
      ? filteredEntries[activeIndexInFiltered + 1]
      : null;

  const relatedEntries = useMemo(() => {
    if (!activeEntry) return [];
    return activeEntry.relatedTermIds
      .map((id) => CODEX_ENTRIES.find((e) => e.id === id))
      .filter((e): e is CodexEntry => Boolean(e));
  }, [activeEntry]);

  const openEntry = useCallback(
    (id: string, openSheet = true) => {
      dismissKeyboard();
      void triggerLightHaptic();
      setSelectedEntryId(id);
      if (openSheet) setIsPortraitReaderOpen(true);
      setCopiedFormula(false);
      window.setTimeout(() => {
        readerScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      }, 20);
    },
    [dismissKeyboard],
  );

  const openRandomEntry = useCallback(() => {
    const pool = filteredEntries.length > 0 ? filteredEntries : CODEX_ENTRIES;
    const candidates = pool.length > 1 && activeEntry
      ? pool.filter((item) => item.id !== activeEntry.id)
      : pool;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    if (pick) openEntry(pick.id, true);
  }, [filteredEntries, activeEntry, openEntry]);

  const handleCopyFormula = useCallback((latex: string) => {
    void triggerLightHaptic();
    void navigator.clipboard?.writeText(latex).catch(() => {});
    setCopiedFormula(true);
    window.setTimeout(() => setCopiedFormula(false), 1800);
  }, []);

  const isActiveSaved = activeEntry ? bookmarks.includes(activeEntry.id) : false;

  return (
    <div className="relative flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#02040a] text-slate-100 select-none px-safe pt-safe pb-safe">
      {/* ── Whisper-Quiet Deep-Sky Obsidian Backdrop (Zero Neon Glow Orbs) ── */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <Image
          src="/textures/milkyway.jpg"
          alt=""
          fill
          sizes="100vw"
          className="scale-110 -rotate-6 object-cover object-center opacity-[0.12] saturate-[0.55]"
        />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(12,18,32,0.22)_0%,rgba(2,4,10,0.92)_68%,#02040a_100%)]" />
      </div>

      {/* ── 1. Architectural Museum Header (1px Champagne-Gold Hairline) ─── */}
      <header className="relative z-10 flex shrink-0 items-center justify-between gap-3 border-b border-[#e8c682]/18 px-3 py-1.5 sm:px-5 sm:py-2">
        {/* Left: Back + Brand Wordmark */}
        <div className="flex shrink-0 items-center gap-2.5">
          <Link
            href="/"
            onClick={() => void triggerLightHaptic()}
            aria-label="Back to Home"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#f2dfb6] transition-colors hover:bg-[#e8c682]/10 active:scale-90"
          >
            <ArrowLeft className="h-5 w-5" strokeWidth={1.6} />
          </Link>

          <span className="h-4 w-px bg-[#e8c682]/25" />

          <div className="flex items-center gap-2">
            <FourPointStar className="h-3.5 w-3.5 text-[#e8c682]" />
            <div className="flex items-baseline gap-2.5">
              <h1 className="font-[family-name:var(--font-orbitron)] text-[12px] font-medium tracking-[0.32em] text-[#f4e2bc]">
                CODEX
              </h1>
              <span className="hidden font-mono text-[9.5px] tracking-[0.2em] text-[#e8c682]/55 uppercase md:inline tabular-nums">
                {filteredEntries.length} / {CODEX_ENTRIES.length} Folios
              </span>
            </div>
          </div>
        </div>

        {/* Center: Clean Hairline Spotlight Search (Android Checkmark Dismiss) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            dismissKeyboard();
          }}
          className="flex h-10 min-w-0 flex-1 max-w-md items-center gap-2 border-b border-[#e8c682]/25 bg-transparent px-1.5 transition-colors focus-within:border-[#e8c682]/75"
        >
          <CelestialSearchIcon className="h-4 w-4 shrink-0 text-[#e8c682]/80" />
          <input
            ref={searchInputRef}
            type="search"
            inputMode="search"
            enterKeyHint="done"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search term, IAU symbol, spacecraft..."
            className="h-full w-full bg-transparent text-[13.5px] text-[#fdf7ea] placeholder:text-slate-500 outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:text-white active:scale-90"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="submit"
            onClick={dismissKeyboard}
            aria-label="Hide keyboard"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#e8c682] hover:bg-[#e8c682]/12 active:scale-90"
          >
            <Check className="h-4 w-4" />
          </button>
        </form>

        {/* Right: Minimalist Archive Tools (Saved Folios + Random Folio) */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              setBookmarksOnly((p) => !p);
            }}
            aria-pressed={bookmarksOnly}
            aria-label="Filter saved folios"
            className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-3 font-mono text-[10.5px] tracking-[0.14em] uppercase transition-colors active:scale-95 ${
              bookmarksOnly
                ? "bg-[#e8c682]/16 text-[#fff1cf]"
                : "text-slate-300/85 hover:bg-white/[0.05] hover:text-white"
            }`}
          >
            <Bookmark
              className={`h-4 w-4 ${
                bookmarksOnly ? "fill-[#e8c682] text-[#e8c682]" : "text-[#e8c682]/80"
              }`}
              strokeWidth={1.6}
            />
            <span className="hidden sm:inline">Saved</span>
            {bookmarks.length > 0 && (
              <span className="font-mono text-[10px] text-[#e8c682] tabular-nums">
                {bookmarks.length}
              </span>
            )}
          </button>

          <span className="h-3.5 w-px bg-[#e8c682]/20" />

          <button
            type="button"
            onClick={openRandomEntry}
            aria-label="Open random folio"
            title="Surprise Folio"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[#e8c682]/85 transition-colors hover:bg-[#e8c682]/10 hover:text-[#fff1cf] active:scale-90"
          >
            <Shuffle className="h-4 w-4" strokeWidth={1.6} />
          </button>
        </div>
      </header>

      {/* ── 2. Editorial Domain Index Bar (Clean Gold Underline Tabs, Zero Pills) ── */}
      {!isReaderFocused && (
        <nav
          aria-label="Astrophysics domains"
          className="no-scrollbar relative z-10 flex shrink-0 items-center gap-5 overflow-x-auto border-b border-white/[0.08] px-4 sm:gap-6 sm:px-6"
        >
          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              setSelectedCategory("all");
            }}
            className={`relative shrink-0 cursor-pointer py-2.5 font-mono text-[10.5px] tracking-[0.18em] uppercase transition-colors ${
              selectedCategory === "all"
                ? "font-semibold text-[#f5e3be]"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            All Archives
            {selectedCategory === "all" && (
              <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#e8c682]" />
            )}
          </button>

          {CATEGORY_LIST.map((cat) => {
            const isAct = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setSelectedCategory(isAct ? "all" : cat.id);
                }}
                className={`relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 py-2.5 font-mono text-[10.5px] tracking-[0.16em] uppercase transition-colors ${
                  isAct
                    ? "font-semibold text-[#f5e3be]"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full opacity-85"
                  style={{ backgroundColor: cat.colorHex }}
                />
                <span>{cat.name}</span>
                {isAct && (
                  <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#e8c682]" />
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* ── 3. Book-Spread Split Stage (Left Archival Ledger + Right Live Monograph) ── */}
      <div className="relative z-10 grid min-h-0 flex-1 grid-cols-1 sm:grid-cols-12">
        {/* LEFT PANE: Typographic Archival Ledger (Hidden when Full-Screen Reader active) */}
        {!isReaderFocused && (
          <aside
            onTouchStart={dismissKeyboard}
            className={`min-h-0 overflow-y-auto border-r border-[#e8c682]/14 bg-[#02050c]/55 sm:col-span-5 lg:col-span-4 ${
              isPortraitReaderOpen ? "hidden sm:block" : "block"
            }`}
          >
            {filteredEntries.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
                <FourPointStar className="h-4 w-4 text-[#e8c682]/50" />
                <p className="text-sm text-slate-300">
                  No archival folios match your current filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedCategory("all");
                    setBookmarksOnly(false);
                  }}
                  className="cursor-pointer border border-[#e8c682]/40 px-4 py-1.5 font-mono text-[10.5px] tracking-[0.18em] text-[#f5e3be] uppercase transition-colors hover:bg-[#e8c682]/12 active:scale-95"
                >
                  Restore All Folios
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.065]">
                {filteredEntries.map((entry) => {
                  const cat = CODEX_CATEGORIES[entry.category];
                  const isSelected = activeEntry?.id === entry.id;
                  const isSaved = bookmarks.includes(entry.id);
                  const folioNo = MASTER_FOLIO_MAP.get(entry.id) ?? "001";

                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        onClick={() => openEntry(entry.id, true)}
                        className={`group relative flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition-colors active:bg-[#e8c682]/[0.09] ${
                          isSelected
                            ? "bg-[#e8c682]/[0.075]"
                            : "hover:bg-white/[0.025]"
                        }`}
                      >
                        {/* Active Champagne-Gold Left Hairline Bar */}
                        {isSelected && (
                          <span
                            className="absolute inset-y-0 left-0 w-[2px] bg-[#e8c682]"
                            aria-hidden="true"
                          />
                        )}

                        {/* Archival Folio Index Number */}
                        <span
                          className={`mt-0.5 shrink-0 font-mono text-[11px] tabular-nums ${
                            isSelected ? "text-[#e8c682]" : "text-slate-500"
                          }`}
                        >
                          {folioNo}
                        </span>

                        {/* Entry Title + Minimalist Metadata */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h2
                              className={`truncate text-[15px] font-medium leading-snug ${
                                isSelected ? "text-[#fff5dd]" : "text-slate-100"
                              }`}
                            >
                              {entry.term}
                            </h2>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {entry.formula && (
                                <Sigma
                                  className="h-3.5 w-3.5 text-[#e8c682]/75"
                                  aria-label="Contains formula"
                                />
                              )}
                              {isSaved && (
                                <Bookmark
                                  className="h-3.5 w-3.5 fill-[#e8c682] text-[#e8c682]"
                                  aria-label="Saved"
                                />
                              )}
                            </div>
                          </div>

                          <p className="mt-1 line-clamp-1 text-[12.5px] text-slate-400">
                            {entry.shortDefinition}
                          </p>

                          <div className="mt-1.5 flex items-center gap-2 font-mono text-[9.5px] tracking-[0.12em] uppercase">
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: cat.colorHex }}
                            />
                            <span className="truncate text-slate-400/90">{cat.name}</span>
                            {entry.iauStandardNotation && (
                              <>
                                <span className="text-white/20">·</span>
                                <span className="truncate text-[#e8c682]/80">
                                  {entry.iauStandardNotation}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>
        )}

        {/* RIGHT PANE: Museum Monograph Reading Spread */}
        <section
          className={`flex min-h-0 flex-col bg-[#03060e]/85 ${
            isReaderFocused
              ? "sm:col-span-12"
              : isPortraitReaderOpen
                ? "col-span-1 sm:col-span-7 lg:col-span-8"
                : "hidden sm:flex sm:col-span-7 lg:col-span-8"
          }`}
        >
          {activeEntry ? (
            <>
              {/* Monograph Subtle Top Action Bar */}
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-2 sm:px-6">
                <div className="flex min-w-0 items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-[#e8c682]/80 uppercase">
                  {/* Back to Index on Portrait */}
                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      setIsPortraitReaderOpen(false);
                    }}
                    className="mr-1 inline-flex h-8 items-center gap-1 text-[#f4e2bc] sm:hidden"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Index</span>
                  </button>

                  <span className="tabular-nums text-[#f5e3be]">
                    FOLIO {MASTER_FOLIO_MAP.get(activeEntry.id) ?? "001"}
                  </span>
                  <span className="text-white/20">·</span>
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: CODEX_CATEGORIES[activeEntry.category].colorHex }}
                  />
                  <span className="truncate text-slate-300">
                    {CODEX_CATEGORIES[activeEntry.category].name}
                  </span>
                  <span className="hidden text-white/20 md:inline">·</span>
                  <span className="hidden text-slate-400 md:inline">
                    {activeEntry.difficulty}
                  </span>
                </div>

                {/* Monograph Controls: Prev, Next, Save, Full-Screen Expand */}
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={!prevEntry}
                    onClick={() => prevEntry && openEntry(prevEntry.id, true)}
                    aria-label="Previous folio"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/[0.07] disabled:opacity-25 active:scale-90"
                  >
                    <ChevronLeft className="h-4.5 w-4.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!nextEntry}
                    onClick={() => nextEntry && openEntry(nextEntry.id, true)}
                    aria-label="Next folio"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/[0.07] disabled:opacity-25 active:scale-90"
                  >
                    <ChevronRight className="h-4.5 w-4.5" />
                  </button>

                  <span className="mx-1 h-3.5 w-px bg-white/15" />

                  <button
                    type="button"
                    onClick={() => toggleBookmark(activeEntry.id)}
                    aria-pressed={isActiveSaved}
                    aria-label={isActiveSaved ? "Remove from saved folios" : "Save folio"}
                    className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors active:scale-90 ${
                      isActiveSaved
                        ? "text-[#e8c682]"
                        : "text-slate-300 hover:bg-white/[0.07] hover:text-white"
                    }`}
                  >
                    <Bookmark
                      className={`h-4 w-4 ${isActiveSaved ? "fill-[#e8c682]" : ""}`}
                      strokeWidth={1.6}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      void triggerLightHaptic();
                      setIsReaderFocused((p) => !p);
                    }}
                    aria-label={isReaderFocused ? "Show archive index" : "Expand full-screen reader"}
                    title={isReaderFocused ? "Show Index" : "Focus Reader"}
                    className="hidden h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#e8c682]/85 transition-colors hover:bg-[#e8c682]/10 hover:text-[#fff1cf] active:scale-90 sm:flex"
                  >
                    {isReaderFocused ? (
                      <Minimize2 className="h-4 w-4" strokeWidth={1.6} />
                    ) : (
                      <Maximize2 className="h-4 w-4" strokeWidth={1.6} />
                    )}
                  </button>
                </div>
              </div>

              {/* Scrollable Editorial Monograph Body */}
              <article
                ref={readerScrollRef}
                onTouchStart={dismissKeyboard}
                className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-8 sm:py-6"
              >
                <div className="mx-auto max-w-2xl space-y-6">
                  {/* Editorial Masthead */}
                  <header className="space-y-2.5">
                    <h2 className="font-[family-name:var(--font-orbitron)] text-[22px] font-medium leading-tight tracking-[0.06em] text-[#fdf7ea] sm:text-[26px]">
                      {activeEntry.term}
                    </h2>

                    {(activeEntry.pronunciation || activeEntry.iauStandardNotation) && (
                      <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11.5px] text-[#e8c682]/85">
                        {activeEntry.pronunciation && (
                          <span className="italic text-[#e8c682]/75">
                            /{activeEntry.pronunciation}/
                          </span>
                        )}
                        {activeEntry.pronunciation && activeEntry.iauStandardNotation && (
                          <span className="text-[#e8c682]/35">·</span>
                        )}
                        {activeEntry.iauStandardNotation && (
                          <span className="tracking-[0.08em]">
                            IAU {activeEntry.iauStandardNotation}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Delicate Star & Gold Hairline Ornament */}
                    <div className="flex items-center gap-3 pt-1" aria-hidden="true">
                      <span className="h-px flex-1 bg-gradient-to-r from-[#e8c682]/55 via-[#e8c682]/18 to-transparent" />
                      <FourPointStar className="h-2.5 w-2.5 text-[#e8c682]/70" />
                    </div>
                  </header>

                  {/* Lead Definition (Editorial Hairline Pull-Quote) */}
                  <p className="border-l-2 border-[#e8c682]/60 pl-4 text-[16px] font-normal leading-[1.72] text-[#f5ecda]">
                    {activeEntry.shortDefinition}
                  </p>

                  {/* Engraved Governing Equation Plate */}
                  {activeEntry.formula && (
                    <section className="relative border border-[#e8c682]/26 bg-[#060a14]/90 px-4 py-4">
                      {/* Precision Corner Hairline Ticks */}
                      <span className="pointer-events-none absolute top-0 left-0 h-2.5 w-2.5 border-t border-l border-[#e8c682]/80" />
                      <span className="pointer-events-none absolute top-0 right-0 h-2.5 w-2.5 border-t border-r border-[#e8c682]/80" />
                      <span className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l border-[#e8c682]/80" />
                      <span className="pointer-events-none absolute right-0 bottom-0 h-2.5 w-2.5 border-r border-b border-[#e8c682]/80" />

                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-[0.22em] text-[#e8c682] uppercase">
                          <Sigma className="h-3.5 w-3.5" />
                          Governing Equation
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyFormula(activeEntry.formula!.latex)}
                          className="inline-flex cursor-pointer items-center gap-1.5 border border-[#e8c682]/30 px-2.5 py-1 font-mono text-[10px] tracking-[0.14em] text-[#f4e2bc] uppercase transition-colors hover:bg-[#e8c682]/12 active:scale-95"
                        >
                          {copiedFormula ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-300" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>LaTeX</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="mt-3 overflow-x-auto border-y border-white/[0.07] py-3 text-center font-mono text-[16.5px] font-medium tracking-wide text-white">
                        {formatReadableFormula(activeEntry.formula.latex)}
                      </div>

                      <p className="mt-2.5 text-[13px] leading-[1.68] text-slate-300/90">
                        {activeEntry.formula.explanation}
                      </p>
                    </section>
                  )}

                  {/* Astrophysical Deep Dive */}
                  <section className="space-y-2.5">
                    <h3 className="font-mono text-[10.5px] font-medium tracking-[0.24em] text-[#e8c682]/90 uppercase">
                      Astrophysical Monograph
                    </h3>
                    <p className="text-[15px] leading-[1.82] text-slate-200/92">
                      {activeEntry.fullExplanation}
                    </p>
                  </section>

                  {/* Two Clean Hairline Observational Marginalia Blocks */}
                  <div className="grid grid-cols-1 gap-5 border-t border-white/[0.08] pt-5 md:grid-cols-2">
                    <section className="space-y-1.5 border-l border-[#e8c682]/35 pl-3.5">
                      <h3 className="font-mono text-[10px] tracking-[0.22em] text-[#e8c682] uppercase">
                        Observational Evidence
                      </h3>
                      <p className="text-[13.5px] leading-[1.72] text-slate-300">
                        {activeEntry.realWorldExample}
                      </p>
                    </section>

                    <section className="space-y-1.5 border-l border-white/20 pl-3.5">
                      <h3 className="font-mono text-[10px] tracking-[0.22em] text-slate-300 uppercase">
                        Scientific Significance
                      </h3>
                      <p className="text-[13.5px] leading-[1.72] text-slate-300">
                        {activeEntry.astronomicalRelevance}
                      </p>
                    </section>
                  </div>

                  {/* Connected Concepts (Cross-Referenced Knowledge Graph) */}
                  {relatedEntries.length > 0 && (
                    <section className="space-y-2.5 border-t border-white/[0.08] pt-5">
                      <h3 className="font-mono text-[10px] tracking-[0.22em] text-slate-400 uppercase">
                        Cross-Referenced Folios
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {relatedEntries.map((rel) => (
                          <button
                            key={rel.id}
                            type="button"
                            onClick={() => openEntry(rel.id, true)}
                            className="inline-flex cursor-pointer items-center gap-2 border border-[#e8c682]/26 bg-[#e8c682]/[0.04] px-3 py-1.5 text-[12.5px] text-[#f5e6c8] transition-colors hover:border-[#e8c682]/60 hover:bg-[#e8c682]/12 active:scale-95"
                          >
                            <span className="font-mono text-[10px] text-[#e8c682]/70 tabular-nums">
                              {MASTER_FOLIO_MAP.get(rel.id)}
                            </span>
                            <span>{rel.term}</span>
                            <ChevronRight className="h-3.5 w-3.5 text-[#e8c682]/70" />
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Book-Turn Footer Navigation */}
                  {(prevEntry || nextEntry) && (
                    <footer className="grid grid-cols-2 gap-3 border-t border-[#e8c682]/18 pt-4 pb-2">
                      {prevEntry ? (
                        <button
                          type="button"
                          onClick={() => openEntry(prevEntry.id, true)}
                          className="group flex cursor-pointer flex-col items-start gap-0.5 text-left transition-opacity hover:opacity-100 active:scale-[0.98]"
                        >
                          <span className="font-mono text-[9.5px] tracking-[0.2em] text-slate-500 uppercase">
                            ← Previous Folio
                          </span>
                          <span className="line-clamp-1 text-[13px] font-medium text-[#f2dfb6] group-hover:text-white">
                            {prevEntry.term}
                          </span>
                        </button>
                      ) : (
                        <div />
                      )}

                      {nextEntry ? (
                        <button
                          type="button"
                          onClick={() => openEntry(nextEntry.id, true)}
                          className="group flex cursor-pointer flex-col items-end gap-0.5 text-right transition-opacity hover:opacity-100 active:scale-[0.98]"
                        >
                          <span className="font-mono text-[9.5px] tracking-[0.2em] text-slate-500 uppercase">
                            Next Folio →
                          </span>
                          <span className="line-clamp-1 text-[13px] font-medium text-[#f2dfb6] group-hover:text-white">
                            {nextEntry.term}
                          </span>
                        </button>
                      ) : (
                        <div />
                      )}
                    </footer>
                  )}
                </div>
              </article>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-slate-400">
              <FourPointStar className="h-5 w-5 text-[#e8c682]/50" />
              <p className="font-mono text-xs tracking-[0.16em] uppercase">
                Select an archival folio to begin reading
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
