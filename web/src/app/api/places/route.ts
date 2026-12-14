import type { NextRequest } from "next/server";
import { searchPlaces } from "@/lib/places";

// GET /api/places?q=lumphini&near=1.301,103.912; near is the place the picker shows, whose country goes first
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return Response.json({ places: [] });
  const [lat, lon] = (request.nextUrl.searchParams.get("near") ?? "").split(",").map(Number);
  const near = Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  try {
    return Response.json({ places: await searchPlaces(q, near) });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Place search is unavailable." }, { status: 502 });
  }
}
