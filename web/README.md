# HazeWise run and activity planner

A dashboard for planning a run, or any other outdoor activity. It takes a place, a start time, the activity and the
person, and returns a Low, Medium or High risk level with the reasons, the PM2.5 the session puts in your lungs, and
safer start times.

```
npm install
cp .env.example .env   # then paste your keys in
npm run dev            # http://localhost:3000
npm test               # model ports checked against the notebooks' outputs
```

Needs Node 22.13 or later, for the built-in `node:sqlite` that reads `../hazewise.db`.

The activity box takes plain words ("badminton doubles for 90 min", "Muay Thai class", "10 km run tonight at 8pm at
7:00/km"). The whole text is embedded with `openai/text-embedding-3-large` through OpenRouter and matched to the
closest Compendium description by cosine similarity (`activities.embedding`). Rows within 0.06 of the closest count
as ties: a family row (badminton, cycling, ...) wins them, so the intensity can be switched, and otherwise the row
whose effort matches the text's intensity, or moderate ("kayaking" -> Kayaking, moderate effort). Keyword rules read the duration, distance, pace,
start time and intensity words. Any row under Running goes to the pace model, never its MET; anything else to the MET
model. Below 0.35 similarity the text says "Activity not found" and still shows the forecast; below 0.45 the match
comes with a note to check it.

The place box searches Singapore and Thailand. Both come from OpenStreetMap through Photon (photon.komoot.io), which
needs no key. Set `ONEMAP_TOKEN` and Singapore comes from OneMap instead, falling back to Photon when the token has
expired. OneMap now answers 401 without one, and its tokens last three days. The form's day and time follow the
place's time zone, Asia/Bangkok for Thailand.

## Where each part comes from

| Part | Notebook | Code |
|---|---|---|
| Breathing rate (VE) for a pace, profile and history | `calculate-ve.ipynb` | `src/lib/ve.ts`, `src/lib/ve-model.json` |
| VE for other activities: MET → VO2 → VE | `calculate-ve-others.ipynb` | `src/lib/ve-others.ts`, `src/lib/ve-others-model.json` |
| Activity lookup in `hazewise.db` (embedding search, families) | (app only) | `src/lib/activities.ts`, `src/lib/embed.ts` |
| Free text → activity, intensity, duration, start | (app only) | `src/lib/parse.ts`, `src/lib/lookup.ts` |
| Summary under the risk title (a template) | (app only) | `src/components/verdict.tsx` |
| Place search, map picker and current location | (app only) | `src/lib/places.ts`, `src/lib/photon.ts`, `src/components/place-picker.tsx` |
| Hourly weather from Open-Meteo | `air-weather-api.ipynb` | `src/lib/openmeteo.ts` |
| Hourly PM2.5 from Google's Air Quality API, CAMS as fallback; NEA's PSI | (app only) | `src/lib/googleaq.ts`, `src/lib/conditions.ts`, `src/lib/nea.ts` |
| PM2.5 dose, day-equivalent PM2.5, risk level, alternatives | `assess-risk.ipynb` | `src/lib/risk.ts`, `src/lib/plan.ts` |
| Heat, UV and rain readings, venue search, nearby venues | `detect.ipynb` | `src/lib/factors.ts`, `src/lib/onemap.ts`, `src/lib/venues.ts` |
| PM2.5 heat map under the nearby venues | (app only) | `src/lib/airmap.ts`, `src/lib/aqtiles.ts`, `src/components/air-map.tsx` |

The risk level comes from PM2.5 alone. Heat, UV and rain are shown beside it and don't change it.

`ve-model.json` holds the coefficients `calculate-ve.ipynb` fits in §8, exported at full precision. If the notebook's
model changes, re-export it by running the notebook's code cells and dumping `MODELS`, `BAND`, `RAMP_LAG_KMH` and
`RANGE`. `ve-others-model.json` and `__tests__/ve-others.golden.json` are written by `calculate-ve-others.ipynb` §9
when it runs. The golden files in `src/lib/__tests__` come from the notebooks' own functions.

## Where the app differs from the notebooks

- PM2.5 comes from Google's Air Quality API (`GOOGLE_MAPS_API_KEY`): the hours since midnight, now, and up to 96 hours
  ahead. The forecast ends where Google's latest model run ends, the same hour everywhere, and Google refuses a request
  past it. When a run is late that is sooner (86 hours on 15 Dec 2026). The server finds the end at start
  (`src/instrumentation.ts`), asks Google only that far, and checks again in the background at most once an hour: one
  probe an hour while the app is in use, two when the run is late. The notebooks use Open-Meteo's CAMS forecast, which read about a third of NEA's level in the October 2026
  haze; the app falls back to it, with a warning, if Google fails. Google's forecast eases back to a global model about
  10 hours out, so a plan more than 12 hours away gets a haze warning while NEA's PSI is above 100 or PM2.5 is above
  55 µg/m³. Each assessment costs 3 Google calls plus up to 3 per nearby venue (free up to 10,000 a month).
- The rest of the day is set as hours outdoors besides the session (0 to 24, half-hour steps), spread evenly over the
  day, with indoor time counted as clean air. `assess-risk.ipynb` takes `INDOOR_RATIO`, a share of outdoor PM2.5.
- The app finds the activity by embedding search. `calculate-ve-others.ipynb` §2 still matches aliases, family names
  and full-text search, so the two can pick different rows for the same text. When OpenRouter is down or the key is
  missing, the app falls back to the notebook's way: a family alias in the text, else the top full-text hit.
- Heat, UV and rain don't score. `detect.ipynb` turns them into levels; the app shows the worst hour the session
  touches as a reading.
- Best start per day picks the lowest level first, then the lowest dose.
- NParks venues are limited to fitness areas, multipurpose courts and shelters. The nearest features of any class are
  car parks and notice boards. NParks venues are never counted as indoor.
- The nearby-venues card has a Google Map with Google's PM2.5 heat map for the current hour and a pin per venue at its
  level for your start time. Google's terms require their Air Quality tiles on a Google Map, which needs a browser key
  (`NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`); without one the card shows the list only. Google publishes no scale for the
  PM2.5 palette, so the legend's colours are tile pixels read where `currentConditions` gave the PM2.5, from 4 µg/m³
  (Sydney) to 311 (Palangka Raya) on 17 Oct 2026. The tiles have faint seams where Google renders neighbouring tiles
  apart.
- The indoor guess drops "swimming" and "pool", since ActiveSG pools are outdoor, and adds "sport centre".

## API

- `POST /api/activity` takes `{ text }` and returns what the text says (intensity, minutes, distance, pace, start), the
  database match (`run`, `activity` with its Compendium code and MET, or `not-found`) and the closest row's cosine
  `similarity`. If OpenRouter can't embed the text, the match comes from keywords with a `note` saying so.
- `POST /api/assess` takes the plan and returns the planned session, the hourly forecast, the same session at every
  start from 05:00 to 21:00, and the change options. A plan is a run (`pace`, `distanceKm`) or an activity
  (`kind: "activity"`, `code` or `family` + `intensity`, `minutes`). An activity with no match returns `found: false`
  with the forecast only.
- `GET /api/places?q=&near=lat,lon` searches Singapore and Thailand, the country of `near` first, eight rows at most
  with three kept for the other country when it has matches. Photon answers are cached for a day.
- `GET /api/places/reverse?lat=&lon=` names a point picked on the map or read from the device, from Photon's reverse
  lookup. Outside Singapore and Thailand it answers 422.
- `POST /api/venues` scores the planned run at nearby ActiveSG and NParks venues. The data.gov.sg files are cached in
  `.cache/` after the first download, or the temp folder on Vercel. Outside Singapore it returns none.
- `GET /api/aq-tiles/{z}/{x}/{y}` returns one of Google's PM2.5 heatmap tiles (`PM25_INDIGO_PERSIAN`, the current
  hour) as a PNG. It serves only zooms 10 to 12 over Singapore, Johor's south and Batam, and over Thailand. Each map
  stays in a box of about 180 tiles: that Singapore box, or one the same size around a Thai place. Tiles are kept
  until the clock hour turns, which is as long as Google allows, and at most 1,500 are fetched from Google an hour,
  since Thailand alone has about 20,000. Closer in, the map enlarges the zoom-12 tile.

## Deploying

The app runs on Vercel as the project `haze-wise` ([haze-wise.vercel.app](https://haze-wise.vercel.app)). Each push to
`main` deploys, with `web/` as the root directory. Before this it ran on an IBM LinuxONE VM; see the git history for
that setup.

`next.config.ts` traces files from the repo root, so `hazewise.db` (73 MB) ships with the routes that read it:
`/api/activity`, `/api/assess` and `/api/venues`. A function's disk is read-only apart from the temp folder, so the
venue files go there and last as long as the instance.

Environment variables are set in the Vercel project, for Production and Preview:

| Key | Used by | Restriction |
|---|---|---|
| `GOOGLE_MAPS_API_KEY` | the server, for the Air Quality API | no referrer restriction, since server requests send no `Referer` and Google would block them |
| `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` | the browser, for the Maps JavaScript API | that API only, from `https://haze-wise.vercel.app/*` and `http://localhost:3000/*` |
| `OPENROUTER_API_KEY` | the server, for activity embeddings | none; without it the lookup falls back to keywords |
| `ONEMAP_TOKEN` | the server, optional Singapore place search | none; without it Photon answers |

`NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` is compiled into the page, so changing it takes a redeploy.
