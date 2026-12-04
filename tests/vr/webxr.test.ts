import { describe, expect, it, vi } from "vitest";
import {
  detectVrHeadsetLabel,
  hitTestSpatialButtons,
  mobiusUnzoomUnitVec,
  mobiusZoomUnitVec,
  probeImmersiveVrSupport,
  type SpatialButtonRect,
} from "@/lib/vr/webxr";

describe("WebXR capability & spatial hit-testing", () => {
  it("returns false when navigator.xr is absent", async () => {
    await expect(probeImmersiveVrSupport({})).resolves.toBe(false);
    await expect(probeImmersiveVrSupport(null)).resolves.toBe(false);
  });

  it("delegates truthfully to navigator.xr.isSessionSupported('immersive-vr')", async () => {
    const isSessionSupported = vi.fn().mockResolvedValue(true);
    await expect(
      probeImmersiveVrSupport({ xr: { isSessionSupported } }),
    ).resolves.toBe(true);
    expect(isSessionSupported).toHaveBeenCalledWith("immersive-vr");
  });

  it("handles rejected isSessionSupported gracefully without throwing", async () => {
    const isSessionSupported = vi.fn().mockRejectedValue(new Error("SecurityError"));
    await expect(
      probeImmersiveVrSupport({ xr: { isSessionSupported } }),
    ).resolves.toBe(false);
  });

  it("identifies Meta Quest & XR headset families cleanly from User-Agent", () => {
    expect(detectVrHeadsetLabel("Mozilla/5.0 (X11; Linux x86_64; Quest 3) OculusBrowser/34.0")).toBe(
      "Meta Quest 3",
    );
    expect(detectVrHeadsetLabel("Mozilla/5.0 (Android 12; Quest 3S) OculusBrowser/35.0")).toBe(
      "Meta Quest 3S",
    );
    expect(detectVrHeadsetLabel("Mozilla/5.0 (Linux; Android 10; Quest 2) OculusBrowser/30.0")).toBe(
      "Meta Quest 2",
    );
    expect(detectVrHeadsetLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X)")).toBeNull();
  });

  it("converts Three.js bottom-left UV to Canvas top-left hit-testing accurately", () => {
    const buttons: SpatialButtonRect[] = [
      { id: "top-left", label: "Lines", u0: 0.05, v0: 0.1, u1: 0.25, v1: 0.3 },
      { id: "bottom-right", label: "Exit VR", u0: 0.75, v0: 0.75, u1: 0.95, v1: 0.95 },
    ];

    // uvY = 0.8 => v = 0.2 (inside top-left button)
    expect(hitTestSpatialButtons(0.15, 0.8, buttons)?.id).toBe("top-left");
    // uvY = 0.15 => v = 0.85 (inside bottom-right button)
    expect(hitTestSpatialButtons(0.85, 0.15, buttons)?.id).toBe("bottom-right");
    // Center dead-zone
    expect(hitTestSpatialButtons(0.5, 0.5, buttons)).toBeNull();
    // Invalid NaN guard
    expect(hitTestSpatialButtons(Number.NaN, 0.5, buttons)).toBeNull();
  });

  it("performs exact unit-preserving conformal Möbius sky zoom and inverse roundtrip", () => {
    const anchor = { x: 0, y: 0.6, z: 0.8 }; // unit vector
    // Test vector ~5° away from anchor
    const theta = (5 * Math.PI) / 180;
    const sample = {
      x: Math.sin(theta),
      y: Math.cos(theta) * anchor.y,
      z: Math.cos(theta) * anchor.z,
    };

    // Identity at zoom = 1
    const id = mobiusZoomUnitVec(sample.x, sample.y, sample.z, anchor.x, anchor.y, anchor.z, 1);
    expect(id.x).toBeCloseTo(sample.x, 12);
    expect(id.y).toBeCloseTo(sample.y, 12);
    expect(id.z).toBeCloseTo(sample.z, 12);
    expect(id.scale).toBe(1);

    // 4× conformal magnification preserves unit norm and magnifies angular separation ~4× near center
    const zoomed = mobiusZoomUnitVec(sample.x, sample.y, sample.z, anchor.x, anchor.y, anchor.z, 4);
    const norm = Math.hypot(zoomed.x, zoomed.y, zoomed.z);
    expect(norm).toBeCloseTo(1, 12);

    const newTheta = Math.acos(
      Math.max(-1, Math.min(1, zoomed.x * anchor.x + zoomed.y * anchor.y + zoomed.z * anchor.z)),
    );
    expect(Math.tan(newTheta / 2)).toBeCloseTo(4 * Math.tan(theta / 2), 10);
    expect(zoomed.scale).toBeGreaterThan(3.8);

    // Exact inverse roundtrip recovers original sky direction to < 1e-11
    const back = mobiusUnzoomUnitVec(zoomed.x, zoomed.y, zoomed.z, anchor.x, anchor.y, anchor.z, 4);
    expect(back.x).toBeCloseTo(sample.x, 11);
    expect(back.y).toBeCloseTo(sample.y, 11);
    expect(back.z).toBeCloseTo(sample.z, 11);
  });
});
