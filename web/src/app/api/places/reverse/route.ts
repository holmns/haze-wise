import type { NextRequest } from "next/server";
import { reversePhoton } from "@/lib/photon";
import { regionAt } from "@/lib/regions";

// GET /api/places/reverse?lat=13.73&lon=100.54: a named place at that point, for the map picker and "Current location"
export async function GET(request: NextRequest) {
  const lat = Number(request.nextUrl.searchParams.get("lat"));
  const lon = Number(request.nextUrl.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return Response.json({ error: "lat and lon must be numbers." }, { status: 400 });
  const region = regionAt(lat, lon);
  if (!region) return Response.json({ error: "HazeWise covers Singapore and Thailand. Pick a place there." }, { status: 422 });
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  try {
    return Response.json({ place: await reversePhoton(round(lat), round(lon), region) });
  } catch (e) {
    console.error(e);
    // the point is still good without a name
    return Response.json({ place: { name: `Pinned place in ${region.name}`, lat: round(lat), lon: round(lon) } });
  }
}
