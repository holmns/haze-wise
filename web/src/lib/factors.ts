// Heat, UV and rain over the session: shown beside the air quality as conditions, never scored. The risk level comes
// from PM2.5 alone (risk.ts). Every hour the session touches counts, and the worst of each value is kept, so a long
// session can't hide a hot hour.

export type FactorValues = { apparentTempC: number | null; uvIndex: number | null; precipProbPct: number | null;
  thunderstorm: boolean };

// WMO weather codes for a thunderstorm, with or without hail
const THUNDER = new Set([95, 96, 99]);

type HourValues = { apparentTempC: number | null; uvIndex: number | null; precipProbPct: number | null;
  weatherCode: number | null };

export function factorValues(hours: HourValues[]): FactorValues {
  const max = (k: "apparentTempC" | "uvIndex" | "precipProbPct") => {
    const xs = hours.map((h) => h[k]).filter((v): v is number => v !== null);
    return xs.length ? Math.max(...xs) : null;
  };
  return {
    apparentTempC: max("apparentTempC"), uvIndex: max("uvIndex"), precipProbPct: max("precipProbPct"),
    thunderstorm: hours.some((h) => h.weatherCode !== null && THUNDER.has(h.weatherCode)),
  };
}
