import { NextRequest, NextResponse } from "next/server";
import {
  parseJplHorizonsElementsCsv,
  parseJplSbdbCometPayload,
  type CometOrbitalElements,
  type JplSbdbQueryResponse,
} from "@/lib/astronomy/topocentricComets";

const JD_UNIX_EPOCH = 2440587.5;

const HORIZONS_FLAGSHIP_COMETS = [
  {
    command: "90000030",
    designation: "1P",
    name: "1P/Halley",
    orbitClass: "HTC",
    m1: 5.5,
    k1: 8.0,
  },
] as const;

function parseTargetDate(dateParam: string | null): Date {
  if (!dateParam) return new Date();
  const match = dateParam.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return new Date();
  const y = Math.max(1900, Math.min(2150, Number(match[1])));
  const m = Math.max(1, Math.min(12, Number(match[2])));
  const d = Math.max(1, Math.min(31, Number(match[3])));
  const parsed = new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
  return Number.isFinite(parsed.getTime()) ? parsed : new Date();
}

function formatIsoDay(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function GET(request: NextRequest) {
  try {
    const targetDate = parseTargetDate(request.nextUrl.searchParams.get("date"));
    const targetJd = targetDate.getTime() / 86400_000 + JD_UNIX_EPOCH;
    const minTp = Math.floor(targetJd - 1050);
    const maxTp = Math.ceil(targetJd + 1050);

    const sbdbParams = new URLSearchParams({
      "sb-kind": "c",
      "full-prec": "true",
      fields: "pdes,full_name,epoch,q,e,i,om,w,tp,M1,K1,class",
      "sb-cdata": JSON.stringify({
        AND: ["M1|LT|16", "q|LT|5.0", `tp|GT|${minTp}`, `tp|LT|${maxTp}`],
      }),
    });
    const sbdbUrl = `https://ssd-api.jpl.nasa.gov/sbdb_query.api?${sbdbParams.toString()}`;

    const startDay = formatIsoDay(targetDate);
    const stopDay = formatIsoDay(new Date(targetDate.getTime() + 86400_000));

    const [sbdbRes, ...horizonsRes] = await Promise.allSettled([
      fetch(sbdbUrl, {
        headers: { Accept: "application/json" },
        next: { revalidate: 21600 },
      }).then((r) => (r.ok ? (r.json() as Promise<JplSbdbQueryResponse>) : null)),
      ...HORIZONS_FLAGSHIP_COMETS.map((meta) => {
        const hParams = new URLSearchParams({
          format: "json",
          COMMAND: `'${meta.command}'`,
          OBJ_DATA: "'NO'",
          MAKE_EPHEM: "'YES'",
          EPHEM_TYPE: "'ELEMENTS'",
          CENTER: "'500@10'",
          START_TIME: `'${startDay}'`,
          STOP_TIME: `'${stopDay}'`,
          STEP_SIZE: "'1d'",
          OUT_UNITS: "'AU-D'",
          REF_PLANE: "'ECLIPTIC'",
          REF_SYSTEM: "'ICRF'",
          CSV_FORMAT: "'YES'",
        });
        return fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${hParams.toString()}`, {
          headers: { Accept: "application/json" },
          next: { revalidate: 21600 },
        }).then((r) => (r.ok ? (r.json() as Promise<{ result?: string }>) : null));
      }),
    ]);

    const merged: CometOrbitalElements[] = [];
    const seen = new Set<string>();

    horizonsRes.forEach((hr, i) => {
      if (hr.status !== "fulfilled" || !hr.value?.result) return;
      const parsed = parseJplHorizonsElementsCsv(
        hr.value.result,
        HORIZONS_FLAGSHIP_COMETS[i],
      );
      if (parsed && !seen.has(parsed.id)) {
        seen.add(parsed.id);
        merged.push(parsed);
      }
    });

    if (sbdbRes.status === "fulfilled" && sbdbRes.value) {
      for (const c of parseJplSbdbCometPayload(sbdbRes.value)) {
        if (!seen.has(c.id)) {
          seen.add(c.id);
          merged.push(c);
        }
      }
    }

    return NextResponse.json({
      source: "NASA/JPL SBDB + Horizons",
      epochDate: startDay,
      fetchedAtIso: new Date().toISOString(),
      count: merged.length,
      comets: merged,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to fetch comet elements",
        comets: [],
      },
      { status: 500 },
    );
  }
}
