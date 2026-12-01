"use client";

/**
 * SkyPremiumIcons — Bespoke Swiss-Horology & Precision Observatory Vector Icon Suite.
 *
 * Replaces generic utility icons across Sky Map (dock, Layers & Optics drawer,
 * live lunar phase indicator, Gyro astrolabe, and celestial search/location pills)
 * with domain-authentic astronomical glyphs drawn on a crisp 24×24 coordinate grid.
 */

import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & {
  className?: string;
};

/** Precision Gyroscope Astrolabe — concentric gimbal ring with cardinal fiducials & true-north pointer */
export function GyroAstrolabeIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="12" r="8.5" strokeOpacity={0.85} />
      <ellipse cx="12" cy="12" rx="8.5" ry="3.4" transform="rotate(-32 12 12)" strokeOpacity={0.55} />
      <path d="M12 2.2V4.5M12 19.5V21.8M2.2 12H4.5M19.5 12H21.8" strokeWidth={1.35} />
      <polygon points="12,6.4 13.7,12 12,17.6 10.3,12" fill="currentColor" fillOpacity={0.22} stroke="currentColor" strokeWidth={1.2} />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Stacked Optical Lenses / Celestial Layers Aperture */
export function SkyLayersOpticsIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="M12 3.2L20.5 7.8L12 12.4L3.5 7.8L12 3.2Z" fill="currentColor" fillOpacity={0.14} />
      <path d="M4.2 12.2L12 16.4L19.8 12.2" strokeOpacity={0.85} />
      <path d="M5.4 16.3L12 19.9L18.6 16.3" strokeOpacity={0.55} />
      <circle cx="12" cy="7.8" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Live Real-Time Lunar Phase Icon — renders exact lit geometry from phaseDeg (0=New, 180=Full) */
export function LiveMoonPhaseIcon({
  phaseDeg = 120,
  className = "h-4 w-4",
}: {
  phaseDeg?: number;
  className?: string;
}) {
  const rad = ((phaseDeg % 360) * Math.PI) / 180;
  const r = 8.4;
  const cx = 12;
  const cy = 12;
  const rx = Math.abs(Math.cos(rad)) * r;
  const isWaxing = phaseDeg <= 180;
  const isGibbous = phaseDeg > 90 && phaseDeg < 270;

  let litPath: string;
  if (phaseDeg < 4 || phaseDeg > 356) {
    litPath = "";
  } else if (Math.abs(phaseDeg - 180) < 4) {
    litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r} Z`;
  } else {
    const outerSweep = isWaxing ? 1 : 0;
    const innerSweep = isWaxing ? (isGibbous ? 1 : 0) : isGibbous ? 0 : 1;
    litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 ${outerSweep} ${cx} ${cy + r} A ${rx.toFixed(2)} ${r} 0 0 ${innerSweep} ${cx} ${cy - r} Z`;
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx={cx} cy={cy} r={r} fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} strokeOpacity={0.65} />
      {litPath && <path d={litPath} fill="currentColor" fillOpacity={0.92} />}
    </svg>
  );
}

/** Horological Sidereal Chronometer Dial */
export function CelestialChronoIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="12.5" r="8.2" />
      <path d="M9.8 2.2H14.2M12 2.2V4.3" strokeWidth={1.4} />
      <path d="M12 6.3V7.3M12 17.7V18.7M5.8 12.5H6.8M17.2 12.5H18.2" strokeOpacity={0.5} strokeWidth={1.2} />
      <path d="M12 8.2V12.5L15.1 14.3" strokeWidth={1.55} />
      <circle cx="12" cy="12.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Dark-Adapted Night Vision Observatory Eyepiece */
export function NightVisionApertureIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="M2.6 12C4.9 7.8 8.2 5.8 12 5.8C15.8 5.8 19.1 7.8 21.4 12C19.1 16.2 15.8 18.2 12 18.2C8.2 18.2 4.9 16.2 2.6 12Z" />
      <circle cx="12" cy="12" r="3.4" fill="currentColor" fillOpacity={0.18} />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
      <path d="M12 3.2V4.4M12 19.6V20.8" strokeOpacity={0.5} strokeWidth={1.2} />
    </svg>
  );
}

/** Constellation Asterism Lines & Star Nodes */
export function ConstellationLinesIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="M4.5 16.5L9.2 11.4L14.6 13.6L19.4 6.2M9.2 11.4L7.2 5.8" strokeOpacity={0.78} />
      <circle cx="4.5" cy="16.5" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="9.2" cy="11.4" r="1.85" fill="currentColor" stroke="none" />
      <circle cx="14.6" cy="13.6" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19.4" cy="6.2" r="2.0" fill="currentColor" stroke="none" />
      <circle cx="7.2" cy="5.8" r="1.35" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Bayer Astronomical Star Designation Glyph ("α★") */
export function StarLabelsIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="M13.5 9.2C12.3 13.6 9.8 16.6 7.4 16.6C5.6 16.6 4.5 15.2 4.5 13.1C4.5 10.6 6.2 8.7 8.4 8.7C10.5 8.7 11.3 10.8 12.1 13.8C12.6 15.6 13.3 16.6 14.5 16.6" />
      <path d="M18.2 5.2L18.9 7.3L21 8L18.9 8.7L18.2 10.8L17.5 8.7L15.4 8L17.5 7.3L18.2 5.2Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Classical Celestial Atlas / Mythological Artwork Medallion */
export function MythologyArtIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="M12 3L14.2 9.4L21 12L14.2 14.6L12 21L9.8 14.6L3 12L9.8 9.4L12 3Z" fill="currentColor" fillOpacity={0.14} />
      <circle cx="12" cy="12" r="5.4" strokeDasharray="2 2.4" strokeOpacity={0.6} />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Spiral Milky Way Galactic Disk */
export function MilkyWayGalaxyIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="M12 12C15.2 10.5 18.6 10.8 20.5 13.2C18.2 15.4 14.4 16.4 10.4 15.2" />
      <path d="M12 12C8.8 13.5 5.4 13.2 3.5 10.8C5.8 8.6 9.6 7.6 13.6 8.8" />
      <ellipse cx="12" cy="12" rx="4.6" ry="2.1" transform="rotate(-24 12 12)" fill="currentColor" fillOpacity={0.22} stroke="none" />
      <circle cx="12" cy="12" r="1.65" fill="currentColor" stroke="none" />
      <circle cx="6.2" cy="6.4" r="0.85" fill="currentColor" stroke="none" />
      <circle cx="18.2" cy="17.6" r="0.85" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Planetary Limb & Rayleigh Atmospheric Twilight Scattering */
export function AtmosphereRayleighIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="M3.2 17.8C5.8 14.4 8.8 13 12 13C15.2 13 18.2 14.4 20.8 17.8" strokeWidth={1.6} />
      <path d="M4.8 14.4C7 11.4 9.4 10.2 12 10.2C14.6 10.2 17 11.4 19.2 14.4" strokeOpacity={0.5} strokeDasharray="2.2 2" />
      <circle cx="12" cy="6.6" r="2" fill="currentColor" fillOpacity={0.25} />
      <path d="M12 2.4V3.5M7.4 4.6L8.3 5.4M16.6 4.6L15.7 5.4" strokeWidth={1.25} strokeOpacity={0.75} />
    </svg>
  );
}

/** Observatory Dome Silhouette on Mountain Horizon */
export function HorizonLandscapeIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="M2.5 18.5L7.6 12.6L11.2 16.2L15.4 10.8L21.5 18.5H2.5Z" fill="currentColor" fillOpacity={0.14} />
      <path d="M12.6 10.5A2.8 2.8 0 0 1 18.2 10.5" strokeOpacity={0.85} />
      <path d="M16.4 8.4L18.4 6.2" strokeWidth={1.3} />
    </svg>
  );
}

/** Zenithal Azimuth / Altitude Coordinate Dome */
export function AzimuthGridIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="12" r="8.6" />
      <circle cx="12" cy="12" r="4.6" strokeOpacity={0.6} />
      <path d="M12 3.4V20.6M3.4 12H20.6" strokeOpacity={0.75} />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Inclined 23.4° Equatorial Celestial Sphere & Ecliptic */
export function EquatorialGridIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="12" r="8.6" />
      <ellipse cx="12" cy="12" rx="8.6" ry="3.2" transform="rotate(-23.4 12 12)" />
      <ellipse cx="12" cy="12" rx="3.4" ry="8.6" transform="rotate(-23.4 12 12)" strokeOpacity={0.5} />
      <path d="M15.4 4.1L8.6 19.9" strokeOpacity={0.7} />
    </svg>
  );
}

/** Ringed Saturn & Planetary Orbit */
export function SolarPlanetsIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="12" r="4.8" fill="currentColor" fillOpacity={0.18} />
      <ellipse cx="12" cy="12" rx="10" ry="3.2" transform="rotate(-26 12 12)" />
      <circle cx="18.2" cy="6.2" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Deep-Sky Messier Nebula & Star Cluster */
export function DeepSkyNebulaIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <ellipse cx="12" cy="12" rx="8.2" ry="4.4" transform="rotate(-35 12 12)" strokeOpacity={0.75} fill="currentColor" fillOpacity={0.12} />
      <ellipse cx="12" cy="12" rx="4.4" ry="8.2" transform="rotate(-35 12 12)" strokeOpacity={0.45} />
      <path d="M12 7.6V16.4M7.6 12H16.4" strokeWidth={1.25} />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Precision Orbital Spacecraft with Twin Solar Arrays */
export function OrbitalSatelliteIcon({ className = "h-4 w-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <rect x="9.8" y="9.8" width="4.4" height="4.4" rx="1" transform="rotate(-45 12 12)" fill="currentColor" fillOpacity={0.25} />
      <path d="M4.2 8.2L7.4 5L10.2 7.8L7 11L4.2 8.2Z" fill="currentColor" fillOpacity={0.12} />
      <path d="M13.8 16.2L17 13L19.8 15.8L16.6 19L13.8 16.2Z" fill="currentColor" fillOpacity={0.12} />
      <path d="M14.2 9.8L16.2 7.8M17.2 6.8A3.2 3.2 0 0 1 19.6 9.2" strokeOpacity={0.75} />
    </svg>
  );
}

/** Precision Telescope Finder Reticle (Search) */
export function CelestialSearchIcon({ className = "h-3.5 w-3.5", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.55}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="M15.8 15.8L20.4 20.4" strokeWidth={1.8} />
      <path d="M10.8 7.5V9.1M10.8 12.5V14.1M7.5 10.8H9.1M12.5 10.8H14.1" strokeOpacity={0.7} strokeWidth={1.25} />
    </svg>
  );
}

/** Geodetic Meridian Observer Location Pin */
export function ObserverPinIcon({ className = "h-3.5 w-3.5", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="M12 21C12 21 18.2 15.1 18.2 10.1A6.2 6.2 0 1 0 5.8 10.1C5.8 15.1 12 21 12 21Z" fill="currentColor" fillOpacity={0.14} />
      <circle cx="12" cy="10.1" r="2.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Glowing Pure-White Long-Tail Comet PNG Icon (Zero SVG) */
export function CometOrbitIcon({
  className = "h-5 w-5",
}: {
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/textures/comet-icon.png"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`${className} object-contain drop-shadow-[0_0_6px_rgba(255,255,255,0.65)]`}
    />
  );
}

/** Glowing Pure-White 3-Streak Meteor Shower PNG Icon (Zero SVG) */
export function MeteorShowerIcon({
  className = "h-5 w-5",
}: {
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/textures/meteor-icon.png"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`${className} object-contain drop-shadow-[0_0_6px_rgba(255,255,255,0.72)]`}
    />
  );
}
