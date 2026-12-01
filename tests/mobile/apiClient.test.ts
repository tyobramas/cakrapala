import { describe, it, expect } from "vitest";
import {
  normalizeApiBaseUrl,
  resolveApiUrl,
  OfflineApiError,
} from "../../lib/mobile/apiClient";
import { getMobilePlatform, isCapacitorNative } from "../../lib/mobile/runtime";

describe("mobile runtime & API bridge", () => {
  it("reports web platform and non-native in standard Node/browser runtime", () => {
    expect(isCapacitorNative()).toBe(false);
    expect(getMobilePlatform()).toBe("web");
  });

  it("preserves relative /api/... paths untouched on web runtime", () => {
    expect(resolveApiUrl("/api/asteroids?start_date=2026-11-28", { forceNative: false })).toBe(
      "/api/asteroids?start_date=2026-11-28",
    );
    expect(resolveApiUrl("api/ai/chat", { forceNative: false })).toBe("/api/ai/chat");
  });

  it("resolves absolute HTTPS or local LAN origins on Capacitor native runtime", () => {
    expect(
      resolveApiUrl("/api/ai/chat", {
        forceNative: true,
        baseUrlOverride: "https://cakrapala.com/",
      }),
    ).toBe("https://cakrapala.com/api/ai/chat");

    expect(
      resolveApiUrl("/api/iss?id=iss", {
        forceNative: true,
        baseUrlOverride: "http://192.168.1.50:3000/",
      }),
    ).toBe("http://192.168.1.50:3000/api/iss?id=iss");
  });

  it("rejects insecure non-local HTTP origins and returns null when unconfigured on native", () => {
    expect(normalizeApiBaseUrl("http://example.com")).toBeNull();
    expect(normalizeApiBaseUrl("not-a-url")).toBeNull();
    expect(normalizeApiBaseUrl("https://api.cakrapala.com/v1/")).toBe(
      "https://api.cakrapala.com/v1",
    );
    expect(
      resolveApiUrl("/api/asteroids", {
        forceNative: true,
        baseUrlOverride: "",
      }),
    ).toBeNull();

    const err = new OfflineApiError("OFFLINE", "Offline");
    expect(err.code).toBe("OFFLINE");
    expect(err).toBeInstanceOf(Error);
  });
});
