import { NextResponse } from "next/server";
import {
  parseCneosFireballPayload,
  type CneosFireballApiResponse,
} from "@/lib/astronomy/cneosFireballs";

export const dynamic = "force-dynamic";

const CNEOS_API_URL =
  "https://ssd-api.jpl.nasa.gov/fireball.api?limit=50&req-loc=true&sort=-date";

export async function GET() {
  try {
    const res = await fetch(CNEOS_API_URL, {
      headers: { Accept: "application/json" },
      next: { revalidate: 3600 },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `NASA CNEOS Fireball API returned HTTP ${res.status}` },
        { status: 502 },
      );
    }

    const payload = (await res.json()) as CneosFireballApiResponse;
    const fireballs = parseCneosFireballPayload(payload);

    return NextResponse.json(
      {
        fireballs,
        count: fireballs.length,
        fetchedAtIso: new Date().toISOString(),
        source: "NASA/JPL CNEOS Fireball Data API",
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        },
      },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unable to reach NASA CNEOS API";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
