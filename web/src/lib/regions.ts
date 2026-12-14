// The countries the app plans for. Place search, the time zone the form works in and the heat map's reach all key
// off which region a place falls in. Used on both the server and the client.

export type Box = { south: number; north: number; west: number; east: number };
export type RegionCode = "SG" | "TH";
export type Region = { code: RegionCode; name: string; tz: string; box: Box };

export const REGIONS: Region[] = [
  { code: "SG", name: "Singapore", tz: "Asia/Singapore", box: { south: 1.15, north: 1.48, west: 103.59, east: 104.1 } },
  { code: "TH", name: "Thailand", tz: "Asia/Bangkok", box: { south: 5.6, north: 20.5, west: 97.3, east: 105.7 } },
];

export const SINGAPORE = REGIONS[0];

export const inBox = (b: Box, lat: number, lon: number) =>
  lat >= b.south && lat <= b.north && lon >= b.west && lon <= b.east;

// Singapore is checked first, so a place there never reads as the Thailand box's southern edge
export function regionAt(lat: number, lon: number): Region | null {
  return REGIONS.find((r) => inBox(r.box, lat, lon)) ?? null;
}

// the wall clock the form shows for a place; Singapore's when the place is outside every region
export const tzAt = (p: { lat: number; lon: number }) => regionAt(p.lat, p.lon)?.tz ?? SINGAPORE.tz;

export const isSingapore = (p: { lat: number; lon: number }) => regionAt(p.lat, p.lon)?.code === "SG";
