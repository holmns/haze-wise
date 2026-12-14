"use client";

import { useEffect, useId, useState } from "react";
import type { Place } from "@/lib/types";
import { MAP_ENABLED } from "./gmaps";
import { currentPosition, LocateIcon, MapIcon, PlacePicker, reversePlace, useGeoPermission } from "./place-picker";
import { inputClass, Spinner } from "./ui";

const chipClass = "inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-xs font-medium " +
  "text-ink-2 transition-colors hover:border-line-strong hover:text-ink disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-accent";

const OSM_COPYRIGHT = "https://www.openstreetmap.org/copyright";

export function PlaceSearch({ value, onChange }: { value: Place; onChange: (p: Place) => void }) {
  const id = useId();
  // what the user is typing; null shows the chosen place
  const [draft, setDraft] = useState<string | null>(null);
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const geo = useGeoPermission();
  const [picking, setPicking] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const text = draft ?? value.name;
  // matches in the chosen place's country come first
  const near = `${value.lat.toFixed(3)},${value.lon.toFixed(3)}`;

  useEffect(() => {
    const q = draft?.trim() ?? "";
    if (q.length < 2) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/places?q=${encodeURIComponent(q)}&near=${near}`, { signal: ctrl.signal });
        const body = await r.json();
        setFailed(!r.ok);
        setResults(body.places ?? []);
        setActive(0);
        setOpen(true);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setFailed(true);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [draft, near]);

  const useLocation = async () => {
    setLocating(true);
    setLocateError(null);
    try {
      const { lat, lon } = await currentPosition();
      onChange(await reversePlace(Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5));
    } catch (e) {
      setLocateError((e as Error).message);
    } finally {
      setLocating(false);
    }
  };

  const choose = (p: Place) => {
    setLocateError(null);
    onChange(p);
    setDraft(null);
    setOpen(false);
  };

  return (
    <div className="relative">
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          className={`${inputClass} pr-9`}
          value={text}
          placeholder="Search a park or address"
          onChange={(e) => {
            setDraft(e.target.value);
            if (e.target.value.trim().length < 2) {
              setResults([]);
              setOpen(false);
            }
          }}
          onFocus={(e) => e.target.select()}
          onBlur={() => setTimeout(() => {
            setOpen(false);
            setDraft(null);
          }, 120)}
          onKeyDown={(e) => {
            if (!open || !results.length) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(results.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(results[active]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted">
          {loading ? <Spinner /> : (
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
              <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          )}
        </span>
      </div>
      {open && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-line bg-surface py-1 shadow-[0_8px_24px_rgba(11,11,11,0.12)]"
        >
          {results.length === 0 && (
            <li className="px-3 py-2 text-[13px] text-ink-2">{failed ? "Place search is unavailable." : "No matches in Singapore or Thailand."}</li>
          )}
          {results.map((p, i) => (
            <li
              key={`${p.name}-${p.lat}-${p.lon}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(p);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-2 ${i === active ? "bg-surface-2" : ""}`}
            >
              <div className="truncate text-sm text-ink">{p.name}</div>
              {p.address && p.address !== p.name && <div className="truncate text-xs text-ink-2">{p.address}</div>}
            </li>
          ))}
          {results.some((p) => p.source === "osm") && (
            <li role="presentation" className="border-t border-line px-3 pt-1.5 pb-1 text-[11px] text-muted">
              ©{" "}
              <a href={OSM_COPYRIGHT} target="_blank" rel="noreferrer" className="underline decoration-axis underline-offset-2 hover:text-ink"
                onMouseDown={(e) => e.preventDefault()}>OpenStreetMap contributors</a>
            </li>
          )}
        </ul>
      )}
      {(geo !== "denied" && geo !== "unsupported" || MAP_ENABLED) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {geo !== "denied" && geo !== "unsupported" && (
            <button type="button" className={chipClass} onClick={useLocation} disabled={locating}>
              {locating ? <Spinner /> : <LocateIcon size={13} />}Current location
            </button>
          )}
          {MAP_ENABLED && (
            <button type="button" className={chipClass} onClick={() => setPicking(true)}>
              <MapIcon size={13} />Pick on map
            </button>
          )}
        </div>
      )}
      {locateError && <p role="alert" className="mt-1.5 text-xs text-danger-ink">{locateError}</p>}
      {picking && (
        <PlacePicker initial={value} geo={geo} onClose={() => setPicking(false)} onChoose={(p) => {
          setPicking(false);
          choose(p);
        }} />
      )}
      <p className="mt-1.5 text-xs text-ink-2 tnum">
        {Math.abs(value.lat).toFixed(4)}° {value.lat >= 0 ? "N" : "S"}, {Math.abs(value.lon).toFixed(4)}° {value.lon >= 0 ? "E" : "W"}
        {value.source === "onemap" && <span className="text-muted">, from OneMap</span>}
        {value.source === "osm" && (
          <span className="text-muted">
            , from <a href={OSM_COPYRIGHT} target="_blank" rel="noreferrer" className="underline decoration-axis underline-offset-2 hover:text-ink">OpenStreetMap</a>
          </span>
        )}
      </p>
    </div>
  );
}
