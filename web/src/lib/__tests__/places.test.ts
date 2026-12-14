import { describe, expect, it } from "vitest";
import { AREA, isHeatTile, mapArea } from "../airmap";
import { photonAddress, photonPlaces, type PhotonFeature } from "../photon";
import { mergeGroups } from "../places";
import { REGIONS, regionAt, tzAt } from "../regions";
import type { Place } from "../types";

const [SG, TH] = REGIONS;
const feature = (properties: PhotonFeature["properties"], lon: number, lat: number): PhotonFeature =>
  ({ geometry: { coordinates: [lon, lat] }, properties });

describe("regions", () => {
  it("places Singapore, Bangkok and Chiang Mai, and nothing at sea", () => {
    expect(regionAt(1.301, 103.912)?.code).toBe("SG");
    expect(regionAt(13.7306, 100.5415)?.code).toBe("TH");
    expect(regionAt(18.795, 98.968)?.code).toBe("TH");
    expect(regionAt(0, 0)).toBeNull();
  });

  it("gives Thai places Bangkok time and falls back to Singapore's", () => {
    expect(tzAt({ lat: 13.73, lon: 100.54 })).toBe("Asia/Bangkok");
    expect(tzAt({ lat: 1.3, lon: 103.9 })).toBe("Asia/Singapore");
    expect(tzAt({ lat: 51.5, lon: -0.1 })).toBe("Asia/Singapore");
  });
});

describe("photon", () => {
  it("keeps the park, drops the bus stop, the placeholder and the neighbouring country", () => {
    const places = photonPlaces([
      feature({ name: "Lumphini Park", osm_key: "leisure", osm_value: "park", district: "Pathum Wan", city: "Bangkok", country: "Thailand", countrycode: "TH" }, 100.5415, 13.7306),
      feature({ name: "Lumphini Park (Gate 3)", osm_key: "highway", osm_value: "bus_stop", city: "Bangkok", countrycode: "TH" }, 100.5408, 13.7279),
      feature({ name: "park", osm_key: "leisure", osm_value: "park", countrycode: "TH" }, 100.6, 13.7),
      feature({ name: "Lumphini Park", osm_key: "leisure", osm_value: "park", countrycode: "LA" }, 102.6, 17.9),
    ], TH, 6);
    expect(places).toEqual([
      { name: "Lumphini Park", address: "Pathum Wan, Bangkok, Thailand", lat: 13.7306, lon: 100.5415, source: "osm" },
    ]);
  });

  it("lists a street once however many segments come back", () => {
    const seg = (lon: number) => feature({ name: "Ang Mo Kio Avenue 3", osm_key: "highway", osm_value: "primary", type: "street", city: "Singapore", countrycode: "SG" }, lon, 1.37);
    expect(photonPlaces([seg(103.84), seg(103.86), seg(103.88)], SG, 6)).toHaveLength(1);
  });

  it("drops railway lines but keeps stations, and says it is a station", () => {
    const places = photonPlaces([
      feature({ name: "Thomson-East Coast Line", osm_key: "railway", osm_value: "subway", countrycode: "SG" }, 103.8, 1.4),
      feature({ name: "Lumphini", osm_key: "railway", osm_value: "station", street: "Rama IV Road", city: "Bangkok", country: "Thailand", countrycode: "TH" }, 100.5457, 13.7256),
    ], TH, 6);
    expect(places.map((p) => [p.name, p.address])).toEqual([["Lumphini", "Station, Rama IV Road, Bangkok, Thailand"]]);
  });

  it("writes Singapore addresses with the postcode and no country twice", () => {
    expect(photonAddress({ housenumber: "53", street: "Ang Mo Kio Avenue 3", district: "Ang Mo Kio", city: "Singapore", postcode: "569933", countrycode: "SG", country: "Singapore" }, "Ang Mo Kio Hub"))
      .toBe("53 Ang Mo Kio Avenue 3, Ang Mo Kio, Singapore 569933");
  });
});

describe("mergeGroups", () => {
  const rows = (tag: string, n: number): Place[] => Array.from({ length: n }, (_, i) => ({ name: `${tag}${i}`, lat: 0, lon: 0 }));
  const names = (ps: Place[]) => ps.map((p) => p.name).join(" ");

  it("keeps room for the second country's matches", () => {
    expect(names(mergeGroups([rows("a", 6), rows("b", 6)]))).toBe("a0 a1 a2 a3 a4 b0 b1 b2");
  });

  it("lets one country fill the list when the other has little or nothing", () => {
    expect(names(mergeGroups([rows("a", 6), rows("b", 1)]))).toBe("a0 a1 a2 a3 a4 a5 b0");
    expect(names(mergeGroups([rows("a", 0), rows("b", 6)]))).toBe("b0 b1 b2 b3 b4 b5");
  });
});

describe("heat map area", () => {
  // the zoom-10 tile under a point
  const tile = (lat: number, lon: number, z = 10) => [
    z,
    Math.floor(((lon + 180) / 360) * 2 ** z),
    Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z),
  ] as const;

  it("fetches tiles over Singapore and Thailand only", () => {
    expect(isHeatTile(...tile(1.3, 103.9))).toBe(true);
    expect(isHeatTile(...tile(13.73, 100.54))).toBe(true);
    expect(isHeatTile(...tile(20.2, 100.1))).toBe(true);
    expect(isHeatTile(...tile(35.7, 139.7))).toBe(false);
  });

  it("keeps Singapore's box and puts a box the same size around a Thai place", () => {
    expect(mapArea({ lat: 1.301, lon: 103.912 })).toBe(AREA);
    const b = mapArea({ lat: 13.73, lon: 100.54 });
    expect(b.north - b.south).toBeCloseTo(AREA.north - AREA.south);
    expect(b.east - b.west).toBeCloseTo(AREA.east - AREA.west);
    expect((b.north + b.south) / 2).toBeCloseTo(13.73);
  });
});
