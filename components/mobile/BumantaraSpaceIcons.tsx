"use client";

/**
 * BumantaraSpaceIcons — Unified Bespoke NASA / Aerospace Observatory Vector Icon Suite.
 *
 * Designed on a crisp 24×24 coordinate grid matching `SkyPremiumIcons.tsx`
 * (Swiss-horology hairlines, precision fiducials, duotone telemetry fills) so
 * Home, Settings, Sky Map, and Solar System contain 0% generic/native utility icons.
 */

import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & {
  className?: string;
};

const BASE_STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.45,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** Orbital Calibration Reticle — aerospace replacement for generic Settings gear */
export function OrbitalSettingsIcon({ className = "h-4.5 w-4.5", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      {/* Outer segmented orbital calibration ring */}
      <circle cx="12" cy="12" r="8.8" strokeDasharray="7.5 3.6" strokeOpacity={0.82} />
      {/* Tilted elliptical gimbal trace */}
      <ellipse
        cx="12"
        cy="12"
        rx="8.6"
        ry="3.5"
        transform="rotate(-35 12 12)"
        strokeWidth={1.15}
        strokeOpacity={0.5}
      />
      {/* 4 cardinal calibration ticks */}
      <path d="M12 1.8V4.1M12 19.9V22.2M1.8 12H4.1M19.9 12H22.2" strokeWidth={1.3} />
      {/* Chamfered octagonal telemetry core */}
      <polygon
        points="10.2,8.4 13.8,8.4 15.6,10.2 15.6,13.8 13.8,15.6 10.2,15.6 8.4,13.8 8.4,10.2"
        fill="currentColor"
        fillOpacity={0.16}
        strokeWidth={1.35}
      />
      <circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none" />
      {/* Orbital calibration satellite node */}
      <circle cx="18.3" cy="7.4" r="1.35" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Precision Aerospace Back Vector — replaces generic ArrowLeft */
export function TelemetryBackIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M10.8 6.2L5 12L10.8 17.8" strokeWidth={1.6} />
      <path d="M5.6 12H18.4" strokeWidth={1.45} />
      <path d="M19.5 9.2V14.8" strokeWidth={1.25} strokeOpacity={0.55} />
    </svg>
  );
}

/** Crosshair Release Close — replaces generic X */
export function ReticleCloseIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5" strokeWidth={1.55} />
      <path d="M4.2 8.2V5.4L5.4 4.2H8.2M15.8 4.2H18.6L19.8 5.4V8.2M19.8 15.8V18.6L18.6 19.8H15.8M8.2 19.8H5.4L4.2 18.6V15.8" strokeWidth={1.1} strokeOpacity={0.45} />
    </svg>
  );
}

/** Telescopic Optical Aperture Zoom In — replaces generic magnifying glass */
export function OpticalZoomInIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="7.2" fill="currentColor" fillOpacity={0.08} strokeOpacity={0.85} />
      <path d="M3.5 8.5V5.5L5.5 3.5H8.5M15.5 3.5H18.5L20.5 5.5V8.5M20.5 15.5V18.5L18.5 20.5H15.5M8.5 20.5H5.5L3.5 18.5V15.5" strokeWidth={1.25} strokeOpacity={0.65} />
      <path d="M12 8.8V15.2M8.8 12H15.2" strokeWidth={1.65} />
    </svg>
  );
}

/** Telescopic Optical Aperture Zoom Out — replaces generic magnifying glass */
export function OpticalZoomOutIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="7.2" fill="currentColor" fillOpacity={0.08} strokeOpacity={0.85} />
      <path d="M3.5 8.5V5.5L5.5 3.5H8.5M15.5 3.5H18.5L20.5 5.5V8.5M20.5 15.5V18.5L18.5 20.5H15.5M8.5 20.5H5.5L3.5 18.5V15.5" strokeWidth={1.25} strokeOpacity={0.65} />
      <path d="M8.8 12H15.2" strokeWidth={1.65} />
    </svg>
  );
}

/** Chrono-Drive Thrust Play */
export function ChronoPlayIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon
        points="7.2,5.2 19.2,12 7.2,18.8 9.2,12"
        fill="currentColor"
        fillOpacity={0.28}
        strokeWidth={1.5}
      />
      <path d="M4.8 8.2V15.8" strokeWidth={1.3} strokeOpacity={0.55} />
    </svg>
  );
}

/** Twin Telemetry Throttle Pause */
export function ChronoPauseIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon points="7,5.5 10.2,5.5 10.2,18.5 7,18.5 6,17.5 6,6.5" fill="currentColor" fillOpacity={0.28} strokeWidth={1.4} />
      <polygon points="13.8,5.5 17,5.5 18,6.5 18,17.5 17,18.5 13.8,18.5" fill="currentColor" fillOpacity={0.28} strokeWidth={1.4} />
    </svg>
  );
}

/** Orbital Chrono Rewind */
export function ChronoRewindIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon points="12.2,6.2 4.8,12 12.2,17.8 10.6,12" fill="currentColor" fillOpacity={0.22} strokeWidth={1.4} />
      <polygon points="19.2,6.2 12.2,12 19.2,17.8 17.6,12" fill="currentColor" fillOpacity={0.14} strokeWidth={1.4} />
    </svg>
  );
}

/** Orbital Chrono Fast-Forward */
export function ChronoFastForwardIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon points="4.8,6.2 11.8,12 4.8,17.8 6.4,12" fill="currentColor" fillOpacity={0.14} strokeWidth={1.4} />
      <polygon points="11.8,6.2 19.2,12 11.8,17.8 13.4,12" fill="currentColor" fillOpacity={0.22} strokeWidth={1.4} />
    </svg>
  );
}

/** Orbital Epoch / Camera Return — replaces generic RotateCcw */
export function EpochResetIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M5.2 9.4A7.8 7.8 0 1 1 6.4 17.5" strokeWidth={1.5} />
      <path d="M4.2 5.4V9.8H8.6" strokeWidth={1.5} />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <path d="M12 7.8V9.2M12 14.8V16.2M7.8 12H9.2M14.8 12H16.2" strokeWidth={1.15} strokeOpacity={0.55} />
    </svg>
  );
}

/** Orbital Epoch Date Plate — replaces generic Calendar */
export function EpochCalendarIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon
        points="5.5,5.2 18.5,5.2 20.5,7.2 20.5,18.5 18.5,20.5 5.5,20.5 3.5,18.5 3.5,7.2"
        fill="currentColor"
        fillOpacity={0.1}
      />
      <path d="M3.5 9.6H20.5" strokeOpacity={0.75} />
      <path d="M8.2 3.2V6.4M15.8 3.2V6.4" strokeWidth={1.55} />
      <circle cx="9.2" cy="13.8" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="14.8" cy="13.8" r="1.15" fill="currentColor" stroke="none" opacity={0.65} />
      <path d="M8.2 17.2H15.8" strokeWidth={1.2} strokeOpacity={0.55} />
    </svg>
  );
}

/** Precision Solar Corona Beacon — replaces generic Sun / SunMedium */
export function SolarCoronaIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="4.2" fill="currentColor" fillOpacity={0.22} />
      <circle cx="12" cy="12" r="6.8" strokeDasharray="2.2 2.4" strokeWidth={1.1} strokeOpacity={0.55} />
      <path d="M12 2.2V4.8M12 19.2V21.8M2.2 12H4.8M19.2 12H21.8" strokeWidth={1.5} />
      <path d="M5.4 5.4L7.1 7.1M16.9 16.9L18.6 18.6M18.6 5.4L16.9 7.1M7.1 16.9L5.4 18.6" strokeWidth={1.25} strokeOpacity={0.75} />
    </svg>
  );
}

/** Telescope Visor Shutter (Hide HUD) — replaces generic EyeOff */
export function VisorHideHudIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M3.2 12L6.8 7.6H17.2L20.8 12L17.2 16.4H6.8L3.2 12Z" fill="currentColor" fillOpacity={0.08} strokeOpacity={0.8} />
      <circle cx="12" cy="12" r="2.7" strokeOpacity={0.7} />
      <path d="M4.5 19.5L19.5 4.5" strokeWidth={1.65} />
    </svg>
  );
}

/** Telescope Visor Aperture Open (Restore HUD) — replaces generic Eye */
export function VisorShowHudIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M2.8 12L6.6 7.4H17.4L21.2 12L17.4 16.6H6.6L2.8 12Z" fill="currentColor" fillOpacity={0.14} />
      <circle cx="12" cy="12" r="3.1" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <path d="M12 4.2V5.6M12 18.4V19.8" strokeWidth={1.2} strokeOpacity={0.6} />
    </svg>
  );
}

/** Elliptical VSOP87 Orbit Trajectory — replaces generic Orbit */
export function OrbitTrajectoryIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <ellipse cx="12" cy="12" rx="9.4" ry="4.6" transform="rotate(-26 12 12)" strokeOpacity={0.85} />
      <circle cx="12" cy="12" r="2.5" fill="currentColor" fillOpacity={0.28} />
      <circle cx="18.8" cy="8.4" r="1.75" fill="currentColor" stroke="none" />
      <circle cx="5.4" cy="15.2" r="1.05" fill="currentColor" stroke="none" opacity={0.55} />
    </svg>
  );
}

/** Telemetry Callout Marker — replaces generic Tag */
export function CelestialTagIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <circle cx="5.2" cy="17.8" r="1.6" fill="currentColor" stroke="none" />
      <path d="M6.4 16.6L10.2 12.8" strokeWidth={1.35} />
      <polygon
        points="10.2,6.5 19.6,6.5 21,7.9 21,12.6 19.6,14 10.2,14 8.8,12.6 8.8,7.9"
        fill="currentColor"
        fillOpacity={0.14}
      />
      <path d="M12 10.2H17.8" strokeWidth={1.35} />
    </svg>
  );
}

/** Planetary System Bodies Drawer Icon */
export function CelestialBodiesIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="2.6" fill="currentColor" fillOpacity={0.32} />
      <circle cx="12" cy="12" r="6.2" strokeOpacity={0.55} strokeDasharray="3 2.5" />
      <circle cx="12" cy="12" r="9.6" strokeOpacity={0.75} />
      <circle cx="16.4" cy="7.6" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="6.2" cy="17.8" r="1.8" fill="currentColor" stroke="none" />
      <circle cx="19.6" cy="15.8" r="1.2" fill="currentColor" stroke="none" opacity={0.75} />
    </svg>
  );
}

/** Flight Manual / Controls Guide Reticle — replaces generic HelpCircle */
export function FlightGuideIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon
        points="8.2,3.2 15.8,3.2 20.8,8.2 20.8,15.8 15.8,20.8 8.2,20.8 3.2,15.8 3.2,8.2"
        fill="currentColor"
        fillOpacity={0.1}
      />
      <path d="M9.6 9.3a2.4 2.4 0 1 1 3.7 2c-.8.5-1.3 1-1.3 2" strokeWidth={1.5} />
      <circle cx="12" cy="16.4" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Aerospace Hazard Beacon — replaces generic AlertTriangle */
export function TelemetryAlertIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon
        points="12,3.2 21,19.4 19.6,20.6 4.4,20.6 3,19.4"
        fill="currentColor"
        fillOpacity={0.15}
      />
      <path d="M12 9.4V14.2" strokeWidth={1.65} />
      <circle cx="12" cy="17.2" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

// ── Settings Modal Space-Themed Icons ────────────────────────────────────────

/** Avionics Telemetry Console Faders — replaces SlidersHorizontal */
export function AvionicsSlidersIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M3.5 7.5H20.5M3.5 16.5H20.5" strokeOpacity={0.55} />
      <polygon points="9,4.8 11.7,7.5 9,10.2 6.3,7.5" fill="currentColor" fillOpacity={0.24} />
      <polygon points="15.5,13.8 18.2,16.5 15.5,19.2 12.8,16.5" fill="currentColor" fillOpacity={0.24} />
    </svg>
  );
}

/** Hexagonal Mission Patch Crest — replaces Award */
export function MissionPatchIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon
        points="12,2.6 19.6,6.8 19.6,15.6 12,21.2 4.4,15.6 4.4,6.8"
        fill="currentColor"
        fillOpacity={0.12}
      />
      <path d="M12 6.6L13.3 10.3L17 11.6L13.3 12.9L12 16.6L10.7 12.9L7 11.6L10.7 10.3L12 6.6Z" fill="currentColor" fillOpacity={0.3} strokeWidth={1.2} />
    </svg>
  );
}

/** Star-Catalog Orbital Vault — replaces Database */
export function StarCatalogVaultIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon points="12,3.2 20,7 12,10.8 4,7" fill="currentColor" fillOpacity={0.18} />
      <path d="M4 11.8L12 15.6L20 11.8" strokeOpacity={0.85} />
      <path d="M4 16.6L12 20.4L20 16.6" strokeOpacity={0.6} />
      <circle cx="12" cy="7" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Astrometric Observatory Info Beacon — replaces Info */
export function ObservatoryBeaconIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon
        points="8.2,3.2 15.8,3.2 20.8,8.2 20.8,15.8 15.8,20.8 8.2,20.8 3.2,15.8 3.2,8.2"
        fill="currentColor"
        fillOpacity={0.1}
      />
      <circle cx="12" cy="8.2" r="1.15" fill="currentColor" stroke="none" />
      <path d="M12 11.2V16.6M10.4 16.6H13.6" strokeWidth={1.55} />
    </svg>
  );
}

/** Pulsar Harmonic Acoustic Wave — replaces Music */
export function PulsarHarmonicIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="2.2" fill="currentColor" fillOpacity={0.35} />
      <path d="M7.8 8.6A5.6 5.6 0 0 0 7.8 15.4M16.2 8.6A5.6 5.6 0 0 1 16.2 15.4" strokeWidth={1.45} />
      <path d="M4.8 6.2A9.2 9.2 0 0 0 4.8 17.8M19.2 6.2A9.2 9.2 0 0 1 19.2 17.8" strokeWidth={1.25} strokeOpacity={0.55} />
      <path d="M12 3.2V6.4M12 17.6V20.8" strokeWidth={1.25} strokeOpacity={0.7} />
    </svg>
  );
}

/** Telemetry Acoustic Emitter Active — replaces Volume2 */
export function TelemetryAudioOnIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon points="3.5,9.4 7.6,9.4 12.6,5.2 12.6,18.8 7.6,14.6 3.5,14.6" fill="currentColor" fillOpacity={0.18} />
      <path d="M15.8 9.1A4.4 4.4 0 0 1 15.8 14.9" strokeWidth={1.45} />
      <path d="M18.4 6.6A8 8 0 0 1 18.4 17.4" strokeWidth={1.25} strokeOpacity={0.6} />
    </svg>
  );
}

/** Telemetry Acoustic Emitter Muted — replaces VolumeX */
export function TelemetryAudioMuteIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon points="3.5,9.4 7.6,9.4 12.6,5.2 12.6,18.8 7.6,14.6 3.5,14.6" fill="currentColor" fillOpacity={0.1} />
      <path d="M16 9.5L20.5 14.5M20.5 9.5L16 14.5" strokeWidth={1.55} />
    </svg>
  );
}

/** Tactile Gyro-Impulse Wave — replaces Smartphone for Haptic Feedback */
export function GyroImpulseIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon points="9.2,4.5 14.8,4.5 16,5.7 16,18.3 14.8,19.5 9.2,19.5 8,18.3 8,5.7" fill="currentColor" fillOpacity={0.14} />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <path d="M5.2 8.2L3.5 10.2L5.2 12L3.5 13.8L5.2 15.8" strokeWidth={1.3} strokeOpacity={0.75} />
      <path d="M18.8 8.2L20.5 10.2L18.8 12L20.5 13.8L18.8 15.8" strokeWidth={1.3} strokeOpacity={0.75} />
    </svg>
  );
}

/** Astrometric Polar Starburst — replaces Sparkles */
export function StarburstIntroIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path
        d="M12 2.8L13.8 9.8L20.8 11.6L13.8 13.4L12 20.4L10.2 13.4L3.2 11.6L10.2 9.8L12 2.8Z"
        fill="currentColor"
        fillOpacity={0.22}
      />
      <circle cx="18.2" cy="5.8" r="1.05" fill="currentColor" stroke="none" opacity={0.8} />
      <circle cx="5.8" cy="17.8" r="0.9" fill="currentColor" stroke="none" opacity={0.55} />
    </svg>
  );
}

/** Cryo-Telemetry Data Core — replaces HardDrive */
export function OrbitalStorageCoreIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon points="5.2,4.5 18.8,4.5 20.8,6.5 20.8,17.5 18.8,19.5 5.2,19.5 3.2,17.5 3.2,6.5" fill="currentColor" fillOpacity={0.1} />
      <path d="M3.5 13.5H20.5" strokeOpacity={0.7} />
      <circle cx="7.4" cy="16.5" r="1.1" fill="currentColor" stroke="none" />
      <path d="M11.2 16.5H17.2M7.2 8.8H16.8" strokeWidth={1.35} strokeOpacity={0.75} />
    </svg>
  );
}

/** Orbital Downlink Beam — replaces Download */
export function DownlinkBeamIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M12 3.8V14.8" strokeWidth={1.55} />
      <path d="M8.2 11.2L12 15.2L15.8 11.2" strokeWidth={1.55} />
      <path d="M4.5 16.8L6.5 19.2H17.5L19.5 16.8" strokeWidth={1.45} strokeOpacity={0.85} />
    </svg>
  );
}

/** Containment Core Purge — replaces Trash2 */
export function PurgeCoreIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M4.5 6.8H19.5M9.2 4.2H14.8" strokeWidth={1.45} />
      <polygon points="6.6,6.8 17.4,6.8 16.4,19.2 15.2,20.4 8.8,20.4 7.6,19.2" fill="currentColor" fillOpacity={0.12} />
      <path d="M10.2 10.6V16.4M13.8 10.6V16.4" strokeWidth={1.3} strokeOpacity={0.75} />
    </svg>
  );
}

/** Astronaut Commander Crest — replaces generic User */
export function CommanderCrestIcon({ className = "h-5 w-5", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <circle cx="12" cy="9.5" r="4.6" fill="currentColor" fillOpacity={0.14} />
      {/* Visor reflection */}
      <path d="M9.6 8.8C10.5 7.9 13.5 7.9 14.4 8.8C14.8 9.2 14.8 10.4 14.2 10.8C13.2 11.3 10.8 11.3 9.8 10.8C9.2 10.4 9.2 9.2 9.6 8.8Z" fill="currentColor" fillOpacity={0.28} strokeWidth={1.15} />
      <path d="M5 19.6L7.4 16.2H16.6L19 19.6" strokeWidth={1.45} />
      <circle cx="12" cy="18.2" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Orbital Defense Privacy Shield — replaces ShieldCheck */
export function PrivacyShieldIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon
        points="12,2.8 19.6,5.8 19.6,12.6 12,21 4.4,12.6 4.4,5.8"
        fill="currentColor"
        fillOpacity={0.14}
      />
      <path d="M8.8 11.8L11.1 14.1L15.4 9.4" strokeWidth={1.6} />
    </svg>
  );
}

// ── Additional Astrometry & Telemetry Icons (Sky Map Modals & Panels) ────────

/** Horizon Rise Vector — replaces generic Sunrise */
export function HorizonRiseIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M3 17.5H21" strokeOpacity={0.75} />
      <path d="M7.5 17.5A4.5 4.5 0 0 1 16.5 17.5" fill="currentColor" fillOpacity={0.18} />
      <path d="M12 10.5V4.5M9.2 7.3L12 4.5L14.8 7.3" strokeWidth={1.5} />
    </svg>
  );
}

/** Horizon Set Vector — replaces generic Sunset */
export function HorizonSetIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M3 17.5H21" strokeOpacity={0.75} />
      <path d="M7.5 17.5A4.5 4.5 0 0 1 16.5 17.5" fill="currentColor" fillOpacity={0.14} />
      <path d="M12 4.5V10.5M9.2 7.7L12 10.5L14.8 7.7" strokeWidth={1.5} />
    </svg>
  );
}

/** Meridian Culmination / Transit Vector — replaces generic ArrowUp */
export function MeridianTransitIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M12 18.5V5.5M7.5 10L12 5.5L16.5 10" strokeWidth={1.55} />
      <path d="M5.5 18.5H18.5" strokeWidth={1.2} strokeOpacity={0.5} />
    </svg>
  );
}

/** Astrometric Target Lock Reticle — replaces generic Crosshair / LocateFixed */
export function TargetReticleIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="7.2" strokeOpacity={0.8} />
      <path d="M12 2.2V6.2M12 17.8V21.8M2.2 12H6.2M17.8 12H21.8" strokeWidth={1.45} />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Telemetry Outbound Link — replaces generic ExternalLink */
export function ExternalBeamIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M14.2 4.5H19.5V9.8" strokeWidth={1.5} />
      <path d="M10.5 13.5L19.2 4.8" strokeWidth={1.5} />
      <path d="M17.5 13.8V18.2L16.2 19.5H5.8L4.5 18.2V7.8L5.8 6.5H10.2" strokeOpacity={0.75} />
    </svg>
  );
}

/** Astrometric Verified Tick — replaces generic Check */
export function VerifiedTickIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M5 12.6L9.8 17.4L19.2 7.2" strokeWidth={1.7} />
    </svg>
  );
}

/** Orbital Sync Spinner — replaces generic Loader2 */
export function OrbitalSpinnerIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="8.2" strokeOpacity={0.22} />
      <path d="M12 3.8A8.2 8.2 0 0 1 20.2 12" strokeWidth={1.7} />
      <circle cx="20.2" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Planetary Meridian Globe — replaces generic Globe2 */
export function PlanetaryGlobeIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="8.6" fill="currentColor" fillOpacity={0.08} />
      <ellipse cx="12" cy="12" rx="4.1" ry="8.6" strokeOpacity={0.75} />
      <path d="M3.6 12H20.4M5.4 7.8H18.6M5.4 16.2H18.6" strokeWidth={1.2} strokeOpacity={0.6} />
    </svg>
  );
}

/** Observatory Horizon Peak — replaces generic Mountain */
export function ElevationPeakIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <polygon points="3,18.5 9.6,7.2 14.2,14.2 16.8,10.6 21,18.5" fill="currentColor" fillOpacity={0.14} />
      <path d="M3 18.5H21" strokeWidth={1.3} strokeOpacity={0.65} />
    </svg>
  );
}

/** Lunar Crescent — replaces generic Moon */
export function LunarCrescentIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path
        d="M18.6 14.6A7.6 7.6 0 0 1 9.4 5.4A7.6 7.6 0 1 0 18.6 14.6Z"
        fill="currentColor"
        fillOpacity={0.2}
      />
    </svg>
  );
}

/** Viewport Orientation Switch — chamfered display frame with rotation vectors */
export function ScreenRotateIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path
        d="M9.2 4.6H13.6L15 6V18L13.6 19.4H9.2L7.8 18V6Z"
        fill="currentColor"
        fillOpacity={0.12}
      />
      <path d="M10.4 16.9H12.4" strokeWidth={1.3} strokeOpacity={0.7} />
      <path d="M17.6 6.2A7.4 7.4 0 0 1 19.8 12" strokeWidth={1.4} />
      <path d="M17.2 3.9L17.6 6.2L15.4 6.9" strokeWidth={1.4} />
      <path d="M6.4 17.8A7.4 7.4 0 0 1 4.2 12" strokeWidth={1.4} />
      <path d="M6.8 20.1L6.4 17.8L8.6 17.1" strokeWidth={1.4} />
    </svg>
  );
}

/** Observatory Refractor Scope — replaces generic Telescope */
export function ObservatoryTelescopeIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" {...BASE_STROKE} className={className} aria-hidden="true" {...props}>
      <path d="M4.2 11.4L17.4 5.2L19.6 9.8L6.4 16Z" fill="currentColor" fillOpacity={0.16} />
      <path d="M12 13.4L8.6 20.5M12 13.4L15.4 20.5M12 13.4V19.6" strokeWidth={1.4} />
    </svg>
  );
}
