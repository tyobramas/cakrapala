import { describe, expect, it } from "vitest";
import {
  FREE_TIME_WINDOW_HOURS,
  PRO_FEATURE_META,
  PRO_PLANS,
  VALID_TESTER_REDEEM_CODES,
  clampDateToFreeWindow,
  isDateWithinFreeWindow,
  validateTesterRedeemCode,
  type ProFeatureKey,
} from "@/lib/subscription/proEntitlement";

describe("Bumantara Pro Entitlement & Free Window", () => {
  it("enforces ±4 hour free observation window accurately", () => {
    expect(FREE_TIME_WINDOW_HOURS).toBe(4);
    const ref = new Date("2026-12-15T12:00:00Z");

    expect(isDateWithinFreeWindow(new Date("2026-12-15T12:00:00Z"), ref)).toBe(true);
    expect(isDateWithinFreeWindow(new Date("2026-12-15T15:55:00Z"), ref)).toBe(true);
    expect(isDateWithinFreeWindow(new Date("2026-12-15T08:05:00Z"), ref)).toBe(true);

    // Beyond ±4h must be blocked for Gratis
    expect(isDateWithinFreeWindow(new Date("2026-12-15T16:05:00Z"), ref)).toBe(false);
    expect(isDateWithinFreeWindow(new Date("2026-12-15T07:50:00Z"), ref)).toBe(false);
    expect(isDateWithinFreeWindow(new Date("2061-07-28T18:00:00Z"), ref)).toBe(false);
  });

  it("clamps dates outside ±4 hours cleanly to the boundary", () => {
    const ref = new Date("2026-12-15T12:00:00Z");
    const farFuture = clampDateToFreeWindow(new Date("2030-01-01T00:00:00Z"), ref);
    const farPast = clampDateToFreeWindow(new Date("2020-01-01T00:00:00Z"), ref);

    expect(farFuture.toISOString()).toBe("2026-12-15T16:00:00.000Z");
    expect(farPast.toISOString()).toBe("2026-12-15T08:00:00.000Z");
  });

  it("validates tester redeem codes only when flag is enabled", () => {
    for (const code of VALID_TESTER_REDEEM_CODES) {
      expect(validateTesterRedeemCode(code, true)).toBe(true);
      expect(validateTesterRedeemCode(`  ${code.toLowerCase()} `, true)).toBe(true);
      expect(validateTesterRedeemCode(code, false)).toBe(false);
    }

    expect(validateTesterRedeemCode("INVALID-CODE", true)).toBe(false);
    expect(validateTesterRedeemCode("", true)).toBe(false);
  });

  it("exposes monthly & quarterly subscription plans without 8K or AI Co-Pilot copy", () => {
    expect(PRO_PLANS.monthly.productId).toBe("bumantara_pro_monthly");
    expect(PRO_PLANS.quarterly.productId).toBe("bumantara_pro_quarterly");

    const allKeys: ProFeatureKey[] = [
      "time_machine",
      "upcoming_events",
      "global_teleport",
      "satellites_1000",
      "planetary_moons",
      "comets_fireballs",
      "asteroid_detail",
      "night_vision_red",
      "eyepiece_fov",
      "hd_offline_pack",
    ];

    for (const key of allKeys) {
      const meta = PRO_FEATURE_META[key];
      expect(meta.title.length).toBeGreaterThan(0);
      expect(meta.subtitle.length).toBeGreaterThan(0);
      expect(meta.title).not.toMatch(/\b8K\b/i);
      expect(meta.subtitle).not.toMatch(/\b8K\b/i);
      expect(meta.title).not.toMatch(/AI Co-Pilot/i);
      expect(meta.subtitle).not.toMatch(/AI Co-Pilot/i);
    }
  });
});
