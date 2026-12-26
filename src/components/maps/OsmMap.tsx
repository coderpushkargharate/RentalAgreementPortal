'use client';

import { useEffect, useRef } from 'react';
import type * as Leaflet from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { cx } from '../ui';
import { MARKER_COLORS, type MapViewProps } from './types';

// OpenStreetMap map, used when Google Maps has no key, rejects it or is over its quota.
// Same props as MapView. Tiles: https://operations.osmfoundation.org/policies/tiles/

export default function OsmMap({ markers, polyline, center, zoom = 14, className, onMapClick, fit = true, circleKm }: MapViewProps) {
  const el = useRef<HTMLDivElement>(null);
  const lib = useRef<typeof Leaflet | null>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const fitted = useRef('');
  const clickRef = useRef(onMapClick);
  useEffect(() => {
    clickRef.current = onMapClick;
  }, [onMapClick]);

  function draw() {
    const L = lib.current;
    const m = map.current;
    const g = layer.current;
    if (!L || !m || !g) return;
    g.clearLayers();
    if (polyline?.length) L.polyline(polyline, { color: '#1259f0', opacity: 0.85, weight: 5 }).addTo(g);
    const approx = markers.find((x) => x.kind === 'approx');
    if (circleKm && approx) L.circle(approx.position, { radius: circleKm * 1000, color: '#f57c0b', weight: 1, fillOpacity: 0.12 }).addTo(g);
    for (const mk of markers) {
      const size = mk.kind === 'candidate' ? 17 : 23;
      const icon = L.divIcon({
        className: '',
        iconSize: [size, size],
        html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:50%;background:${MARKER_COLORS[mk.kind]};border:3px solid #fff;box-shadow:0 1px 4px rgb(0 0 0/.4)"></span>`,
      });
      const marker = L.marker(mk.position, { icon, title: mk.title, alt: mk.title, draggable: Boolean(mk.draggable), zIndexOffset: mk.kind === 'agent-live' ? 300 : mk.kind === 'property' ? 200 : 0 }).addTo(g);
      if (mk.onClick) marker.on('click', mk.onClick);
      if (mk.onDragEnd)
        marker.on('dragend', () => {
          const p = marker.getLatLng();
          mk.onDragEnd!({ lat: p.lat, lng: p.lng });
        });
    }
    // Fit once per distinct set of markers, so a live update never undoes the user's zoom.
    const key = markers.map((x) => x.id).join('|') + (polyline?.length ? ':line' : '');
    if (fit && key !== fitted.current && markers.length) {
      fitted.current = key;
      m.fitBounds(L.latLngBounds([...markers.map((x) => x.position), ...(polyline || [])]), { padding: [40, 40], maxZoom: Math.max(zoom, 15), animate: false });
    }
  }

  useEffect(() => {
    let cancelled = false;
    let resize: ResizeObserver | null = null;
    void import('leaflet').then((mod) => {
      if (cancelled || !el.current || map.current) return;
      const L = ((mod as unknown as { default?: typeof Leaflet }).default || mod) as typeof Leaflet;
      lib.current = L;
      const start = center || markers[0]?.position;
      const m = L.map(el.current, { center: start || [20.5937, 78.9629], zoom: start ? zoom : 5, scrollWheelZoom: false, zoomAnimation: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors' }).addTo(m);
      m.on('click', (e: Leaflet.LeafletMouseEvent) => clickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
      map.current = m;
      layer.current = L.layerGroup().addTo(m);
      resize = new ResizeObserver(() => m.invalidateSize());
      resize.observe(el.current);
      draw();
    });
    return () => {
      cancelled = true;
      resize?.disconnect();
      // A running animation would touch the map after it is gone.
      map.current?.stop();
      map.current?.remove();
      map.current = null;
      layer.current = null;
      fitted.current = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // `isolate` keeps Leaflet's high z-indexes below the page header and dialogs.
  useEffect(draw);
  useEffect(() => {
    if (center && map.current) map.current.setView(center, fit ? map.current.getZoom() : Math.max(map.current.getZoom(), zoom), { animate: false });
  }, [center?.lat, center?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className={cx('isolate overflow-hidden rounded-xl bg-slate-100', className)} role="region" aria-label="Map" />;
}
