'use client';

/// <reference types="google.maps" />
import { useEffect, useRef, useState } from 'react';
import { MapPin, ExternalLink } from 'lucide-react';
import type { LatLng } from '@/lib/geo';
import { cx } from '../ui';

// Google Maps JS API (browser key, restricted by HTTP referrer). Loaded once,
// only on pages that show a map. Without a key we show a clear fallback.

const BROWSER_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY || '';
export const mapsAvailable = () => Boolean(BROWSER_KEY);

let loader: Promise<typeof google.maps> | null = null;
export function loadGoogleMaps(): Promise<typeof google.maps> {
  if (typeof window === 'undefined') return Promise.reject(new Error('server'));
  if (!BROWSER_KEY) return Promise.reject(new Error('Google Maps browser key is not configured'));
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (loader) return loader;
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

export interface MapMarker {
  id: string;
  position: LatLng;
  kind: 'property' | 'agent' | 'agent-live' | 'candidate' | 'approx';
  title?: string;
  draggable?: boolean;
  onDragEnd?: (p: LatLng) => void;
  onClick?: () => void;
}

const COLORS: Record<MapMarker['kind'], string> = {
  property: '#f57c0b',
  agent: '#1d766d',
  'agent-live': '#2563eb',
  candidate: '#64748b',
  approx: '#f57c0b',
};

export function MapView({
  markers,
  polyline,
  center,
  zoom = 14,
  className,
  onMapClick,
  fit = true,
  circleKm,
}: {
  markers: MapMarker[];
  polyline?: LatLng[] | null;
  center?: LatLng | null;
  zoom?: number;
  className?: string;
  onMapClick?: (p: LatLng) => void;
  fit?: boolean;
  circleKm?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const overlays = useRef<{ markers: google.maps.Marker[]; line?: google.maps.Polyline; circle?: google.maps.Circle }>({ markers: [] });
  const clickRef = useRef(onMapClick);
  const [error, setError] = useState<string | null>(BROWSER_KEY ? null : 'not_configured');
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
        setError(null);
        draw();
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
          fillColor: COLORS[mk.kind],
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
    o.line = polyline?.length ? new google.maps.Polyline({ map: m, path: polyline, strokeColor: '#1d766d', strokeOpacity: 0.85, strokeWeight: 5 }) : undefined;
    o.circle?.setMap(null);
    const approx = markers.find((x) => x.kind === 'approx');
    o.circle = circleKm && approx ? new google.maps.Circle({ map: m, center: approx.position, radius: circleKm * 1000, fillColor: '#f57c0b', fillOpacity: 0.12, strokeColor: '#f57c0b', strokeOpacity: 0.5, strokeWeight: 1 }) : undefined;

    // Fit once per distinct set of marker ids (not on every live-location tick).
    const key = markers.map((x) => x.id).join('|') + (polyline?.length ? ':line' : '');
    if (fit && key !== fitted.current) {
      fitted.current = key;
      const pts = [...markers.map((x) => x.position), ...(polyline || [])];
      if (pts.length > 1) {
        const b = new google.maps.LatLngBounds();
        pts.forEach((p) => b.extend(p));
        m.fitBounds(b, 56);
      } else if (pts.length === 1) {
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

  if (error) {
    const first = markers[0]?.position;
    return (
      <div className={cx('flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center', className)}>
        <MapPin className="size-6 text-slate-400" />
        <p className="text-sm font-medium text-slate-700">{error === 'not_configured' ? 'Interactive map not configured' : 'Map could not be loaded'}</p>
        <p className="max-w-xs text-xs text-slate-500">
          {error === 'not_configured' ? 'Add NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY to enable the map. Locations still work.' : error}
        </p>
        {first && (
          <a href={`https://www.google.com/maps/search/?api=1&query=${first.lat},${first.lng}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
            Open in Google Maps <ExternalLink className="size-3.5" />
          </a>
        )}
      </div>
    );
  }
  return <div ref={el} className={cx('overflow-hidden rounded-xl bg-slate-100', className)} role="region" aria-label="Map" />;
}

export function MapLegend({ items }: { items: { kind: MapMarker['kind']; label: string }[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {items.map((i) => (
        <span key={i.kind} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full ring-2 ring-white" style={{ background: COLORS[i.kind] }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}
