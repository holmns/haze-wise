// Hourly PM2.5 from Google's Air Quality API (GOOGLE_MAPS_API_KEY in web/.env): the hours since local midnight, the
// current hour and up to 96 hours ahead. It starts from monitoring stations, so it tracks NEA's readings in haze where the
// CAMS forecast doesn't: at East Coast Park on 17 Oct 2026 it missed NEA's east reading by 19 µg/m³ on average over
// 30 hours, CAMS by 55. About 10 hours out it has eased back to a global model, CAMS-like, and misses haze again.
import "server-only";

const API = "https://airquality.googleapis.com/v1";
const HOUR_MS = 3_600_000;
const FORECAST_HOURS = 96;

export type GooglePm = { pm25: Map<number, number>; now: { t: number; pm25: number } | null };

type GoogleHour = {
  dateTime?: string;
  pollutants?: { code: string; concentration?: { value: number; units: string } }[];
};

class GoogleHttpError extends Error {
  constructor(path: string, readonly status: number, body: string) {
    super(`Google Air Quality ${path} HTTP ${status}: ${body.slice(0, 200)}`);
  }
}

async function post(path: string, key: string, body: object) {
  const res = await fetch(`${API}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new GoogleHttpError(path, res.status, await res.text());
  return res.json();
}

// Past the end of its forecast Google answers 400 "invalid argument", or sometimes 500
const pastForecast = (e: unknown) => e instanceof GoogleHttpError && (e.status === 400 || e.status === 500);

// The forecast stops at the same hour everywhere: the end of Google's latest model run. That is normally 96 hours
// out, but when a run is late it is less (86 hours on 15 Dec 2026), and a period reaching past it is refused whole.
// Google is slow to refuse, up to 8 s, so the end isn't searched for on a visitor's request: it is remembered, used
// as is, and checked again in the background at most once an hour. The server finds it at start (instrumentation.ts).

// the last hour ahead with a forecast, above lo and below hi, given has(h) for one hour h ahead: has(lo) held (or lo
// is 0) and has(hi) failed. Each round asks up to `fan` hours at once, so a search from scratch takes two rounds
export async function reachSearch(has: (h: number) => Promise<boolean>, lo: number, hi: number, fan = 11) {
  while (hi - lo > 1) {
    const step = Math.ceil((hi - lo) / (fan + 1));
    const hs: number[] = [];
    for (let h = lo + step; h < hi; h += step) hs.push(h);
    const ok = await Promise.all(hs.map(has));
    // the hours with a forecast come first, so the first refusal bounds the end
    const miss = ok.indexOf(false);
    if (miss === -1) lo = hs[hs.length - 1];
    else {
      hi = hs[miss];
      if (miss > 0) lo = hs[miss - 1];
    }
  }
  return lo;
}

// hours of forecast ahead, given known, the hours ahead of the end found before (0 for none). Google doesn't drop
// hours it had, so with a known end one probe past it usually settles it
export async function findReach(has: (h: number) => Promise<boolean>, known: number) {
  if (await has(FORECAST_HOURS)) return FORECAST_HOURS;
  if (known >= 1 && known < FORECAST_HOURS - 1) {
    if (!(await has(known + 1))) return known;
    return reachSearch(has, known + 1, FORECAST_HOURS);
  }
  return reachSearch(has, 0, FORECAST_HOURS);
}

// on globalThis, so instrumentation.ts and the API routes share it even when they are bundled apart
type Reach = { end: number | null; checked: number; search: Promise<void> | null };
const g = globalThis as typeof globalThis & { __hazewiseGoogleReach?: Reach };
const state = (g.__hazewiseGoogleReach ??= { end: null, checked: -1, search: null });

// hours of forecast ahead of the clock hour, from the remembered end
const reachFrom = (hour: number) => (state.end === null ? 0 : Math.min(FORECAST_HOURS, state.end / 3600 - hour));

// finds the end again, once per clock hour; a failure is logged and the next lookup tries again
function refresh(key: string, location: object, hour: number): Promise<void> {
  if (state.checked === hour && state.search) return state.search;
  state.checked = hour;
  const has = (h: number) =>
    post("forecast:lookup", key, { location, pageSize: 1, dateTime: new Date((hour + h) * HOUR_MS).toISOString() })
      .then(() => true, (e) => (pastForecast(e) ? false : Promise.reject(e)));
  const search = findReach(has, Math.max(0, reachFrom(hour))).then((h) => {
    if (h < 1) throw new Error("Google Air Quality has no forecast hours");
    const end = (hour + h) * 3600;
    if (h < FORECAST_HOURS && end !== state.end) {
      console.warn(`Google's PM2.5 forecast ends ${new Date(end * 1000).toISOString()}, ${h} hours ahead; its latest run is late`);
    }
    state.end = end;
  });
  search.catch((e) => {
    console.error("Couldn't find where Google's forecast ends:", e);
    if (state.search === search) state.search = null;
  });
  state.search = search;
  return search;
}

// start-up: learn the end before the first visitor asks (any place will do, the end is the same everywhere)
export function warmGoogleForecast() {
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (key) refresh(key, { latitude: 1.3, longitude: 103.9 }, Math.floor(Date.now() / HOUR_MS)).catch(() => {});
}

// the hourly forecast from the next hour to the end of Google's latest run, at most 96 hours
async function forecast(key: string, location: object, hour: number, extraComputations: string[]) {
  const lookup = (hours: number) => post("forecast:lookup", key, {
    location, pageSize: FORECAST_HOURS, extraComputations,
    period: { startTime: new Date((hour + 1) * HOUR_MS).toISOString(), endTime: new Date((hour + hours) * HOUR_MS).toISOString() },
  });
  const known = reachFrom(hour);
  if (known >= 2) {
    // the end found earlier still holds, at worst a few hours short of a newer run; check it after this lookup
    refresh(key, location, hour).catch(() => {});
    return lookup(known);
  }
  await refresh(key, location, hour);
  const hours = reachFrom(hour);
  if (hours < 1) throw new Error("Google Air Quality has no forecast ahead");
  return lookup(hours);
}

function pm25Of(h: GoogleHour) {
  const c = h.pollutants?.find((p) => p.code === "pm25")?.concentration;
  return c && c.units === "MICROGRAMS_PER_CUBIC_METER" && Number.isFinite(c.value) ? c.value : null;
}

const cache = new Map<string, Promise<GooglePm>>();

// null without a key; rejects if Google fails, so the caller can fall back and say so
export function googlePm25(lat: number, lon: number): Promise<GooglePm> | null {
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!key) return null;
  // ~1 km cells: Google's grid is 500 m, and venues near each other share one set of calls
  const location = { latitude: Math.round(lat * 100) / 100, longitude: Math.round(lon * 100) / 100 };
  const hour = Math.floor(Date.now() / HOUR_MS);
  const k = `${location.latitude}|${location.longitude}|${hour}`;
  let p = cache.get(k);
  if (!p) {
    const extraComputations = ["POLLUTANT_CONCENTRATION"];
    p = (async () => {
      // history counts back from the last whole hour, so 25 reaches local midnight anywhere; the forecast can't
      // start before the next hour, so the current hour comes from current conditions
      const [hist, cur, fc] = await Promise.all([
        post("history:lookup", key, { location, hours: 25, pageSize: 25, extraComputations }),
        post("currentConditions:lookup", key, { location, extraComputations }),
        forecast(key, location, hour, extraComputations),
      ]);
      const pm25 = new Map<number, number>();
      for (const h of [...(hist.hoursInfo ?? []), cur, ...(fc.hourlyForecasts ?? [])] as GoogleHour[]) {
        const v = pm25Of(h);
        if (v !== null && h.dateTime) pm25.set(Date.parse(h.dateTime) / 1000, v);
      }
      if (!pm25.size) throw new Error("Google Air Quality returned no PM2.5");
      const nowV = pm25Of(cur);
      return { pm25, now: cur.dateTime && nowV !== null ? { t: Date.parse(cur.dateTime) / 1000, pm25: nowV } : null };
    })();
    cache.set(k, p);
    p.catch(() => cache.delete(k));
    for (const old of cache.keys()) if (!old.endsWith(`|${hour}`)) cache.delete(old);
  }
  return p;
}
