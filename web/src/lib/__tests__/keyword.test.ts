import { describe, expect, it } from "vitest";
import { keywordMatch } from "../activities";

const name = (t: string) => {
  const m = keywordMatch(t);
  return m && (m.familyName ?? m.name);
};

describe("keywordMatch", () => {
  it("finds a family named in the text", () => {
    expect(keywordMatch("badminton doubles for 90 min")?.family).toBe("badminton");
    expect(keywordMatch("10 km run tonight at 8pm")?.family).toBe("running");
  });

  it("reads multi-word aliases, then falls back to the full-text index", () => {
    expect(keywordMatch("Muay Thai class")?.family).toBe("martial_arts");
    expect(name("hatha yoga")).toMatch(/Yoga/);
  });

  it("finds nothing in numbers and filler", () => {
    expect(keywordMatch("90 min tonight")).toBeNull();
  });
});
