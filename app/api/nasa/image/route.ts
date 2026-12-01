import { NextResponse } from "next/server";
import {
  queryOfficialNasaImage,
  type VerifiedNasaImage,
} from "@/lib/astronomy/nasaMediaResolver";

export const runtime = "nodejs";

// In-Memory Server Cache for 0ms subsequent queries
const cache = new Map<string, { data: VerifiedNasaImage | null; timestamp: number }>();
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim() || "";

  if (!query) {
    return NextResponse.json({ error: "Missing query parameter 'q'" }, { status: 400 });
  }

  const cacheKey = query.toLowerCase();
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return NextResponse.json(cached.data ?? { imageUrl: null, title: query }, {
      headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" },
    });
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    const verified = await queryOfficialNasaImage(query, { signal: controller.signal });
    clearTimeout(timeoutId);

    cache.set(cacheKey, { data: verified, timestamp: Date.now() });

    return NextResponse.json(verified ?? { imageUrl: null, title: query }, {
      headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" },
    });
  } catch (err) {
    console.warn(`NASA Image API fetch error for "${query}":`, err);
    return NextResponse.json(
      { imageUrl: null, title: query },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
