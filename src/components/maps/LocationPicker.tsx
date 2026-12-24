'use client';

import { useEffect, useRef, useState } from 'react';
import { Crosshair, Loader2, MapPin, Search } from 'lucide-react';
import { api, uuid } from '@/lib/client/api';
import { useDebounced } from '@/lib/client/hooks';
import type { LatLng } from '@/lib/geo';
import { MapView, mapsAvailable } from './MapView';
import { Button, Notice, cx } from '../ui';

export interface ResolvedAddress {
  formattedAddress?: string;
  area?: string;
  city?: string;
  pinCode?: string;
  state?: string;
}

export type LocationSource = 'gps' | 'search' | 'map' | 'manual';

/** GPS errors → helpful, non-technical messages. */
export function geoErrorMessage(e: GeolocationPositionError | { code: number }): string {
  if (e.code === 1) return 'Location permission was denied. You can search for the address or tap the map instead — or allow location in your browser settings.';
  if (e.code === 3) return 'Getting your GPS location took too long. Move near a window or search for the address instead.';
  return 'Your location is unavailable right now. Please search for the address or pick it on the map.';
}

export function getCurrentPosition(timeoutMs = 12000): Promise<{ lat: number; lng: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject({ code: 2 });
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject(e),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30_000 },
    );
  });
}

/**
 * Pick a location by (1) searching an address (Places autocomplete via our API),
 * (2) GPS, (3) tapping / dragging on the map, or (4) typing coordinates when no
 * map is available. Reverse geocoding fills address fields when possible.
 */
export function LocationPicker({
  value,
  onChange,
  onResolved,
  error,
  heightClass = 'h-72',
}: {
  value: (LatLng & { source?: LocationSource }) | null;
  onChange: (v: LatLng & { source: LocationSource }) => void;
  onResolved?: (a: ResolvedAddress) => void;
  error?: string;
  heightClass?: string;
}) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 350);
  const [suggestions, setSuggestions] = useState<{ placeId: string; text: string; secondary?: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'amber' | 'blue'; text: string } | null>(null);
  const session = useRef(uuid());
  const searchEnabled = useRef(true);

  useEffect(() => {
    if (!searchEnabled.current || dq.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    let alive = true;
    const bias = value ? `&lat=${value.lat}&lng=${value.lng}` : '';
    api<{ placeId: string; text: string; secondary?: string }[]>(`/api/maps/autocomplete?q=${encodeURIComponent(dq)}&session=${session.current}${bias}`)
      .then((r) => {
        if (alive) {
          setSuggestions(r);
          setOpen(true);
        }
      })
      .catch(() => alive && setSuggestions([]));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);

  async function reverse(p: LatLng) {
    try {
      const r = await api<ResolvedAddress | null>(`/api/maps/reverse?lat=${p.lat}&lng=${p.lng}`);
      if (r) onResolved?.(r);
    } catch {
      /* address fields stay editable */
    }
  }

  async function pick(s: { placeId: string; text: string; secondary?: string }) {
    setOpen(false);
    searchEnabled.current = false;
    setQ(`${s.text}${s.secondary ? `, ${s.secondary}` : ''}`);
    try {
      const r = await api<ResolvedAddress & LatLng>(`/api/maps/place?id=${encodeURIComponent(s.placeId)}&session=${session.current}`);
      session.current = uuid(); // a session ends with a details call (billing)
      onChange({ lat: r.lat, lng: r.lng, source: 'search' });
      onResolved?.(r);
      setMsg({ tone: 'blue', text: 'Drag the pin to the exact building if needed.' });
    } catch {
      setMsg({ tone: 'amber', text: 'Could not load that place. Try another result or pick on the map.' });
    } finally {
      setTimeout(() => (searchEnabled.current = true), 500);
    }
  }

  async function useGps() {
    setGpsBusy(true);
    setMsg(null);
    try {
      const p = await getCurrentPosition();
      onChange({ lat: p.lat, lng: p.lng, source: 'gps' });
      setMsg({ tone: 'blue', text: `Location found (±${Math.round(p.accuracy)} m). Drag the pin if it is not exactly at the property.` });
      void reverse(p);
    } catch (e) {
      setMsg({ tone: 'amber', text: geoErrorMessage(e as GeolocationPositionError) });
    } finally {
      setGpsBusy(false);
    }
  }

  const hasMap = mapsAvailable();

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input
            className="input pl-9"
            placeholder="Search building, street or locality"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onFocus={() => suggestions.length && setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            aria-label="Search address"
            role="combobox"
            aria-autocomplete="list"
            aria-controls="address-suggestions"
            aria-expanded={open && suggestions.length > 0}
          />
          {open && suggestions.length > 0 && (
            <ul id="address-suggestions" className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-pop" role="listbox">
              {suggestions.map((s) => (
                <li key={s.placeId}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)} className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-slate-50">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-slate-800">{s.text}</span>
                      {s.secondary && <span className="block truncate text-xs text-slate-500">{s.secondary}</span>}
                    </span>
                  </button>
                </li>
              ))}
              <li className="px-3 pt-1 pb-1.5 text-right text-[10px] text-slate-400">Powered by Google</li>
            </ul>
          )}
        </div>
        <Button type="button" variant="secondary" onClick={useGps} loading={gpsBusy}>
          {!gpsBusy && <Crosshair className="size-4" />} Use current location
        </Button>
      </div>

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      {hasMap ? (
        <MapView
          className={cx(heightClass, error && 'ring-2 ring-rose-300')}
          markers={value ? [{ id: 'p', position: value, kind: 'property', draggable: true, title: 'Property', onDragEnd: (p) => { onChange({ ...p, source: 'map' }); void reverse(p); } }] : []}
          center={value}
          zoom={17}
          fit={false}
          onMapClick={(p) => {
            onChange({ ...p, source: 'map' });
            void reverse(p);
          }}
        />
      ) : (
        <ManualCoords value={value} onChange={(p) => onChange({ ...p, source: 'manual' })} />
      )}
      {value && (
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          {gpsBusy && <Loader2 className="size-3 animate-spin" />}
          Pinned at {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
          {hasMap && ' · tap the map or drag the pin to adjust'}
        </p>
      )}
      {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
    </div>
  );
}

function ManualCoords({ value, onChange }: { value: LatLng | null; onChange: (p: LatLng) => void }) {
  const [lat, setLat] = useState(value ? String(value.lat) : '');
  const [lng, setLng] = useState(value ? String(value.lng) : '');
  // Follow external changes (e.g. GPS) without clobbering partial typing like "18.".
  const [prev, setPrev] = useState(value);
  if (value !== prev) {
    setPrev(value);
    if (value && (Number(lat) !== value.lat || Number(lng) !== value.lng)) {
      setLat(String(value.lat));
      setLng(String(value.lng));
    }
  }
  const apply = (a: string, b: string) => {
    const x = Number(a);
    const y = Number(b);
    if (a && b && Number.isFinite(x) && Number.isFinite(y)) onChange({ lat: x, lng: y });
  };
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
      <p className="mb-3 text-sm text-slate-600">
        The interactive map is not configured. Use <strong>current location</strong>, or enter coordinates (open Google Maps, long-press the property and copy the numbers).
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <input className="input" inputMode="decimal" placeholder="Latitude e.g. 18.5074" value={lat} onChange={(e) => { setLat(e.target.value); apply(e.target.value, lng); }} aria-label="Latitude" />
        <input className="input" inputMode="decimal" placeholder="Longitude e.g. 73.8077" value={lng} onChange={(e) => { setLng(e.target.value); apply(lat, e.target.value); }} aria-label="Longitude" />
      </div>
    </div>
  );
}
