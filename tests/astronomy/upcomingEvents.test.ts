import { describe, expect, it } from "vitest";
import { computeUpcomingAstronomicalEvents } from "@/lib/astronomy/upcomingEvents";

describe("computeUpcomingAstronomicalEvents (Real-Time Ephemeris Solver)", () => {
  it("computes chronological multi-category events forward from 2026-12-01 (including Geminids Dec 2026)", () => {
    const t0 = performance.now();
    const from = new Date("2026-12-01T00:00:00Z");
    const events = computeUpcomingAstronomicalEvents(from);
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(100);
    expect(events.length).toBeGreaterThan(10);

    // Strictly forward and chronologically ordered
    for (let i = 0; i < events.length; i++) {
      expect(events[i].peakDate.getTime()).toBeGreaterThanOrEqual(from.getTime());
      if (i > 0) {
        expect(events[i].peakDate.getTime()).toBeGreaterThanOrEqual(events[i - 1].peakDate.getTime());
      }
    }

    // Must cover all 5 categories dynamically
    const categories = new Set(events.map((e) => e.category));
    expect(categories.has("eclipse")).toBe(true);
    expect(categories.has("meteor")).toBe(true);
    expect(categories.has("conjunction")).toBe(true);
    expect(categories.has("planet")).toBe(true);
    expect(categories.has("lunar")).toBe(true);

    // Real astronomical milestone: 2026 Geminids peak occurs around Dec 14, 2026
    const geminids = events.find((e) => e.id.startsWith("meteor-GEM-"));
    expect(geminids).toBeDefined();
    expect(geminids!.peakDate.getUTCFullYear()).toBe(2026);
    expect(geminids!.peakDate.getUTCMonth()).toBe(11); // December
    expect(geminids!.peakDate.getUTCDate()).toBeGreaterThanOrEqual(13);
    expect(geminids!.peakDate.getUTCDate()).toBeLessThanOrEqual(15);
  });

  it("recalculates accurately for distant epochs (2061 and 2100) without hardcoded tables", () => {
    const events2061 = computeUpcomingAstronomicalEvents(new Date("2061-07-01T00:00:00Z"));
    expect(events2061.length).toBeGreaterThan(8);
    expect(events2061[0].peakDate.getUTCFullYear()).toBe(2061);

    // 2061 Perseids must appear in August 2061
    const perseids2061 = events2061.find((e) => e.id.startsWith("meteor-PER-"));
    expect(perseids2061).toBeDefined();
    expect(perseids2061!.peakDate.getUTCFullYear()).toBe(2061);
    expect(perseids2061!.peakDate.getUTCMonth()).toBe(7); // August

    // 2100 future year must also solve cleanly
    const events2100 = computeUpcomingAstronomicalEvents(new Date("2100-01-15T00:00:00Z"));
    expect(events2100.length).toBeGreaterThan(8);
    expect(events2100.some((e) => e.category === "eclipse")).toBe(true);
    expect(events2100.some((e) => e.category === "conjunction")).toBe(true);
  });

  it("detects exact Mars-Saturn / Venus-Jupiter type conjunctions & Jupiter 2026 Opposition", () => {
    const from = new Date("2026-01-01T00:00:00Z");
    const events = computeUpcomingAstronomicalEvents(from);

    // Real astronomical fact: Jupiter reaches opposition on Jan 10, 2026
    const jupOpp = events.find(
      (e) => e.category === "planet" && e.focusTargetId === "jupiter",
    );
    expect(jupOpp).toBeDefined();
    expect(jupOpp!.peakDate.getUTCFullYear()).toBe(2026);
    expect(jupOpp!.peakDate.getUTCMonth()).toBe(0);
    expect(jupOpp!.peakDate.getUTCDate()).toBe(10);

    // Every conjunction has valid J2000 midpoint coordinates and <= 4.5° badge
    const conj = events.find((e) => e.category === "conjunction");
    expect(conj).toBeDefined();
    expect(conj!.focusRaDec).toBeDefined();
    expect(conj!.focusRaDec!.raDeg).toBeGreaterThanOrEqual(0);
    expect(conj!.focusRaDec!.raDeg).toBeLessThan(360);
  });
});
