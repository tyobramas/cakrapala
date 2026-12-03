import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Lightweight zero-key IP geolocation endpoint for GPS-less devices (e.g. Meta Quest VR,
 * desktops, Wi-Fi tablets). Reads Vercel Edge geo headers natively when deployed on Vercel.
 */
export async function GET(request: Request) {
  const h = request.headers;
  const rawLat = h.get("x-vercel-ip-latitude");
  const rawLon = h.get("x-vercel-ip-longitude");
  const rawCity = h.get("x-vercel-ip-city");
  const rawCountry = h.get("x-vercel-ip-country");
  const rawTimezone = h.get("x-vercel-ip-timezone");

  const lat = rawLat ? Number(rawLat) : Number.NaN;
  const lon = rawLon ? Number(rawLon) : Number.NaN;

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return NextResponse.json(
      { ok: false, reason: "no_edge_geo_headers" },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  let city = "Local Observatory";
  if (rawCity) {
    try {
      city = decodeURIComponent(rawCity);
    } catch {
      city = rawCity;
    }
  }

  return NextResponse.json(
    {
      ok: true,
      city,
      country: rawCountry || "Local Region",
      latitude: Math.round(lat * 10000) / 10000,
      longitude: Math.round(lon * 10000) / 10000,
      timeZone: rawTimezone || undefined,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
