"use client";

// The Google Maps JavaScript API in the browser, shared by the heat map (air-map.tsx) and the place picker
// (place-picker.tsx). It loads with NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY, a key restricted to this site.

export const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY?.trim();
export const MAP_ENABLED = Boolean(KEY);

// a quiet base map in the page's neutrals, so the heat map and the pins carry the colour: no places of interest or
// transit, and only the bigger roads named
export function mapStyle(dark: boolean): google.maps.MapTypeStyle[] {
  const c = dark
    ? { land: "#1f1f1d", park: "#222821", water: "#141719", road: "#2e2e2b", highway: "#3a3a36", label: "#9a998f", halo: "#141413", border: "#55544f" }
    : { land: "#efeee9", park: "#e2e7da", water: "#d6dfe5", road: "#ffffff", highway: "#ffffff", label: "#6b6a66", halo: "#f6f6f3", border: "#a9a89f" };
  return [
    { elementType: "geometry", stylers: [{ color: c.land }] },
    { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
    { elementType: "labels.text.fill", stylers: [{ color: c.label }] },
    { elementType: "labels.text.stroke", stylers: [{ color: c.halo }] },
    { featureType: "administrative", elementType: "geometry", stylers: [{ visibility: "off" }] },
    { featureType: "administrative.country", elementType: "geometry.stroke", stylers: [{ visibility: "on" }, { color: c.border }] },
    { featureType: "poi", stylers: [{ visibility: "off" }] },
    { featureType: "poi.park", elementType: "geometry", stylers: [{ visibility: "on" }, { color: c.park }] },
    { featureType: "transit", stylers: [{ visibility: "off" }] },
    { featureType: "road", elementType: "geometry", stylers: [{ color: c.road }] },
    { featureType: "road.highway", elementType: "geometry", stylers: [{ color: c.highway }] },
    { featureType: "road.local", elementType: "labels", stylers: [{ visibility: "off" }] },
    { featureType: "water", elementType: "geometry", stylers: [{ color: c.water }] },
    { featureType: "water", elementType: "labels", stylers: [{ visibility: "off" }] },
  ];
}

// the page's own scheme: data-theme if set, else the system's
export function prefersDark() {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
}

let loader: Promise<void> | null = null;

export function loadMaps(key: string, onAuthFailure: () => void) {
  const w = window as unknown as Record<string, () => void>;
  w.gm_authFailure = onAuthFailure;
  loader ??= new Promise<void>((resolve, reject) => {
    w.__hazewiseMapsReady = () => resolve();
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=__hazewiseMapsReady`;
    s.async = true;
    s.onerror = () => {
      loader = null;
      s.remove();
      reject(new Error("Google Maps did not load"));
    };
    document.head.append(s);
  });
  return loader;
}

