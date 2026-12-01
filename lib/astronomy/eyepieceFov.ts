/**
 * Optical Telescope Eyepiece, Binocular & Camera Sensor FOV Calculator
 *
 * Computes true angular framing dimensions for authentic astronomical optics
 * overlaid proportionally onto the Sky Dome camera projection.
 */

export interface EyepieceOpticalPreset {
  id: string;
  label: string;
  shortLabel: string;
  shape: "circle" | "rect";
  /** True Field of View width in degrees */
  fovWidthDeg: number;
  /** True Field of View height in degrees (equals fovWidthDeg for circular eyepieces) */
  fovHeightDeg: number;
  /** Recommended Sky Dome camera zoom FOV when clicking "Match FOV" */
  recommendedCameraFovDeg: number;
  specLabel: string;
}

export const EYEPIECE_OPTICAL_PRESETS: readonly EyepieceOpticalPreset[] = [
  {
    id: "none",
    label: "Naked Eye (No Reticle)",
    shortLabel: "Off",
    shape: "circle",
    fovWidthDeg: 0,
    fovHeightDeg: 0,
    recommendedCameraFovDeg: 56,
    specLabel: "Wide sky",
  },
  {
    id: "bino-10x50",
    label: "10×50 Binoculars",
    shortLabel: "10×50",
    shape: "circle",
    fovWidthDeg: 6.5,
    fovHeightDeg: 6.5,
    recommendedCameraFovDeg: 14,
    specLabel: "6.5° TFOV · Wide clusters & Moon",
  },
  {
    id: "apsc-200mm",
    label: "DSLR 200mm f/2.8 Lens",
    shortLabel: "200mm",
    shape: "rect",
    fovWidthDeg: 6.74,
    fovHeightDeg: 4.51,
    recommendedCameraFovDeg: 12,
    specLabel: "6.7° × 4.5° · Andromeda / Orion belt",
  },
  {
    id: "refractor-80-25mm",
    label: "80mm f/6 ED + 25mm Plössl",
    shortLabel: "80/25mm",
    shape: "circle",
    fovWidthDeg: 2.71,
    fovHeightDeg: 2.71,
    recommendedCameraFovDeg: 5.5,
    specLabel: "19× · 2.71° · Moon + Pleiades",
  },
  {
    id: "sct-200-25mm",
    label: '8" f/10 SCT + 25mm Plössl',
    shortLabel: "200/25mm",
    shape: "circle",
    fovWidthDeg: 0.65,
    fovHeightDeg: 0.65,
    recommendedCameraFovDeg: 1.6,
    specLabel: "81× · 0.65° · Full Moon disk & Galileans",
  },
  {
    id: "sct-200-10mm",
    label: '8" f/10 SCT + 10mm Eyepiece',
    shortLabel: "200/10mm",
    shape: "circle",
    fovWidthDeg: 0.36,
    fovHeightDeg: 0.36,
    recommendedCameraFovDeg: 0.9,
    specLabel: "203× · 0.36° · Jupiter bands & Saturn rings",
  },
] as const;

/**
 * Computes true rectilinear camera sensor FOV from focal length (mm) and sensor dimension (mm):
 *   FOV = 2 * atan(sensorMm / (2 * focalLengthMm))
 */
export function computeOpticalSensorFovDeg(sensorMm: number, focalLengthMm: number): number {
  if (sensorMm <= 0 || focalLengthMm <= 0) return 0;
  return (2 * Math.atan(sensorMm / (2 * focalLengthMm)) * 180) / Math.PI;
}

/**
 * Projects an angular diameter (degrees) onto pixel diameter for a PerspectiveCamera
 * whose vertical FOV is `cameraFovDeg` and viewport height is `viewportHeightPx`.
 */
export function projectAngularSpanPx(
  spanDeg: number,
  cameraFovDeg: number,
  viewportHeightPx: number,
): number {
  if (spanDeg <= 0 || cameraFovDeg <= 0 || viewportHeightPx <= 0) return 0;
  const tanHalfCam = Math.tan(((cameraFovDeg * 0.5) * Math.PI) / 180);
  const tanHalfSpan = Math.tan(((spanDeg * 0.5) * Math.PI) / 180);
  return (tanHalfSpan / Math.max(1e-6, tanHalfCam)) * viewportHeightPx;
}
