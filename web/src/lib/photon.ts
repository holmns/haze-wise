// Place search on OpenStreetMap through Photon (photon.komoot.io), which needs no key. Komoot runs the public server
// on a fair-use basis, so each query is cached for a day and only one region is asked at a time.
import "server-only";
import type { Region } from "./regions";
import type { Place } from "./types";

const PHOTON = "https://photon.komoot.io/api/";
const DAY_MS = 86_400_000;
const CACHE_SIZE = 500;

export type PhotonProps = {
  name?: string; osm_key?: string; osm_value?: string; type?: string;
  housenumber?: string; street?: string; locality?: string; district?: string; city?: string; county?: string;
  state?: string; postcode?: string; country?: string; countrycode?: string;
};
export type PhotonFeature = { geometry?: { coordinates?: number[] }; properties?: PhotonProps };

// stops, track segments and plans for things not built yet: nowhere anyone would start a run
const SKIP_VALUES = new Set([
  "proposed", "construction", "disused", "abandoned", "bus_stop", "stop", "stop_position", "platform",
  "footway", "steps", "service", "crossing",
]);
const SKIP_KEYS = new Set(["bridge", "power", "route"]);

function skip(p: PhotonProps) {
  const key = p.osm_key ?? "";
  const value = p.osm_value ?? "";
  if (SKIP_KEYS.has(key) || SKIP_VALUES.has(value) || value.endsWith("_link")) return true;
  // a feature named for its own tag ("park", "Park") is a mapper's placeholder, not a name anyone searches for
  if (p.name && p.name.toLowerCase() === value) return true;
  // the station is a place to meet; the line and its works aren't
  return key === "railway" && value !== "station" && value !== "halt";
}

// street and area, then city and country, leaving out whatever repeats the name or the part before it
export function photonAddress(p: PhotonProps, name: string) {
  // a station is often named for the area it serves, so "Lumphini" alone could be either
  const kind = (p.osm_value === "station" || p.osm_value === "halt") && !/station/i.test(name) ? "Station" : null;
  const street = p.street && p.street !== name ? (p.housenumber ? `${p.housenumber} ${p.street}` : p.street) : null;
  const area = p.district ?? p.locality;
  const city = p.city ?? p.county ?? p.state;
  const parts = p.countrycode === "SG"
    ? [kind, street, area, ["Singapore", p.postcode].filter(Boolean).join(" ")]
    : [kind, street, area, city, p.country];
  const out: string[] = [];
  for (const s of parts) if (s && s !== name && s !== out.at(-1)) out.push(s);
  return out.join(", ");
}

export function photonPlaces(features: PhotonFeature[], region: Region, limit: number): Place[] {
  const seen = new Set<string>();
  const places: Place[] = [];
  for (const f of features) {
    const p = f.properties ?? {};
    const [lon, lat] = f.geometry?.coordinates ?? [];
    if (p.countrycode !== region.code || skip(p) || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const name = p.name ?? (p.street ? [p.housenumber, p.street].filter(Boolean).join(" ") : p.postcode);
    if (!name) continue;
    // one per name and ~1 km cell; a street comes back once per segment, so one per name and city
    const key = p.type === "street" || p.osm_key === "highway"
      ? `${name.toLowerCase()}|${p.city ?? ""}`
      : `${name.toLowerCase()}|${lat.toFixed(2)}|${lon.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    places.push({ name, address: photonAddress(p, name), lat, lon, source: "osm" });
    if (places.length >= limit) break;
  }
  return places;
}

const cache = new Map<string, { at: number; places: Promise<Place[]> }>();

export async function searchPhoton(query: string, region: Region, limit = 6): Promise<Place[]> {
  const k = `${region.code}|${limit}|${query.toLowerCase()}`;
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < DAY_MS) return hit.places;
  const { south, north, west, east } = region.box;
  // more than needed, since stops and repeats are dropped, and a bbox outside the country brings in its neighbours
  const params = new URLSearchParams({ q: query, lang: "en", limit: String(limit * 3), bbox: `${west},${south},${east},${north}` });
  const places = (async () => {
    const r = await fetch(`${PHOTON}?${params}`, {
      headers: { "User-Agent": "HazeWise place search" }, cache: "no-store", signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error(`Photon HTTP ${r.status}`);
    const body = (await r.json()) as { features?: PhotonFeature[] };
    return photonPlaces(body.features ?? [], region, limit);
  })();
  cache.delete(k);
  cache.set(k, { at: Date.now(), places });
  places.catch(() => cache.get(k)?.places === places && cache.delete(k));
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
  return places;
}

// A name for a point someone picked on the map or got from their device: the nearest OpenStreetMap feature's name,
// else its street or area. The point itself is kept, since a park's feature sits at its middle, not where they tapped.
export async function reversePhoton(lat: number, lon: number, region: Region): Promise<Place> {
  const params = new URLSearchParams({ lat: String(lat), lon: String(lon), lang: "en", limit: "1" });
  const r = await fetch(`https://photon.komoot.io/reverse?${params}`, {
    headers: { "User-Agent": "HazeWise place search" }, cache: "no-store", signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Photon reverse HTTP ${r.status}`);
  const body = (await r.json()) as { features?: PhotonFeature[] };
  const p = body.features?.[0]?.properties;
  const fallback = `Pinned place in ${region.name}`;
  if (!p || p.countrycode !== region.code) return { name: fallback, lat, lon, source: "osm" };
  const name = p.name ?? (p.street ? [p.housenumber, p.street].filter(Boolean).join(" ") : p.district ?? p.city) ?? fallback;
  return { name, address: photonAddress(p, name), lat, lon, source: "osm" };
}
