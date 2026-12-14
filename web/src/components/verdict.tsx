"use client";

import type { ReactNode } from "react";
import { fmt } from "@/lib/format";
import { hazeWarning } from "@/lib/haze";
import { isSingapore } from "@/lib/regions";
import { LEVEL_RANK, LEVELS, neaBand } from "@/lib/risk";
import { describePlan, isActivityPlan, noun } from "@/lib/session";
import { fmtDayTime, fmtTime } from "@/lib/time";
import type { AssessResponse, OptionRow } from "@/lib/types";
import { RangeStrip, ZoneMeter } from "./meters";
import { Card, StatusIcon, StatusPill } from "./ui";

// "Band II Elevated" -> "elevated"
const neaWord = (pm: number) => neaBand(pm).replace(/^Band [IV]+ /, "").toLowerCase();

const tidy = (v: number) => fmt(v, v % 1 ? 1 : 0);

export const CAMS_NOTE = "Google's air quality data is unavailable, so PM2.5 comes from the CAMS model, which reads low in haze.";

export function Caution({ children }: { children: ReactNode }) {
  return (
    <p className="mt-3 flex gap-2 text-[13px] leading-5 text-ink">
      <span className="mt-0.5"><StatusIcon level="Medium" size={15} /></span>
      <span>{children}</span>
    </p>
  );
}

function suggestion(r: AssessResponse): { text: string; option?: OptionRow } {
  const planned = r.planned;
  const n = noun(r.plan);
  const activity = isActivityPlan(r.plan);
  const alts = r.options.filter((o) => o.kind !== "planned" && o.kind !== "skip");
  // the lowest level, then the option nearest the planned start, so tomorrow beats a better day later in the week
  const gap = (o: OptionRow) => Math.abs(o.start - planned.start);
  const best = [...alts].sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || gap(a) - gap(b) || a.runUg - b.runUg)[0];
  if (planned.level === "Low") return { text: "Good to go. The air doesn't call for a change." };
  if (best && LEVEL_RANK[best.level] < LEVEL_RANK[planned.level]) {
    const what = best.kind === "best-start" ? `Starting ${fmtDayTime(best.start, r.timezone)}`
      : best.kind === "shorter" ? (activity ? "Halving the time" : "Running half the distance")
        : best.kind === "easier" && isActivityPlan(best.plan) ? `Dropping to ${best.plan.intensity} intensity`
          : "Slowing down by 1 min/km";
    return { text: `${what} brings it down to ${best.level}.`, option: best };
  }
  if (r.skip.level === "High") {
    return { text: `Even without the ${n}, today's air scores High. Train indoors or pick another day.` };
  }
  return {
    text: `No start in the forecast scores lower than ${planned.level}. ` +
      `Halving the ${activity ? "time" : "distance"} cuts the ${n}'s dose to ${fmt(planned.runUg / 2)} µg.`,
  };
}

// the line under the title, filled from the card's own figures: where the day's PM2.5 sits against the level lines,
// then what the session adds
function summary(r: AssessResponse) {
  const p = r.planned;
  const n = noun(r.plan);
  const [lowCut, highCut] = LEVELS[r.group].map(([top]) => top);
  const day = `Your day's PM2.5 comes to ${fmt(p.cEq)} µg/m³`;
  const where = p.level === "Low" ? `${day}, under the ${tidy(lowCut)} µg/m³ where Medium starts.`
    : p.level === "Medium" ? `${day}, between the ${tidy(lowCut)} µg/m³ where Medium starts and the ${tidy(highCut)} where High does.`
      : `${day}, past the ${tidy(highCut)} µg/m³ where High starts.`;
  const added = p.runUg + p.restUg - r.skip.ug;
  return `${where} The ${n} adds ${fmt(added)} µg to what you breathe in a day.`;
}

function Stat({ label, value, unit, note }: { label: string; value: string; unit: string; note: string }) {
  return (
    // a row beside the air panel on wide screens and phones; a column of three between those
    <div className="flex items-baseline justify-between gap-4 py-2.5 sm:flex-col-reverse sm:justify-end sm:gap-0.5 lg:flex-row lg:items-baseline lg:justify-between lg:gap-4">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-ink">{label}</div>
        <div className="text-xs leading-[18px] text-ink-2">{note}</div>
      </div>
      <div className="shrink-0 whitespace-nowrap text-right sm:text-left lg:text-right">
        <span className="text-[20px] leading-7 font-semibold text-ink tnum">{value}</span>
        {unit && <span className="ml-0.5 text-[13px] text-ink-2">{unit}</span>}
      </div>
    </div>
  );
}

// heat, UV and rain at their worst during the session: plain readings for planning, with no level of their own
function Conditions({ r }: { r: AssessResponse }) {
  const f = r.planned.factors;
  const n = noun(r.plan);
  const none = "No forecast for these hours.";
  return (
    <div className="flex flex-col bg-surface px-5 py-4 sm:px-6">
      <h2 className="text-[13px] font-semibold text-ink">Conditions during the {n}</h2>
      <p className="mt-0.5 text-xs text-ink-2">For planning. They don&apos;t change the risk level.</p>
      <div className="mt-1 grid divide-y divide-[var(--border)] sm:grid-cols-3 sm:gap-6 sm:divide-y-0 lg:grid-cols-1 lg:gap-0 lg:divide-y">
        <Stat label="Feels like" value={fmt(f.apparentTempC, 1)} unit="°C"
          note={f.apparentTempC === null ? none : "At its hottest, from heat and humidity."} />
        <Stat label="UV index" value={f.uvIndex === null ? "–" : tidy(f.uvIndex)} unit=""
          note={f.uvIndex === null ? none : f.uvIndex < 0.5 ? `The sun is down or low for the whole ${n}.` : "At its strongest."} />
        <Stat label="Chance of rain" value={fmt(f.precipProbPct)} unit="%"
          note={f.precipProbPct === null ? none : f.thunderstorm
            ? `A thunderstorm is forecast. Check ${isSingapore(r.place) ? "NEA" : "local"} lightning alerts.`
            : "The highest hour."} />
      </div>
    </div>
  );
}

export function Verdict({ r, onApply }: { r: AssessResponse; onApply: (o: OptionRow) => void }) {
  const p = r.planned;
  const s = suggestion(r);
  const n = noun(r.plan);
  const [lowCut, highCut] = LEVELS[r.group].map(([top]) => top);
  const pmMax = Math.max(highCut * 4 / 3, r.band.p90.cEq * 1.1, p.cEq * 1.1);
  const haze = hazeWarning(r, p.start);

  return (
    <Card className="overflow-hidden">
      <div className="px-5 pt-5 pb-4 sm:px-6">
        <div className="flex items-center gap-3">
          <StatusIcon level={p.level} size={34} />
          <h1 className="text-[28px] leading-none font-semibold tracking-[-0.02em] text-ink sm:text-[34px]">{p.level} air risk</h1>
        </div>
        <p className="mt-3 max-w-[66ch] text-[15px] leading-6 text-ink">{summary(r)}</p>
        <p className="mt-1 text-sm leading-5 text-ink-2">
          {r.place.name}, {fmtDayTime(p.start, r.timezone)} to {fmtTime(p.end, r.timezone)}.{" "}
          {describePlan(r.plan, r.activity)}
          {r.group === "vulnerable" ? ", with the stricter levels for vulnerable groups." : "."}
        </p>
        {r.pmSource === "cams" && <Caution>{CAMS_NOTE}</Caution>}
        {haze && <Caution>{haze}</Caution>}
      </div>

      {/* hairlines between cells: the grid's 1px gaps show its border-coloured background */}
      <div className="grid gap-px border-t border-line bg-[var(--border)] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-3 bg-surface px-5 py-4 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-ink">Personal air quality</h2>
            <StatusPill level={p.level} size="sm" />
          </div>
          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-[30px] leading-9 font-semibold tracking-[-0.01em] text-ink">{fmt(p.cEq)}</span>
              <span className="text-sm text-ink-2">µg/m³</span>
            </div>
            <div className="text-xs text-ink-2">Your day&apos;s PM2.5, {n} included</div>
          </div>
          <ZoneMeter label={`Your day's PM2.5 ${fmt(p.cEq)} µg/m³`} domain={[0, pmMax]} value={p.cEq}
            band={[r.band.p10.cEq, r.band.p90.cEq]}
            zones={[{ to: lowCut, level: "Low" }, { to: highCut, level: "Medium" }, { to: Infinity, level: "High" }]}
            ticks={[{ v: lowCut, label: tidy(lowCut) }, { v: highCut, label: fmt(highCut) }]} />
          <p className="text-[13px] leading-5 text-ink-2">
            {`Air during the ${n} averages ${fmt(p.runPmMean)} µg/m³. Its worst hour is ${neaWord(p.runPmMaxHour)} on ` +
              `${isSingapore(r.place) ? "NEA's" : "Singapore NEA's"} 1-hour bands.`}
          </p>
        </div>
        <Conditions r={r} />
      </div>

      <div className="flex flex-col gap-3 border-t border-line bg-surface-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="text-sm leading-5 text-ink">{s.text}</p>
        {s.option && (
          <button
            type="button"
            onClick={() => onApply(s.option!)}
            className="h-8 shrink-0 self-start rounded-lg border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink transition-colors hover:border-axis sm:self-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Plan this instead
          </button>
        )}
      </div>
    </Card>
  );
}

function Swatch({ color, opacity = 1 }: { color: string; opacity?: number }) {
  return <span className="inline-block size-2.5 shrink-0 rounded-[2px]" style={{ background: color, opacity }} />;
}

function DayBar({ label, parts, total, max }: {
  label: string; parts: { v: number; color: string; opacity?: number }[]; total: number; max: number;
}) {
  const shown = parts.filter((x) => x.v > 0);
  return (
    <>
      <span className="text-[13px] text-ink-2">{label}</span>
      <div className="flex h-4 gap-0.5" role="img" aria-label={`${label}, ${fmt(total)} µg`}>
        {shown.map((x, i) => (
          <div key={i} className={`h-full ${i === shown.length - 1 ? "rounded-r" : ""}`}
            style={{ width: `${(x.v / max) * 100}%`, minWidth: 2, background: x.color, opacity: x.opacity ?? 1 }} />
        ))}
      </div>
      <span className="text-right text-sm font-semibold text-ink tnum">{fmt(total)} µg</span>
    </>
  );
}

export function DoseCard({ r }: { r: AssessResponse }) {
  const p = r.planned;
  const n = noun(r.plan);
  const activity = isActivityPlan(r.plan);
  const minutes = Math.round(p.ve.minutes);
  const restingLmin = (p.vDayM3 / 1440) * 1000;
  const withRun = p.runUg + p.restUg;
  const atRest = Math.max(0, r.skip.ugInRunSlot);
  const max = Math.max(withRun, r.skip.ug, 1);
  const REST = "var(--muted)";
  return (
    <Card>
      <div className="px-5 pt-4 pb-1 sm:px-6">
        <h2 className="text-[15px] font-semibold leading-6 text-ink">PM2.5 you breathe in</h2>
      </div>
      <div className="grid gap-x-10 gap-y-6 px-5 pt-3 pb-5 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
        <div>
          <div className="text-[13px] text-ink-2">During the {n}</div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-[30px] leading-9 font-semibold tracking-[-0.01em] text-ink">{fmt(p.runUg)}</span>
            <span className="text-sm text-ink-2">µg</span>
          </div>
          <div className="mt-2 max-w-80">
            <RangeStrip lo={r.band.p10.runUg} hi={r.band.p90.runUg} value={p.runUg} unit=" µg"
              label={`Likely between ${fmt(r.band.p10.runUg)} and ${fmt(r.band.p90.runUg)} µg`} />
          </div>
          <p className="mt-3 text-[13px] leading-5 text-ink-2">
            You breathe {fmt(p.veUsed)} litres a minute {activity ? "during the session" : "while running"}, about {fmt(p.veUsed / restingLmin)} times your
            average over a day{r.group === "vulnerable" ? ". Vulnerable settings take the high end of the likely range" : ""}.
          </p>
        </div>
        <div>
          <div className="text-[13px] text-ink-2">Your whole day</div>
          <div className="mt-2.5 grid grid-cols-[6.5rem_minmax(0,1fr)_4.5rem] items-center gap-x-3 gap-y-2.5">
            <DayBar label={`With the ${n}`} total={withRun} max={max}
              parts={[{ v: p.restUg, color: REST }, { v: p.runUg, color: "var(--accent)" }]} />
            <DayBar label="If you skip it" total={r.skip.ug} max={max}
              parts={[{ v: p.restUg, color: REST }, { v: atRest, color: "var(--accent)", opacity: 0.35 }]} />
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2 tnum">
            <span className="inline-flex items-center gap-1.5"><Swatch color={REST} />Rest of the day, {fmt(p.restUg)} µg</span>
            <span className="inline-flex items-center gap-1.5"><Swatch color="var(--accent)" />Your {n}, {fmt(p.runUg)} µg</span>
            <span className="inline-flex items-center gap-1.5">
              <Swatch color="var(--accent)" opacity={0.35} />Same {minutes} min at rest, {fmt(atRest)} µg
            </span>
          </div>
          <p className="mt-3 text-[13px] leading-5 text-ink-2">
            The {n} adds <span className="font-semibold text-ink">{fmt(withRun - r.skip.ug)} µg</span> to your day. That&apos;s
            the {fmt(p.runUg)} µg you breathe {activity ? "in the session" : "running"}, less the {fmt(atRest)} µg you&apos;d breathe anyway sitting out
            those {minutes} minutes.
          </p>
        </div>
      </div>
    </Card>
  );
}
