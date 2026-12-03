import { describe, expect, it, vi } from "vitest";
import {
  detectVrHeadsetLabel,
  hitTestSpatialButtons,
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
});
