"use client";

/**
 * SkyLocationModal — Precision Zoom-Pan Center-Reticle Observer Station Picker.
 *
 * Mobile-first UX solving small-screen marker dropping:
 *  - Fixed aerospace center crosshair reticle: drag Earth smoothly underneath (1-finger pan)
 *    and zoom 1×–10× (pinch-to-zoom, wheel, or +/− buttons) so your fingertip NEVER blocks
 *    the exact city, island, or mountain observatory you're aiming at.
 *  - Live 60fps crosshair coordinate HUD + explicit "Lock Pin Here" confirmation button
 *    (plus 1-tap expand to full-width map for maximum precision).
 *  - Right pane: live global Open-Meteo city search + scrollable Quick Observatories.
 *  - Offline altitude/horizon-dip telemetry bar + cross-platform reverse geocode & DEM lookup.
 */

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import SkyHudFrame from "./SkyHudFrame";
import {
  ReticleCloseIcon as X,
  TargetReticleIcon as LocateFixed,
  OrbitalSpinnerIcon as Loader2,
  ObservatoryTelescopeIcon as Telescope,
  PlanetaryGlobeIcon as Globe2,
  SolarCoronaIcon as Sun,
  LunarCrescentIcon as Moon,
  VerifiedTickIcon as Check,
  ElevationPeakIcon as Mountain,
  OpticalZoomInIcon,
  OpticalZoomOutIcon,
  EpochResetIcon,
} from "@/components/mobile/BumantaraSpaceIcons";
import {
  CelestialSearchIcon as Search,
  ObserverPinIcon as MapPin,
} from "./SkyPremiumIcons";
import {
  PRESET_CITIES,
  computeSunPosition,
  computeTerminatorCurve,
  formatObserverClock,
  type ObserverLocation,
} from "@/lib/astronomy/topocentricSky";
import {
  clampElevationMeters,
  computeElevationTelemetry,
} from "@/lib/astronomy/observerElevation";
import { apiFetch } from "@/lib/mobile/apiClient";
import {
  getCurrentPositionCrossPlatform,
  triggerLightHaptic,
} from "@/lib/mobile/nativeBridge";
import { Star } from "lucide-react";
import { useProEntitlement } from "@/components/subscription/ProEntitlementProvider";
import {
  isFavoriteLocation,
  readFavoriteLocations,
  toggleFavoriteLocation,
} from "@/lib/subscription/proEntitlement";

interface GeoSearchResult {
  id: number;
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
  elevation?: number;
  timezone?: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  location: ObserverLocation;
  observationDate: Date;
  onSelectLocation: (loc: ObserverLocation) => void;
}

const MIN_MAP_ZOOM = 1;
const MAX_MAP_ZOOM = 10;

function wrapLongitude(lon: number): number {
  let w = ((lon + 180) % 360 + 360) % 360 - 180;
  if (w === -180 && lon > 0) w = 180;
  return w;
}

function clampLatitude(lat: number): number {
  return Math.max(-85, Math.min(85, lat));
}

async function resolveDirectReverseGeocode(
  lat: number,
  lng: number,
): Promise<{
  name?: string;
  region?: string;
  country?: string;
  elevation?: number;
} | null> {
  try {
    const [geoRes, elevRes] = await Promise.allSettled([
      fetch(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&localityLanguage=en`,
      ),
      fetch(
        `https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}`,
      ),
    ]);

    let name: string | undefined;
    let region: string | undefined;
    let country: string | undefined;
    let elevation: number | undefined;

    if (geoRes.status === "fulfilled" && geoRes.value.ok) {
      const g = (await geoRes.value.json()) as {
        city?: string;
        locality?: string;
        principalSubdivision?: string;
        countryName?: string;
      };
      name = g.city || g.locality || g.principalSubdivision || undefined;
      region = g.principalSubdivision || undefined;
      country = g.countryName || undefined;
    }

    if (elevRes.status === "fulfilled" && elevRes.value.ok) {
      const e = (await elevRes.value.json()) as { elevation?: number[] };
      if (Array.isArray(e.elevation) && Number.isFinite(e.elevation[0])) {
        elevation = e.elevation[0];
      }
    }

    if (name || country || elevation !== undefined) {
      return { name, region, country, elevation };
    }
    return null;
  } catch {
    return null;
  }
}

export default function SkyLocationModal({
  isOpen,
  onClose,
  location,
  observationDate,
  onSelectLocation,
}: Props) {
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<GeoSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const { isMobileGated, requirePro } = useProEntitlement();
  const [favoriteLocations, setFavoriteLocations] = useState<ObserverLocation[]>(() =>
    readFavoriteLocations(),
  );
  const [gpsFallbackAllowed, setGpsFallbackAllowed] = useState(false);

  const [isLocating, setIsLocating] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [elevationDraft, setElevationDraft] = useState<string | null>(null);
  const [isMapExpanded, setIsMapExpanded] = useState(false);

  // Interactive zoom-pan viewport centered under the fixed aerospace reticle
  const [mapCenter, setMapCenter] = useState<{ lat: number; lon: number }>({
    lat: location.latitude,
    lon: location.longitude,
  });
  const [mapZoom, setMapZoom] = useState<number>(2.6);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapImgRef = useRef<HTMLImageElement | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStartRef = useRef<{
    x: number;
    y: number;
    lat: number;
    lon: number;
    moved: boolean;
  } | null>(null);
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);

  // Sync map crosshair smoothly to active observer location when modal opens
  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      setMapCenter({ lat: location.latitude, lon: location.longitude });
      setMapZoom(2.6);
      setIsMapExpanded(false);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, location.latitude, location.longitude]);

  const currentElevationMeters = Math.round(
    clampElevationMeters(location.elevationMeters ?? 0),
  );
  const elevTelemetry = useMemo(
    () => computeElevationTelemetry(currentElevationMeters),
    [currentElevationMeters],
  );

  // Preload Earth equirectangular map texture
  useEffect(() => {
    if (!isOpen || mapImgRef.current) return;
    const img = new window.Image();
    img.src = "/textures/planets/earth.jpg";
    img.onload = () => {
      mapImgRef.current = img;
      setIsMapLoaded(true);
    };
  }, [isOpen]);

  // Debounced live global city search (Open-Meteo Geocoding API)
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          trimmed,
        )}&count=8&language=en&format=json`;
        const res = await fetch(url, { signal: controller.signal });
        if (res.ok) {
          const data = (await res.json()) as { results?: GeoSearchResult[] };
          setSearchResults(data.results ?? []);
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setSearchResults([]);
        }
      } finally {
        setIsSearching(false);
      }
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const solarState = useMemo(
    () => computeSunPosition(observationDate, mapCenter.lat, mapCenter.lon),
    [observationDate, mapCenter.lat, mapCenter.lon],
  );

  const localClock = useMemo(
    () => formatObserverClock(observationDate, location, false),
    [observationDate, location],
  );

  const terminatorPoints = useMemo(
    () => computeTerminatorCurve(observationDate),
    [observationDate],
  );

  const isCrosshairMoved = useMemo(() => {
    const dLat = Math.abs(mapCenter.lat - location.latitude);
    const rawDLon = Math.abs(mapCenter.lon - location.longitude);
    const dLon = Math.min(rawDLon, 360 - rawDLon);
    return dLat > 0.04 || dLon > 0.04;
  }, [mapCenter.lat, mapCenter.lon, location.latitude, location.longitude]);

  // Helper: map (lon, lat) -> canvas pixel (px, py) with seamless wraparound across ±180°
  const projectToCanvas = useCallback(
    (lon: number, lat: number, w: number, h: number, wrapShiftDeg = 0) => {
      const worldW = w * mapZoom;
      const worldH = h * mapZoom;
      const dLon = lon + wrapShiftDeg - mapCenter.lon;
      const px = w * 0.5 + (dLon / 360) * worldW;
      const py = h * 0.5 - ((lat - mapCenter.lat) / 180) * worldH;
      return { x: px, y: py };
    },
    [mapCenter.lat, mapCenter.lon, mapZoom],
  );

  // Render crisp zoomable/pannable Day/Night Terminator Earth map
  useEffect(() => {
    if (!isOpen || !isMapLoaded) return;
    const canvas = canvasRef.current;
    const img = mapImgRef.current;
    if (!canvas || !img) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, rect.width);
    const h = Math.max(140, rect.height);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const worldW = w * mapZoom;
    const worldH = h * mapZoom;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "#020612";
    ctx.fillRect(0, 0, w, h);

    // 1. Base Earth texture tiled horizontally (-360°, 0°, +360°) for seamless Pacific panning
    for (const shift of [-360, 0, 360]) {
      const topLeft = projectToCanvas(-180, 90, w, h, shift);
      if (topLeft.x + worldW < -4 || topLeft.x > w + 4) continue;
      ctx.drawImage(img, topLeft.x, topLeft.y, worldW, worldH);
    }

    // 2. Adaptive graticule grid (finer spacing as you zoom in!)
    const gridStep = mapZoom >= 6 ? 5 : mapZoom >= 3 ? 10 : 30;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 0.7;
    for (const shift of [-360, 0, 360]) {
      for (let lon = -180; lon <= 180; lon += gridStep) {
        const p = projectToCanvas(lon, 0, w, h, shift);
        if (p.x < -2 || p.x > w + 2) continue;
        ctx.beginPath();
        ctx.moveTo(p.x, 0);
        ctx.lineTo(p.x, h);
        ctx.stroke();
      }
    }
    for (let lat = -80; lat <= 80; lat += gridStep) {
      const p = projectToCanvas(mapCenter.lon, lat, w, h, 0);
      if (p.y < -2 || p.y > h + 2) continue;
      ctx.beginPath();
      ctx.moveTo(0, p.y);
      ctx.lineTo(w, p.y);
      ctx.stroke();
    }

    // 3. Accurate Solar Night Shadow Mask (tiled for seamless wraparound)
    const sunLat = solarState.solarSubpoint.lat;
    const sunLng = solarState.solarSubpoint.lng;

    if (terminatorPoints.length > 2) {
      for (const shift of [-360, 0, 360]) {
        const leftEdge = projectToCanvas(-180, 0, w, h, shift).x;
        const rightEdge = projectToCanvas(180, 0, w, h, shift).x;
        if (rightEdge < -4 || leftEdge > w + 4) continue;

        ctx.beginPath();
        terminatorPoints.forEach((pt, i) => {
          const p = projectToCanvas(pt.lng, pt.lat, w, h, shift);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        const nightPoleY = projectToCanvas(0, sunLat >= 0 ? -90 : 90, w, h, shift).y;
        ctx.lineTo(rightEdge, nightPoleY);
        ctx.lineTo(leftEdge, nightPoleY);
        ctx.closePath();
        ctx.fillStyle = "rgba(2, 6, 20, 0.56)";
        ctx.fill();

        ctx.beginPath();
        terminatorPoints.forEach((pt, i) => {
          const p = projectToCanvas(pt.lng, pt.lat, w, h, shift);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.strokeStyle = "rgba(125, 211, 252, 0.5)";
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
    }

    // 4. Subsolar point marker
    for (const shift of [-360, 0, 360]) {
      const sp = projectToCanvas(sunLng, sunLat, w, h, shift);
      if (sp.x < -20 || sp.x > w + 20) continue;
      const sunGrad = ctx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, 12);
      sunGrad.addColorStop(0, "rgba(254, 240, 138, 0.92)");
      sunGrad.addColorStop(0.45, "rgba(251, 191, 36, 0.38)");
      sunGrad.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 12, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Currently locked observer station marker (emerald dot)
    for (const shift of [-360, 0, 360]) {
      const lp = projectToCanvas(location.longitude, location.latitude, w, h, shift);
      if (lp.x < -16 || lp.x > w + 16 || lp.y < -16 || lp.y > h + 16) continue;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(16, 185, 129, 0.28)";
      ctx.fill();
      ctx.strokeStyle = "#34d399";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = "#ecfdf5";
      ctx.fill();
    }

    ctx.restore();
  }, [
    isOpen,
    isMapLoaded,
    isMapExpanded,
    terminatorPoints,
    solarState,
    location.latitude,
    location.longitude,
    mapCenter.lat,
    mapCenter.lon,
    mapZoom,
    projectToCanvas,
  ]);

  // Reverse geocode a locked map point or GPS fix
  const resolveAndApplyCoords = useCallback(
    async (
      lat: number,
      lng: number,
      explicitTimeZone?: string,
      gpsAltitudeMeters?: number | null,
    ) => {
      setIsLocating(true);
      setStatusMsg("Resolving coordinates & elevation...");
      const fallbackOffset = Math.round(lng / 15);
      const hasGpsAlt =
        typeof gpsAltitudeMeters === "number" && Number.isFinite(gpsAltitudeMeters);
      const safeGpsAlt = hasGpsAlt
        ? Math.round(clampElevationMeters(gpsAltitudeMeters))
        : undefined;
      const coordLabel = `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? "N" : "S"}, ${Math.abs(lng).toFixed(2)}°${lng >= 0 ? "E" : "W"}`;

      try {
        let resolved: {
          name?: string;
          region?: string;
          country?: string;
          elevation?: number;
          timezoneOffsetHours?: number;
          timezone?: string;
        } | null = null;

        try {
          const res = await apiFetch(
            `/api/geocode/reverse?lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}`,
          );
          if (res.ok) {
            resolved = await res.json();
          }
        } catch {
          // Mobile static export falls through cleanly to direct CORS reverse geocode
        }

        if (!resolved) {
          resolved = await resolveDirectReverseGeocode(lat, lng);
        }

        if (resolved) {
          const name = resolved.name || coordLabel;
          const country =
            resolved.region && resolved.region !== resolved.name
              ? `${resolved.region}, ${resolved.country ?? ""}`.replace(/,\s*$/, "")
              : resolved.country || "Custom Coordinates";
          const resolvedElev =
            safeGpsAlt !== undefined
              ? safeGpsAlt
              : typeof resolved.elevation === "number" && Number.isFinite(resolved.elevation)
                ? Math.round(clampElevationMeters(resolved.elevation))
                : 10;

          onSelectLocation({
            name,
            country,
            latitude: Number(lat.toFixed(4)),
            longitude: Number(lng.toFixed(4)),
            timezoneOffsetHours:
              typeof resolved.timezoneOffsetHours === "number"
                ? resolved.timezoneOffsetHours
                : fallbackOffset,
            timeZone: explicitTimeZone || resolved.timezone || undefined,
            elevationMeters: resolvedElev,
            elevationSource:
              safeGpsAlt !== undefined
                ? "gps"
                : typeof resolved.elevation === "number"
                  ? "geocode"
                  : "preset",
          });
          setElevationDraft(null);
          setStatusMsg(`Locked: ${name} (${resolvedElev} m)`);
        } else {
          onSelectLocation({
            name: coordLabel,
            country: "Custom Coordinates",
            latitude: Number(lat.toFixed(4)),
            longitude: Number(lng.toFixed(4)),
            timezoneOffsetHours: fallbackOffset,
            timeZone: explicitTimeZone,
            elevationMeters: safeGpsAlt ?? location.elevationMeters ?? 10,
            elevationSource: safeGpsAlt !== undefined ? "gps" : location.elevationSource,
          });
          setElevationDraft(null);
          setStatusMsg(
            safeGpsAlt !== undefined
              ? `GPS locked (${safeGpsAlt} m)`
              : "Coordinates locked",
          );
        }
      } finally {
        setIsLocating(false);
      }
    },
    [onSelectLocation, location.elevationMeters, location.elevationSource],
  );

  // Cross-platform GPS geolocation
  const handleUseMyLocation = useCallback(async () => {
    void triggerLightHaptic();
    setIsLocating(true);
    setStatusMsg("Acquiring GPS position & altitude...");
    try {
      const coords = await getCurrentPositionCrossPlatform({ timeoutMs: 10000 });
      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setMapCenter({ lat: coords.latitude, lon: coords.longitude });
      setMapZoom((z) => Math.max(z, 4));
      await resolveAndApplyCoords(
        coords.latitude,
        coords.longitude,
        browserTz,
        coords.altitude,
      );
    } catch (err) {
      setIsLocating(false);
      setGpsFallbackAllowed(true);
      setStatusMsg(
        err instanceof Error
          ? `${err.message} · Fallback kota di kanan diizinkan.`
          : "GPS unavailable · Fallback city unlocked.",
      );
    }
  }, [resolveAndApplyCoords]);

  const applyElevationValue = useCallback(
    (meters: number) => {
      const clamped = Math.round(clampElevationMeters(meters));
      onSelectLocation({
        ...location,
        elevationMeters: clamped,
        elevationSource: "manual",
      });
      setElevationDraft(null);
      setStatusMsg(`Altitude set to ${clamped.toLocaleString()} m ASL`);
    },
    [location, onSelectLocation],
  );

  const handleApplyManualElevation = useCallback(() => {
    if (elevationDraft === null) return;
    const parsed = Number(elevationDraft);
    if (!Number.isFinite(parsed)) {
      setElevationDraft(null);
      return;
    }
    void triggerLightHaptic();
    applyElevationValue(parsed);
  }, [elevationDraft, applyElevationValue]);

  // Smooth multi-touch pan & pinch-to-zoom handlers on map canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        lat: mapCenter.lat,
        lon: mapCenter.lon,
        moved: false,
      };
      pinchStartRef.current = null;
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(1, dist), zoom: mapZoom };
      dragStartRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ratio = dist / pinchStartRef.current.dist;
      const nextZoom = Math.max(
        MIN_MAP_ZOOM,
        Math.min(MAX_MAP_ZOOM, pinchStartRef.current.zoom * ratio),
      );
      setMapZoom(nextZoom);
      return;
    }

    if (pointersRef.current.size === 1 && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 5) {
        dragStartRef.current.moved = true;
      }
      const degPerPxLon = 360 / Math.max(1, rect.width * mapZoom);
      const degPerPxLat = 180 / Math.max(1, rect.height * mapZoom);
      const nextLon = wrapLongitude(dragStartRef.current.lon - dx * degPerPxLon);
      const nextLat = clampLatitude(dragStartRef.current.lat + dy * degPerPxLat);
      setMapCenter({ lat: nextLat, lon: nextLon });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const start = dragStartRef.current;
    pointersRef.current.delete(e.pointerId);

    // Quick tap (no drag) smoothly centers the tapped point under the precision reticle
    if (start && !start.moved && pointersRef.current.size === 0) {
      const canvas = canvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const offsetX = e.clientX - (rect.left + rect.width * 0.5);
        const offsetY = e.clientY - (rect.top + rect.height * 0.5);
        const degPerPxLon = 360 / Math.max(1, rect.width * mapZoom);
        const degPerPxLat = 180 / Math.max(1, rect.height * mapZoom);
        setMapCenter({
          lat: clampLatitude(mapCenter.lat - offsetY * degPerPxLat),
          lon: wrapLongitude(mapCenter.lon + offsetX * degPerPxLon),
        });
        void triggerLightHaptic();
      }
    }

    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      dragStartRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.25 : 0.8;
    setMapZoom((z) => Math.max(MIN_MAP_ZOOM, Math.min(MAX_MAP_ZOOM, z * factor)));
  };

  const handleConfirmCrosshairPin = () => {
    void triggerLightHaptic();
    if (isMobileGated && !gpsFallbackAllowed) {
      requirePro("global_teleport");
      return;
    }
    void resolveAndApplyCoords(mapCenter.lat, mapCenter.lon);
  };

  const handleToggleFavorite = (loc: ObserverLocation) => {
    void triggerLightHaptic();
    if (isMobileGated) {
      requirePro("global_teleport");
      return;
    }
    setFavoriteLocations(toggleFavoriteLocation(loc));
  };

  const teleportGated = isMobileGated && !gpsFallbackAllowed;
  const activeIsFavorite = isFavoriteLocation(location);

  if (!isOpen) return null;

  const isShowingSearch = query.trim().length >= 2;

  return (
    <div
      onClick={onClose}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-2.5 backdrop-blur-md px-safe pt-safe pb-safe sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[860px]"
      >
        <SkyHudFrame
          chamferPx={14}
          tone="cyan"
          density="frosted"
          accentNotches
          className="h-[min(88dvh,680px)] w-full sm:h-[min(93dvh,425px)]"
        >
          <div className="flex h-full w-full flex-col overflow-hidden text-slate-100">
            {/* Compact Aerospace Top Header */}
            <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] px-3.5 sm:px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <Globe2 className="h-4 w-4 shrink-0 text-sky-300" />
                <div className="min-w-0">
                  <span className="block truncate font-[family-name:var(--font-orbitron)] text-[10.5px] font-semibold tracking-[0.18em] text-white uppercase">
                    Observer Station
                  </span>
                  <span className="block truncate font-mono text-[9.5px] text-slate-400 tabular-nums">
                    {location.name} · {Math.abs(location.latitude).toFixed(2)}°
                    {location.latitude >= 0 ? "N" : "S"},{" "}
                    {Math.abs(location.longitude).toFixed(2)}°
                    {location.longitude >= 0 ? "E" : "W"} · {currentElevationMeters}m ·{" "}
                    {localClock.time} {localClock.tzLabel}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleToggleFavorite(location)}
                  title={activeIsFavorite ? "Remove from Favorites" : "Save Location to Favorites (Pro)"}
                  aria-label="Toggle favorite location"
                  className={`inline-flex h-7 cursor-pointer items-center gap-1 border px-2 font-mono text-[9.5px] font-semibold uppercase transition-all active:scale-95 ${
                    activeIsFavorite
                      ? "border-[#e8c682]/60 bg-[#e8c682]/18 text-[#f7e3b7]"
                      : "border-white/15 bg-white/[0.04] text-slate-300 hover:border-[#e8c682]/45 hover:text-[#f7e3b7]"
                  }`}
                >
                  <Star
                    className={`h-3.5 w-3.5 ${activeIsFavorite ? "fill-[#e8c682] text-[#e8c682]" : ""}`}
                  />
                  <span className="hidden sm:inline">
                    {activeIsFavorite ? "Saved" : "Fav"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  disabled={isLocating}
                  className="inline-flex h-7 cursor-pointer items-center gap-1.5 border border-sky-300/40 bg-sky-400/16 px-2.5 font-mono text-[9.5px] font-semibold tracking-[0.12em] text-sky-100 uppercase transition-all hover:bg-sky-400/26 active:scale-95 disabled:opacity-60"
                >
                  {isLocating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <LocateFixed className="h-3.5 w-3.5" />
                  )}
                  <span>GPS (Gratis)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightHaptic();
                    onClose();
                  }}
                  aria-label="Close Observer Station Picker"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center border border-white/12 bg-white/[0.04] text-slate-300 transition-colors hover:border-sky-300/45 hover:bg-sky-400/14 hover:text-white active:scale-90"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* 2-Pane Split Observatory Body (or Expanded Full-Width Precision Map) */}
            <div
              className={`grid min-h-0 flex-1 overflow-hidden ${
                isMapExpanded
                  ? "grid-cols-1"
                  : "grid-cols-1 divide-y divide-white/[0.08] overflow-y-auto sm:grid-cols-[1.28fr_1fr] sm:divide-x sm:divide-y-0 sm:overflow-hidden"
              }`}
            >
              {/* LEFT PANE: Zoom-Pan Precision Earth Map with Fixed Center Crosshair */}
              <div className="flex min-h-0 flex-col justify-between gap-2 p-2.5 sm:p-3">
                {/* Interactive Zoom-Pan Canvas + Fixed Center Target Reticle */}
                <div className="relative min-h-[260px] w-full flex-1 overflow-hidden border border-sky-300/25 bg-[#020612] sm:min-h-[175px]">
                  <canvas
                    ref={canvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onWheel={handleWheel}
                    className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
                  />

                  {/* Fixed Aerospace Center Crosshair Reticle (Never covered by fingertip!) */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
                  >
                    <svg viewBox="0 0 44 44" className="h-11 w-11 drop-shadow-[0_0_6px_rgba(56,189,248,0.85)]">
                      <circle cx="22" cy="22" r="11" fill="none" stroke="#38bdf8" strokeWidth="1.25" strokeDasharray="5 3" />
                      <path d="M22 3V12M22 32V41M3 22H12M32 22H41" stroke="#7dd3fc" strokeWidth="1.35" strokeLinecap="round" />
                      <circle cx="22" cy="22" r="2" fill="#ffffff" />
                    </svg>
                  </div>

                  {/* Top-Left Live Crosshair Telemetry HUD */}
                  <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1.5 border border-sky-300/28 bg-[#030714]/82 px-2 py-0.5 font-mono text-[9px] text-sky-100 backdrop-blur-md tabular-nums">
                    <span>
                      {Math.abs(mapCenter.lat).toFixed(2)}°{mapCenter.lat >= 0 ? "N" : "S"},{" "}
                      {Math.abs(mapCenter.lon).toFixed(2)}°{mapCenter.lon >= 0 ? "E" : "W"}
                    </span>
                    <span className="text-white/25">·</span>
                    <span className="text-sky-300">{mapZoom.toFixed(1)}×</span>
                    <span className="hidden text-white/25 sm:inline">·</span>
                    <span className="hidden items-center gap-1 text-slate-300 sm:inline-flex">
                      {solarState.isDaylight ? (
                        <Sun className="h-2.5 w-2.5 text-amber-300" />
                      ) : (
                        <Moon className="h-2.5 w-2.5 text-sky-300" />
                      )}
                      {solarState.altitudeDeg >= 0 ? "+" : ""}
                      {solarState.altitudeDeg.toFixed(0)}°
                    </span>
                  </div>

                  {/* Top-Right Zoom & Full-Map Expand Controls */}
                  <div className="absolute top-2 right-2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        void triggerLightHaptic();
                        setMapZoom((z) => Math.min(MAX_MAP_ZOOM, z * 1.55));
                      }}
                      aria-label="Zoom in map"
                      title="Zoom In"
                      className="flex h-7 w-7 cursor-pointer items-center justify-center border border-sky-300/30 bg-[#030714]/82 text-sky-200 backdrop-blur-md hover:bg-sky-400/20 hover:text-white active:scale-90"
                    >
                      <OpticalZoomInIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void triggerLightHaptic();
                        setMapZoom((z) => Math.max(MIN_MAP_ZOOM, z / 1.55));
                      }}
                      aria-label="Zoom out map"
                      title="Zoom Out"
                      className="flex h-7 w-7 cursor-pointer items-center justify-center border border-sky-300/30 bg-[#030714]/82 text-sky-200 backdrop-blur-md hover:bg-sky-400/20 hover:text-white active:scale-90"
                    >
                      <OpticalZoomOutIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void triggerLightHaptic();
                        setMapZoom(1);
                        setMapCenter({ lat: 0, lon: location.longitude });
                      }}
                      aria-label="Reset world view"
                      title="World View (1×)"
                      className="flex h-7 w-7 cursor-pointer items-center justify-center border border-white/15 bg-[#030714]/82 text-slate-200 backdrop-blur-md hover:bg-white/15 hover:text-white active:scale-90"
                    >
                      <EpochResetIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void triggerLightHaptic();
                        setIsMapExpanded((v) => !v);
                      }}
                      className="hidden h-7 cursor-pointer items-center border border-sky-300/30 bg-[#030714]/82 px-2 font-mono text-[8.5px] font-semibold tracking-[0.12em] text-sky-200 uppercase backdrop-blur-md hover:bg-sky-400/20 hover:text-white active:scale-95 sm:inline-flex"
                    >
                      {isMapExpanded ? "Split" : "Expand"}
                    </button>
                  </div>

                  {/* Bottom Action Bar: Status + Precision "Lock Pin Here" Button */}
                  <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center justify-between gap-2">
                    <div className="max-w-[52%] truncate border border-white/12 bg-[#030714]/80 px-2 py-1 font-mono text-[8.5px] text-slate-300 backdrop-blur-md">
                      {statusMsg || "Drag map · Pinch to zoom"}
                    </div>

                    <button
                      type="button"
                      disabled={isLocating || !isCrosshairMoved}
                      onClick={handleConfirmCrosshairPin}
                      className={`pointer-events-auto inline-flex h-7 cursor-pointer items-center gap-1.5 border px-3 font-mono text-[9.5px] font-semibold tracking-[0.12em] uppercase backdrop-blur-md transition-all active:scale-95 ${
                        isCrosshairMoved
                          ? "border-sky-300 bg-sky-400 text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.45)] hover:bg-sky-300"
                          : "cursor-default border-emerald-400/35 bg-[#030714]/82 text-emerald-300/90"
                      }`}
                    >
                      {isLocating ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : isCrosshairMoved ? (
                        <LocateFixed className="h-3 w-3" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      <span>
                        {teleportGated
                          ? "Lock Pin · PRO"
                          : isCrosshairMoved
                            ? "Lock Pin Here"
                            : "Pin Locked"}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Compact Offline Altitude (ASL) & Horizon Dip Control Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border border-white/[0.08] bg-white/[0.025] px-2.5 py-1.5">
                  <div className="flex items-center gap-1.5 font-mono text-[9px] text-slate-300 tabular-nums">
                    <Mountain className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                    <span className="text-slate-400">DIP</span>
                    <span className="text-white">
                      −{elevTelemetry.apparentHorizonDipDeg.toFixed(2)}°
                    </span>
                    <span className="text-white/20">·</span>
                    <span className="text-slate-300">
                      {elevTelemetry.opticalHorizonDistanceKm.toFixed(0)} km
                    </span>
                    <span className="hidden text-white/20 md:inline">·</span>
                    <span className="hidden text-slate-400 md:inline">
                      {Math.round(elevTelemetry.pressureHpa)} hPa
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        void triggerLightHaptic();
                        applyElevationValue(currentElevationMeters - 100);
                      }}
                      aria-label="Decrease altitude 100m"
                      className="flex h-6 w-6 cursor-pointer items-center justify-center border border-white/12 bg-white/[0.04] font-mono text-xs text-sky-200 hover:bg-sky-400/16 active:scale-90"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={-430}
                      max={9000}
                      step={10}
                      value={elevationDraft ?? String(currentElevationMeters)}
                      onChange={(e) => setElevationDraft(e.target.value)}
                      onBlur={handleApplyManualElevation}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleApplyManualElevation();
                      }}
                      aria-label="Observer altitude in meters ASL"
                      className="h-6 w-16 border border-white/12 bg-black/35 px-1.5 text-center font-mono text-[10px] text-white outline-none focus:border-sky-400/60"
                    />
                    <span className="font-mono text-[9px] text-slate-400">m</span>
                    <button
                      type="button"
                      onClick={() => {
                        void triggerLightHaptic();
                        applyElevationValue(currentElevationMeters + 100);
                      }}
                      aria-label="Increase altitude 100m"
                      className="flex h-6 w-6 cursor-pointer items-center justify-center border border-white/12 bg-white/[0.04] font-mono text-xs text-sky-200 hover:bg-sky-400/16 active:scale-90"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* RIGHT PANE: Live Global City Search + Scrollable Quick Observatories */}
              {!isMapExpanded && (
                <div className="flex min-h-0 flex-col gap-2 p-2.5 sm:p-3">
                  {/* Search Input */}
                  <div className="relative shrink-0">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-sky-300/80" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => {
                        const val = e.target.value;
                        setQuery(val);
                        if (val.trim().length < 2) {
                          setSearchResults([]);
                          setIsSearching(false);
                        }
                      }}
                      placeholder="Search any city worldwide..."
                      className="h-8 w-full border border-white/[0.12] bg-white/[0.04] pr-8 pl-8 text-[11px] text-white placeholder-slate-500 outline-none transition-colors focus:border-sky-400/60 focus:bg-white/[0.06]"
                    />
                    {isSearching ? (
                      <Loader2 className="absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-sky-300" />
                    ) : query.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setQuery("");
                          setSearchResults([]);
                        }}
                        aria-label="Clear city search"
                        className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>

                  {/* Section Caption */}
                  <div className="flex shrink-0 items-center justify-between gap-2">
                    <span className="font-mono text-[8.5px] font-semibold tracking-[0.2em] text-slate-400 uppercase">
                      {isShowingSearch
                        ? `Global Search (${searchResults.length})`
                        : "Quick Stations & Observatories"}
                    </span>
                    {teleportGated && (
                      <button
                        type="button"
                        onClick={() => requirePro("global_teleport")}
                        className="shrink-0 cursor-pointer rounded border border-[#e8c682]/45 bg-[#e8c682]/14 px-1.5 py-0.5 font-mono text-[8px] font-bold text-[#f6e4bc] uppercase"
                      >
                        PRO · Global Teleport
                      </button>
                    )}
                  </div>

                  {/* Scrollable Station / Search Result List */}
                  <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
                    {!isShowingSearch && favoriteLocations.length > 0 && (
                      <div className="mb-2 space-y-1 border-b border-white/[0.08] pb-2">
                        <span className="block font-mono text-[8px] font-semibold tracking-[0.18em] text-[#e8c682] uppercase">
                          Saved Favorites ({favoriteLocations.length})
                        </span>
                        {favoriteLocations.map((fav) => (
                          <div
                            key={`fav_${fav.name}_${fav.latitude}_${fav.longitude}`}
                            className="flex items-center gap-1"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                void triggerLightHaptic();
                                if (teleportGated) {
                                  requirePro("global_teleport");
                                  return;
                                }
                                setMapCenter({ lat: fav.latitude, lon: fav.longitude });
                                setMapZoom((z) => Math.max(z, 3.2));
                                onSelectLocation(fav);
                                setStatusMsg(`Locked: ${fav.name}`);
                              }}
                              className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 border border-[#e8c682]/25 bg-[#e8c682]/[0.06] px-2.5 py-1.5 text-left transition-colors hover:border-[#e8c682]/50 hover:bg-[#e8c682]/12"
                            >
                              <div className="min-w-0">
                                <span className="block truncate text-[11px] font-medium text-white">
                                  {fav.name}
                                </span>
                                <span className="block truncate text-[9px] text-slate-400">
                                  {fav.country}
                                </span>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleFavorite(fav)}
                              aria-label={`Remove ${fav.name} from favorites`}
                              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border border-white/10 bg-white/[0.03] text-[#e8c682] hover:bg-white/10"
                            >
                              <Star className="h-3.5 w-3.5 fill-[#e8c682]" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    {isShowingSearch ? (
                      searchResults.length > 0 ? (
                        searchResults.map((item) => {
                          const region = [item.admin1, item.country]
                            .filter(Boolean)
                            .join(", ");
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                void triggerLightHaptic();
                                if (teleportGated) {
                                  requirePro("global_teleport");
                                  return;
                                }
                                const lat = Number(item.latitude.toFixed(4));
                                const lon = Number(item.longitude.toFixed(4));
                                setMapCenter({ lat, lon });
                                setMapZoom((z) => Math.max(z, 3.8));
                                onSelectLocation({
                                  name: item.name,
                                  country: region || "Earth",
                                  latitude: lat,
                                  longitude: lon,
                                  timezoneOffsetHours: Math.round(item.longitude / 15),
                                  timeZone: item.timezone,
                                  elevationMeters: item.elevation ?? 10,
                                  elevationSource:
                                    typeof item.elevation === "number"
                                      ? "geocode"
                                      : "preset",
                                });
                                setQuery("");
                                setSearchResults([]);
                                setStatusMsg(`Locked: ${item.name}`);
                              }}
                              className="flex w-full cursor-pointer items-center justify-between gap-2 border border-white/[0.07] bg-white/[0.03] px-2.5 py-2 text-left transition-colors hover:border-sky-300/40 hover:bg-sky-400/12 active:scale-[0.99]"
                            >
                              <div className="min-w-0">
                                <span className="block truncate text-[11px] font-medium text-white">
                                  {item.name}
                                </span>
                                <span className="block truncate text-[9.5px] text-slate-400">
                                  {region}
                                  {item.timezone ? ` · ${item.timezone}` : ""}
                                </span>
                              </div>
                              <span className="shrink-0 font-mono text-[9px] text-sky-200/80 tabular-nums">
                                {item.latitude.toFixed(1)}°, {item.longitude.toFixed(1)}°
                              </span>
                            </button>
                          );
                        })
                      ) : !isSearching ? (
                        <div className="border border-white/[0.07] bg-white/[0.02] p-3 text-center font-mono text-[10px] text-slate-400">
                          No cities found for &ldquo;{query}&rdquo;.
                        </div>
                      ) : null
                    ) : (
                      PRESET_CITIES.map((city) => {
                        const isSelected =
                          Math.abs(city.latitude - location.latitude) < 0.02 &&
                          Math.abs(city.longitude - location.longitude) < 0.02;
                        const isObs =
                          city.name.toLowerCase().includes("observatory") ||
                          city.name.toLowerCase().includes("bosscha") ||
                          city.name.toLowerCase().includes("roque");
                        return (
                          <button
                            key={city.name}
                            type="button"
                            onClick={() => {
                              void triggerLightHaptic();
                              if (teleportGated) {
                                requirePro("global_teleport");
                                return;
                              }
                              setMapCenter({ lat: city.latitude, lon: city.longitude });
                              setMapZoom((z) => Math.max(z, 3.2));
                              onSelectLocation(city);
                              setStatusMsg(`Locked: ${city.name}`);
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between gap-2 border px-2.5 py-1.5 text-left transition-all active:scale-[0.99] ${
                              isSelected
                                ? "border-sky-300/55 bg-sky-400/18 text-white"
                                : "border-white/[0.07] bg-white/[0.025] text-slate-200 hover:border-sky-300/30 hover:bg-white/[0.06]"
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="flex items-center gap-1.5 truncate text-[11px] font-medium">
                                {isObs ? (
                                  <Telescope className="h-3 w-3 shrink-0 text-sky-300" />
                                ) : (
                                  <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                                )}
                                <span className="truncate">{city.name}</span>
                              </span>
                              <span className="block truncate pl-4.5 text-[9px] text-slate-400">
                                {city.country}
                              </span>
                            </div>
                            {isSelected ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                            ) : (
                              <span className="shrink-0 font-mono text-[8.5px] text-slate-500 tabular-nums">
                                {city.elevationMeters ?? 0}m
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </SkyHudFrame>
      </div>
    </div>
  );
}
