// Place search across the app's regions. Singapore comes from OneMap when ONEMAP_TOKEN is set and OneMap answers;
// otherwise, and for Thailand, from OpenStreetMap through Photon.
import "server-only";
import { searchOneMap } from "./onemap";
import { searchPhoton } from "./photon";
import { REGIONS, regionAt, type Region } from "./regions";
import type { Place } from "./types";

const TOTAL = 8;
// a region with matches keeps at least this many rows, however many the other has
const MIN_EACH = 3;

async function searchRegion(query: string, region: Region): Promise<Place[]> {
  if (region.code === "SG" && process.env.ONEMAP_TOKEN?.trim()) {
    try {
      const places = await searchOneMap(query, 6);
      if (places.length) return places;
    } catch (e) {
      // OneMap tokens last three days, so a stale one shouldn't take Singapore's search down
      console.error(e);
    }
  }
  return searchPhoton(query, region, 6);
}

// the groups in order, each cut so the later ones still get MIN_EACH rows
export function mergeGroups(groups: Place[][], total = TOTAL, min = MIN_EACH): Place[] {
  const out: Place[] = [];
  groups.forEach((g, i) => {
    const reserved = groups.slice(i + 1).reduce((n, later) => n + Math.min(later.length, min), 0);
    out.push(...g.slice(0, Math.max(0, total - out.length - reserved)));
  });
  return out;
}

// near: the place the picker shows now; its region's matches come first
export async function searchPlaces(query: string, near: { lat: number; lon: number } | null): Promise<Place[]> {
  const first = near ? regionAt(near.lat, near.lon) : null;
  const order = first ? [first, ...REGIONS.filter((r) => r !== first)] : REGIONS;
  const results = await Promise.allSettled(order.map((r) => searchRegion(query, r)));
  if (results.every((r) => r.status === "rejected")) throw (results[0] as PromiseRejectedResult).reason;
  for (const r of results) if (r.status === "rejected") console.error(r.reason);
  return mergeGroups(results.map((r) => (r.status === "fulfilled" ? r.value : [])));
}
