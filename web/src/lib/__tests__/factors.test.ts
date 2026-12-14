import { describe, expect, it } from "vitest";
import { factorValues } from "../factors";

const hour = (apparentTempC: number | null, uvIndex: number | null, precipProbPct: number | null, weatherCode: number | null = 0) =>
  ({ apparentTempC, uvIndex, precipProbPct, weatherCode });

describe("factorValues", () => {
  it("keeps the worst hour of each value", () => {
    expect(factorValues([hour(30, 2, 10), hour(34.5, 7, 40), hour(31, 1, 80)]))
      .toEqual({ apparentTempC: 34.5, uvIndex: 7, precipProbPct: 80, thunderstorm: false });
  });

  it("flags a thunderstorm in any hour and leaves missing values null", () => {
    expect(factorValues([hour(null, null, null, 95), hour(null, null, null)]))
      .toEqual({ apparentTempC: null, uvIndex: null, precipProbPct: null, thunderstorm: true });
  });
});
