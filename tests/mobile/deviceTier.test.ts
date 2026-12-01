import { describe, it, expect } from "vitest";
import { classifyDeviceTier } from "../../lib/mobile/deviceTier";

describe("deviceTier hardware capability classifier", () => {
  it("classifies flagship mobile & desktop GPUs as high with zero warning", () => {
    // Typical iPhone (Safari does not expose deviceMemory -> null/undefined)
    const iphone = classifyDeviceTier({
      maxTextureSize: 16384,
      hardwareConcurrency: 6,
      deviceMemoryGb: null,
      rendererString: "Apple GPU",
      isWebGL2: true,
      isTouchDevice: true,
    });
    expect(iphone.tier).toBe("high");
    expect(iphone.maxPixelRatio).toBe(2.0);
    expect(iphone.antialias).toBe(true);
    expect(iphone.advisoryWarning).toBeNull();

    // Flagship Android (8 GB RAM, Adreno 740)
    const androidFlagship = classifyDeviceTier({
      maxTextureSize: 16384,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
      rendererString: "Adreno (TM) 740",
      isWebGL2: true,
      isTouchDevice: true,
    });
    expect(androidFlagship.tier).toBe("high");
    expect(androidFlagship.advisoryWarning).toBeNull();
  });

  it("classifies 4 GB mid-range mobile devices as balanced without nagging warning", () => {
    const midRange = classifyDeviceTier({
      maxTextureSize: 8192,
      hardwareConcurrency: 8,
      deviceMemoryGb: 4,
      rendererString: "Mali-G68",
      isWebGL2: true,
      isTouchDevice: true,
    });
    expect(midRange.tier).toBe("balanced");
    expect(midRange.maxPixelRatio).toBe(1.5);
    expect(midRange.antialias).toBe(true);
    expect(midRange.advisoryWarning).toBeNull();
  });

  it("classifies low-memory, sub-4K GPU, or software renderers as lite with non-blocking advisory", () => {
    const lowRam = classifyDeviceTier({
      maxTextureSize: 4096,
      hardwareConcurrency: 4,
      deviceMemoryGb: 2,
      isWebGL2: true,
      isTouchDevice: true,
    });
    expect(lowRam.tier).toBe("lite");
    expect(lowRam.maxPixelRatio).toBe(1.0);
    expect(lowRam.antialias).toBe(false);
    expect(lowRam.advisoryWarning).toBeTruthy();

    const softGpu = classifyDeviceTier({
      maxTextureSize: 8192,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
      rendererString: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))",
      isWebGL2: true,
    });
    expect(softGpu.tier).toBe("lite");
    expect(softGpu.reason).toBe("software-renderer");
    expect(softGpu.advisoryWarning).toBeTruthy();

    const tinyTex = classifyDeviceTier({
      maxTextureSize: 2048,
      hardwareConcurrency: 4,
      isWebGL2: true,
    });
    expect(tinyTex.tier).toBe("lite");
    expect(tinyTex.reason).toBe("low-texture-limit");
  });
});
