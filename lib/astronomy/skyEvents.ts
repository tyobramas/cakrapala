/**
 * skyEvents — 100% Real-Time Offline Astronomical Event Solver (Zero Hardcode).
 *
 * Uses `astronomy-engine` to compute:
 *  1. Local observer solar milestones for the active observation date
 *     (Sunset, Astronomical Dusk -18°, Solar Midnight, Astronomical Dawn -18°, Sunrise)
 *  2. Next upcoming global Solar Eclipse & Lunar Eclipse relative to `observationDate`
 *     (exact UTC peak, eclipse kind, and sub-eclipse peak geographic coordinates).
 */

import * as Astronomy from "astronomy-engine";
import {
  formatObserverClock,
  getObserverLocalHourDate,
  type ObserverLocation,
} from "./topocentricSky";

export interface LocalSolarMilestone {
  id: "sunset" | "astro_dusk" | "midnight" | "astro_dawn" | "sunrise";
  label: string;
  shortLabel: string;
  date: Date;
  localTimeStr: string;
}

export interface ComputedEclipseEvent {
  type: "solar" | "lunar";
  kindLabel: string;
  peakDate: Date;
  /** Peak visibility location on Earth for solar eclipses (or undefined for global lunar eclipses). */
  peakCoords?: {
    latitude: number;
    longitude: number;
  };
}

/**
 * Computes the real local solar milestones around the observer's current local night
 * (starting from local noon of the active observation date).
 */
export function computeLocalSolarMilestones(
  observationDate: Date,
  location: ObserverLocation,
): LocalSolarMilestone[] {
  const observer = new Astronomy.Observer(
    location.latitude,
    location.longitude,
    location.elevationMeters ?? 0,
  );

  // Anchor search window at observer's local 12:00 (noon) so Sunset -> Dusk -> Midnight -> Dawn -> Sunrise
  // always represent the natural upcoming night cycle for the chosen date.
  const localNoon = getObserverLocalHourDate(observationDate, location, 12);
  const results: LocalSolarMilestone[] = [];

  const pushIfValid = (
    id: LocalSolarMilestone["id"],
    label: string,
    shortLabel: string,
    astroTime: Astronomy.AstroTime | null,
  ) => {
    if (!astroTime) return;
    const d = astroTime.date;
    const clock = formatObserverClock(d, location, false);
    results.push({
      id,
      label,
      shortLabel,
      date: d,
      localTimeStr: clock.time,
    });
  };

  try {
    const sunset = Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, -1, localNoon, 1.2);
    pushIfValid("sunset", "Sunset (0°)", "Sunset", sunset);

    const astroDusk = Astronomy.SearchAltitude(
      Astronomy.Body.Sun,
      observer,
      -1,
      localNoon,
      1.2,
      -18,
    );
    pushIfValid("astro_dusk", "Astro Dark (−18°)", "Dark", astroDusk);

    const midnight = Astronomy.SearchHourAngle(Astronomy.Body.Sun, observer, 12, localNoon, +1);
    pushIfValid("midnight", "Solar Midnight", "Midnight", midnight?.time ?? null);

    const dawnAnchor = midnight?.time?.date ?? new Date(localNoon.getTime() + 12 * 3600_000);
    const astroDawn = Astronomy.SearchAltitude(
      Astronomy.Body.Sun,
      observer,
      +1,
      dawnAnchor,
      1.2,
      -18,
    );
    pushIfValid("astro_dawn", "Astro Dawn (−18°)", "Dawn", astroDawn);

    const sunrise = Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, +1, dawnAnchor, 1.2);
    pushIfValid("sunrise", "Sunrise (0°)", "Sunrise", sunrise);
  } catch {
    // Polar day/night edge cases where Sun never crosses horizon/-18° are safely skipped.
  }

  return results;
}

function formatEclipseKind(kind: Astronomy.EclipseKind): string {
  switch (kind) {
    case Astronomy.EclipseKind.Total:
      return "Total";
    case Astronomy.EclipseKind.Annular:
      return "Annular";
    case Astronomy.EclipseKind.Partial:
      return "Partial";
    case Astronomy.EclipseKind.Penumbral:
      return "Penumbral";
    default:
      return "Eclipse";
  }
}

/**
 * Dynamically searches the next real Solar Eclipse and next real Lunar Eclipse
 * after `fromDate` using `astronomy-engine` (zero hardcoded calendar tables).
 */
export function computeNextEclipses(fromDate: Date): ComputedEclipseEvent[] {
  const events: ComputedEclipseEvent[] = [];

  try {
    const solar = Astronomy.SearchGlobalSolarEclipse(fromDate);
    if (solar?.peak?.date) {
      events.push({
        type: "solar",
        kindLabel: `${formatEclipseKind(solar.kind)} Solar Eclipse`,
        peakDate: solar.peak.date,
        peakCoords:
          typeof solar.latitude === "number" &&
          typeof solar.longitude === "number" &&
          Number.isFinite(solar.latitude) &&
          Number.isFinite(solar.longitude)
            ? {
                latitude: Number(solar.latitude.toFixed(4)),
                longitude: Number(solar.longitude.toFixed(4)),
              }
            : undefined,
      });
    }
  } catch {
    // Non-fatal
  }

  try {
    const lunar = Astronomy.SearchLunarEclipse(fromDate);
    if (lunar?.peak?.date) {
      events.push({
        type: "lunar",
        kindLabel: `${formatEclipseKind(lunar.kind)} Lunar Eclipse`,
        peakDate: lunar.peak.date,
      });
    }
  } catch {
    // Non-fatal
  }

  return events.sort((a, b) => a.peakDate.getTime() - b.peakDate.getTime());
}
