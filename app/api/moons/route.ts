import { NextResponse } from "next/server";
import {
  buildJplHorizonsMoonUrl,
  HORIZONS_PLANET_MOONS,
  parseHorizonsObserverMoonCsv,
  type CachedHorizonsMoonRecord,
} from "@/lib/astronomy/planetaryMoons";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const planetRaw = (searchParams.get("planet") || "").toLowerCase();
  if (
    planetRaw !== "mars" &&
    planetRaw !== "saturn" &&
    planetRaw !== "uranus" &&
    planetRaw !== "neptune"
  ) {
    return NextResponse.json(
      { error: "Supported Horizons moon planets: mars, saturn, uranus, neptune" },
      { status: 400 },
    );
  }

  const dateRaw = searchParams.get("date");
  const parsedDate = dateRaw ? new Date(dateRaw) : new Date();
  const date = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  const defs = HORIZONS_PLANET_MOONS[planetRaw];
  const settled = await Promise.allSettled(
    defs.map(async (meta) => {
      const res = await fetch(buildJplHorizonsMoonUrl(meta.command, date), {
        headers: { Accept: "application/json" },
        next: { revalidate: 3600 },
      });
      if (!res.ok) return null;
      const payload = (await res.json()) as { result?: string };
      return payload.result ? parseHorizonsObserverMoonCsv(payload.result, meta) : null;
    }),
  );

  const moons: CachedHorizonsMoonRecord[] = settled
    .map((r) => (r.status === "fulfilled" ? r.value : null))
    .filter((x): x is CachedHorizonsMoonRecord => Boolean(x));

  return NextResponse.json(
    {
      planet: planetRaw,
      moons,
      count: moons.length,
      source: "NASA/JPL Horizons",
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}
