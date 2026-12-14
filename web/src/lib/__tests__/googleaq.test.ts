import { describe, expect, it } from "vitest";
import { findReach } from "../googleaq";

// Google's forecast ending `end` hours ahead; records each round of probes asked at once
function google(end: number) {
  const asked: number[] = [];
  return { asked, has: async (h: number) => (asked.push(h), h <= end) };
}

describe("findReach", () => {
  it("is one probe when Google has the full 96 hours", async () => {
    const g = google(96);
    expect(await findReach(g.has, 0)).toBe(96);
    expect(g.asked).toEqual([96]);
  });

  it("finds the end of a late run from scratch in a few dozen probes", async () => {
    for (const end of [0, 1, 11, 12, 47, 86, 95]) {
      const g = google(end);
      expect(await findReach(g.has, 0)).toBe(end);
      expect(g.asked.length).toBeLessThanOrEqual(1 + 11 + 11);
    }
  });

  it("confirms an end it knew with one probe past it", async () => {
    const g = google(86);
    expect(await findReach(g.has, 86)).toBe(86);
    expect(g.asked).toEqual([96, 87]);
  });

  it("follows a newer run that reaches past the known end", async () => {
    expect(await findReach(google(92).has, 86)).toBe(92);
    expect(await findReach(google(87).has, 86)).toBe(87);
  });
});
