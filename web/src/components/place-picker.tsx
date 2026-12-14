"use client";

// Choosing a place by moving a map under a fixed centre pin, and "Current location" from the device. Both name the
// point through /api/places/reverse, which also turns away points outside Singapore and Thailand.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Place } from "@/lib/types";
import { KEY, loadMaps, mapStyle, prefersDark } from "./gmaps";
import { Spinner } from "./ui";

export type GeoPermission = "granted" | "prompt" | "denied" | "unsupported";

// whether the browser can give a location and hasn't been told not to; follows changes made in site settings
export function useGeoPermission(): GeoPermission {
  // client-only (the dashboard renders without SSR), so navigator is there on the first render
  const [state, setState] = useState<GeoPermission>(() => ("geolocation" in navigator ? "prompt" : "unsupported"));
  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    let status: PermissionStatus | null = null;
    const update = () => status && setState(status.state as GeoPermission);
    navigator.permissions?.query({ name: "geolocation" }).then((s) => {
      status = s;
      update();
      s.addEventListener("change", update);
    }).catch(() => {});
    return () => status?.removeEventListener("change", update);
  }, []);
  return state;
}

export async function reversePlace(lat: number, lon: number, signal?: AbortSignal): Promise<Place> {
  const r = await fetch(`/api/places/reverse?lat=${lat}&lon=${lon}`, { signal });
  const body = await r.json();
  if (!r.ok) throw new Error(body.error ?? "That place couldn't be looked up.");
  return body.place as Place;
}

export function currentPosition(): Promise<{ lat: number; lon: number }> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => reject(new Error(e.code === e.PERMISSION_DENIED ? "Location access was turned down."
        : "Your location couldn't be found. Try again or search instead.")),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  });
}

export function LocateIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className="shrink-0">
      <circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="8" cy="8" r="1.6" fill="currentColor" />
      <path d="M8 1v2.5M8 12.5V15M1 8h2.5M12.5 8H15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function MapIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className="shrink-0">
      <path d="M1.5 3.5l4-1.5 5 2 4-1.5v10l-4 1.5-5-2-4 1.5z M5.5 2v10 M10.5 4v10" fill="none" stroke="currentColor"
        strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

type Preview = { status: "loading" } | { status: "ok"; place: Place } | { status: "error"; message: string };

export function PlacePicker({ initial, geo, onClose, onChoose }: {
  initial: Place; geo: GeoPermission; onClose: () => void; onChoose: (p: Place) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview>({ status: "ok", place: initial });
  const [locating, setLocating] = useState(false);
  const chooseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!KEY) return;
    let cancelled = false;
    loadMaps(KEY, () => setLoadError("Google Maps turned down the key, so the map can't show."))
      .then(() => google.maps.importLibrary("maps") as Promise<google.maps.MapsLibrary>)
      .then(({ Map }) => {
        if (cancelled || !box.current) return;
        const dark = prefersDark();
        const m = new Map(box.current, {
          center: { lat: initial.lat, lng: initial.lon }, zoom: 15, minZoom: 5, maxZoom: 19,
          styles: mapStyle(dark), backgroundColor: dark ? "#1f1f1d" : "#efeee9",
          disableDefaultUI: true, zoomControl: true, gestureHandling: "greedy", clickableIcons: false,
        });
        // a tap moves the pin there
        m.addListener("click", (e: google.maps.MapMouseEvent) => e.latLng && m.panTo(e.latLng));
        setMap(m);
      })
      .catch(() => !cancelled && setLoadError("Google Maps didn't load. Check the connection and try again."));
    return () => {
      cancelled = true;
    };
    // the map opens once, on the place the form had
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // name the point under the pin once the map stops moving
  useEffect(() => {
    if (!map) return;
    let ctrl: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let first = true;
    const listener = map.addListener("idle", () => {
      // the first idle is the opening view, which is the form's place already
      if (first) {
        first = false;
        return;
      }
      clearTimeout(timer);
      ctrl?.abort();
      setPreview({ status: "loading" });
      timer = setTimeout(() => {
        const c = map.getCenter();
        if (!c) return;
        ctrl = new AbortController();
        const lat = Math.round(c.lat() * 1e5) / 1e5;
        const lon = Math.round(c.lng() * 1e5) / 1e5;
        reversePlace(lat, lon, ctrl.signal)
          .then((place) => setPreview({ status: "ok", place }))
          .catch((e: Error) => e.name !== "AbortError" && setPreview({ status: "error", message: e.message }));
      }, 250);
    });
    return () => {
      listener.remove();
      clearTimeout(timer);
      ctrl?.abort();
    };
  }, [map]);

  const close = useCallback(() => onClose(), [onClose]);

  // Escape closes, and the page behind doesn't scroll while the dialog is up
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    chooseRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [close]);

  const locate = async () => {
    setLocating(true);
    try {
      const { lat, lon } = await currentPosition();
      map?.panTo({ lat, lng: lon });
      map?.setZoom(16);
    } catch (e) {
      setPreview({ status: "error", message: (e as Error).message });
    } finally {
      setLocating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center sm:p-6" onMouseDown={(e) => {
      if (e.target === e.currentTarget) close();
    }}>
      <div role="dialog" aria-modal="true" aria-labelledby="picker-title"
        className="flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-[0_16px_48px_rgba(0,0,0,0.3)] sm:max-w-[680px] sm:rounded-xl">
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div>
            <h2 id="picker-title" className="text-[15px] font-semibold text-ink">Pick a place on the map</h2>
            <p className="text-xs text-ink-2">Move the map or tap to put the pin where you&apos;ll be. Singapore and Thailand only.</p>
          </div>
          <button type="button" onClick={close} aria-label="Close"
            className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="relative h-[min(56dvh,460px)] border-y border-line bg-surface-2">
          <div ref={box} className="absolute inset-0" />
          {loadError && <div className="absolute inset-0 grid place-items-center px-6 text-center text-[13px] text-ink-2">{loadError}</div>}
          {!loadError && (
            // the pin's tip marks the map's centre
            <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-full" aria-hidden>
              <svg width="30" height="40" viewBox="0 0 30 40" className="drop-shadow-[0_2px_3px_rgba(0,0,0,0.35)]">
                <path d="M15 39c-1-6-13-14-13-24a13 13 0 0 1 26 0c0 10-12 18-13 24z" fill="var(--accent)" stroke="white" strokeWidth="2" />
                <circle cx="15" cy="15" r="4.5" fill="white" />
              </svg>
            </div>
          )}
          {geo !== "denied" && geo !== "unsupported" && map && (
            <button type="button" onClick={locate} disabled={locating}
              className="absolute top-3 left-3 inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink shadow-[0_1px_4px_rgba(0,0,0,0.2)] hover:border-axis disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-accent">
              {locating ? <Spinner /> : <LocateIcon />}Current location
            </button>
          )}
        </div>
        <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-h-10 min-w-0" aria-live="polite">
            {preview.status === "loading" && <div className="flex items-center gap-2 text-[13px] text-ink-2"><Spinner />Finding the place</div>}
            {preview.status === "error" && <div className="text-[13px] text-danger-ink">{preview.message}</div>}
            {preview.status === "ok" && (
              <>
                <div className="truncate text-sm font-medium text-ink">{preview.place.name}</div>
                <div className="truncate text-xs text-ink-2 tnum">
                  {preview.place.address ? `${preview.place.address}, ` : ""}
                  {preview.place.lat.toFixed(4)}°, {preview.place.lon.toFixed(4)}°
                </div>
              </>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={close}
              className="h-9 flex-1 rounded-lg border border-line-strong bg-surface px-4 text-[13px] font-medium text-ink hover:border-axis sm:flex-none focus-visible:outline-2 focus-visible:outline-accent">
              Cancel
            </button>
            <button ref={chooseRef} type="button" disabled={preview.status !== "ok"}
              onClick={() => preview.status === "ok" && onChoose(preview.place)}
              className="h-9 flex-1 rounded-lg bg-accent px-4 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50 sm:flex-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              Choose this place
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
