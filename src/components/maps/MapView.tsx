'use client';

/// <reference types="google.maps" />
import { useEffect, useRef, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { cx } from '../ui';
import { MARKER_COLORS, type MapMarker, type MapViewProps } from './types';

export type { MapMarker } from './types';

// Google Maps JS API (browser key, restricted by HTTP referrer), loaded once and only on
// pages that show a map. Without a key, or when Google refuses it (quota, billing,
// referrer), every map switches to OpenStreetMap so nobody is left with an error box.

const OsmMap = dynamic(() => import('./OsmMap'), { ssr: false });
const BROWSER_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY || '';

// A failure is remembered for this tab for 30 minutes: no error flash on each page.
const FAILED_KEY = 'google-maps-failed-at';
let failed = !BROWSER_KEY;
let checked = false;
const listeners = new Set<() => void>();
function googleFailed() {
  if (!checked) {
    checked = true;
    try {
      if (Date.now() - Number(sessionStorage.getItem(FAILED_KEY) || 0) < 30 * 60_000) failed = true;
    } catch {
      // Storage blocked: just try Google again.
    }
  }
  return failed;
}
function reportFailure() {
  if (failed) return;
  failed = true;
  try {
    sessionStorage.setItem(FAILED_KEY, String(Date.now()));
  } catch {}
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

export function MapView(props: MapViewProps) {
  const useOsm = useSyncExternalStore(subscribe, googleFailed, () => !BROWSER_KEY);
  return useOsm ? <OsmMap {...props} /> : <GoogleMap {...props} />;
}

let loader: Promise<typeof google.maps> | null = null;
function loadGoogleMaps(): Promise<typeof google.maps> {
  if (typeof window === 'undefined') return Promise.reject(new Error('server'));
  if (!BROWSER_KEY) return Promise.reject(new Error('Google Maps browser key is not configured'));
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (loader) return loader;
  // Google calls this when it rejects the key.
  (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = reportFailure;
  loader = new Promise((resolve, reject) => {
    const cb = `__raMaps${Date.now()}`;
    (window as unknown as Record<string, unknown>)[cb] = async () => {
      try {
        await google.maps.importLibrary('maps');
        await google.maps.importLibrary('marker');
        resolve(google.maps);
      } catch (e) {
        reject(e);
      }
    };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(BROWSER_KEY)}&v=weekly&loading=async&region=IN&callback=${cb}`;
    s.async = true;
    s.onerror = () => {
      loader = null;
      reject(new Error('Could not load Google Maps'));
    };
    document.head.appendChild(s);
  });
  return loader;
}

function GoogleMap({ markers, polyline, center, zoom = 14, className, onMapClick, fit = true, circleKm }: MapViewProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const overlays = useRef<{ markers: google.maps.Marker[]; line?: google.maps.Polyline; circle?: google.maps.Circle }>({ markers: [] });
  const clickRef = useRef(onMapClick);
  const fitted = useRef<string>('');

  useEffect(() => {
    clickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    if (!BROWSER_KEY || !el.current) return;
    let cancelled = false;
    loadGoogleMaps()
      .then((gm) => {
        if (cancelled || !el.current || map.current) return;
        const c = center || markers[0]?.position || { lat: 20.5937, lng: 78.9629 };
        map.current = new gm.Map(el.current, {
          center: c,
          zoom: center || markers.length ? zoom : 5,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
          clickableIcons: false,
          gestureHandling: 'cooperative',
        });
        map.current.addListener('click', (e: google.maps.MapMouseEvent) => {
          if (e.latLng && clickRef.current) clickRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
        });
        draw();
      })
      .catch(() => !cancelled && reportFailure());
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A used-up quota is reported only by Google drawing its own error box over the map.
  useEffect(() => {
    const box = el.current;
    if (!box) return;
    const watch = new MutationObserver(() => {
      if (box.querySelector('[class*="gm-err"]') || box.textContent?.includes("didn't load Google Maps")) reportFailure();
    });
    watch.observe(box, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);

  function draw() {
    const m = map.current;
    if (!m || typeof google === 'undefined') return;
    const o = overlays.current;
    o.markers.forEach((x) => x.setMap(null));
    o.markers = markers.map((mk) => {
      const marker = new google.maps.Marker({
        map: m,
        position: mk.position,
        title: mk.title,
        draggable: mk.draggable,
        zIndex: mk.kind === 'agent-live' ? 30 : mk.kind === 'property' ? 20 : 10,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: mk.kind === 'candidate' ? 7 : 10,
          fillColor: MARKER_COLORS[mk.kind],
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 3,
        },
      });
      if (mk.onDragEnd) marker.addListener('dragend', () => {
        const p = marker.getPosition();
        if (p) mk.onDragEnd!({ lat: p.lat(), lng: p.lng() });
      });
      if (mk.onClick) marker.addListener('click', mk.onClick);
      return marker;
    });
    o.line?.setMap(null);
    o.line = polyline?.length ? new google.maps.Polyline({ map: m, path: polyline, strokeColor: '#1259f0', strokeOpacity: 0.85, strokeWeight: 5 }) : undefined;
    o.circle?.setMap(null);
    const approx = markers.find((x) => x.kind === 'approx');
    o.circle = circleKm && approx ? new google.maps.Circle({ map: m, center: approx.position, radius: circleKm * 1000, fillColor: '#f57c0b', fillOpacity: 0.12, strokeColor: '#f57c0b', strokeOpacity: 0.5, strokeWeight: 1 }) : undefined;

    // Fit once per distinct set of marker ids (not on every live-location tick).
    const key = markers.map((x) => x.id).join('|') + (polyline?.length ? ':line' : '');
    if (fit && key !== fitted.current) {
      fitted.current = key;
      const pts = [...markers.map((x) => x.position), ...(polyline || [])];
      // Several markers on one spot count as a single point; fitting them would zoom in to the maximum.
      const spread = pts.some((p) => Math.abs(p.lat - pts[0].lat) > 0.0005 || Math.abs(p.lng - pts[0].lng) > 0.0005);
      if (spread) {
        const b = new google.maps.LatLngBounds();
        pts.forEach((p) => b.extend(p));
        m.fitBounds(b, 56);
      } else if (pts.length) {
        m.setCenter(pts[0]);
        m.setZoom(zoom);
      }
    }
  }

  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(markers.map((m) => [m.id, m.position, m.kind])), JSON.stringify(polyline || null), circleKm]);

  useEffect(() => {
    if (center && map.current) map.current.panTo(center);
  }, [center?.lat, center?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className={cx('overflow-hidden rounded-xl bg-slate-100', className)} role="region" aria-label="Map" />;
}

export function MapLegend({ items }: { items: { kind: MapMarker['kind']; label: string }[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {items.map((i) => (
        <span key={i.kind} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full ring-2 ring-white" style={{ background: MARKER_COLORS[i.kind] }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}
