import { createHash } from 'node:crypto';
import { env } from '../env';
import { connectDb } from '../db';
import { ApiCache } from '@/models/misc';
import { estimateDrive, round1, type LatLng } from '../geo';

// Server-side Google Maps Platform calls. The server key never reaches the
// browser: the client calls our /api/maps/* routes, which validate input,
// rate-limit per IP and cache responses (memory + MongoDB TTL) to control cost.
//
// APIs used: Places API (New) autocomplete + details, Geocoding API (reverse),
// Routes API computeRoutes + computeRouteMatrix.

const memCache = new Map<string, { v: unknown; exp: number }>();

async function cached<T>(ns: string, keyParts: unknown, ttlSec: number, fn: () => Promise<T | null>): Promise<T | null> {
  const key = `${ns}:${createHash('sha1').update(JSON.stringify(keyParts)).digest('hex')}`;
  const now = Date.now();
  const m = memCache.get(key);
  if (m && m.exp > now) return m.v as T;
  try {
    await connectDb();
    const doc = await ApiCache.findOne({ key, expiresAt: { $gt: new Date() } }).lean();
    if (doc) {
      memCache.set(key, { v: doc.value, exp: now + Math.min(ttlSec, 300) * 1000 });
      return doc.value as T;
    }
  } catch {
    /* cache miss */
  }
  const value = await fn();
  if (value !== null) {
    if (memCache.size > 5000) memCache.clear();
    memCache.set(key, { v: value, exp: now + Math.min(ttlSec, 300) * 1000 });
    try {
      await ApiCache.updateOne({ key }, { $set: { value, expiresAt: new Date(now + ttlSec * 1000) } }, { upsert: true });
    } catch {
      /* ignore */
    }
  }
  return value;
}

export function mapsServerConfigured(): boolean {
  return Boolean(env.googleServerKey);
}

async function gfetch(url: string, init: RequestInit & { fieldMask?: string } = {}): Promise<unknown> {
  const key = env.googleServerKey;
  if (!key) throw new Error('GOOGLE_MAPS_SERVER_KEY not configured');
  const headers: Record<string, string> = { 'X-Goog-Api-Key': key, 'Content-Type': 'application/json' };
  if (init.fieldMask) headers['X-Goog-FieldMask'] = init.fieldMask;
  const res = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(8000), cache: 'no-store' });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (json as { error?: { message?: string } })?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Google API error: ${msg}`);
  }
  return json;
}

export interface PlaceSuggestion {
  placeId: string;
  text: string;
  secondary?: string;
}

export async function autocomplete(input: string, sessionToken?: string, bias?: LatLng | null): Promise<PlaceSuggestion[]> {
  const q = input.trim().slice(0, 120);
  if (q.length < 3 || !mapsServerConfigured()) return [];
  const res = await cached<PlaceSuggestion[]>('ac', [q.toLowerCase(), bias ? [round1(bias.lat), round1(bias.lng)] : null], 60 * 60 * 24, async () => {
    const body: Record<string, unknown> = { input: q, includedRegionCodes: ['in'], languageCode: 'en' };
    if (sessionToken) body.sessionToken = sessionToken;
    if (bias) body.locationBias = { circle: { center: { latitude: bias.lat, longitude: bias.lng }, radius: 30000 } };
    const json = (await gfetch('https://places.googleapis.com/v1/places:autocomplete', { method: 'POST', body: JSON.stringify(body) })) as {
      suggestions?: { placePrediction?: { placeId: string; text?: { text: string }; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } } }[];
    };
    return (json.suggestions || [])
      .map((s) => s.placePrediction)
      .filter((p): p is NonNullable<typeof p> => Boolean(p?.placeId))
      .slice(0, 6)
      .map((p) => ({
        placeId: p.placeId,
        text: p.structuredFormat?.mainText?.text || p.text?.text || '',
        secondary: p.structuredFormat?.secondaryText?.text,
      }));
  });
  return res || [];
}

export interface ResolvedAddress {
  lat: number;
  lng: number;
  formattedAddress: string;
  area?: string;
  city?: string;
  pinCode?: string;
  state?: string;
}

type Component = { longText?: string; long_name?: string; types: string[] };
function fromComponents(components: Component[]): Pick<ResolvedAddress, 'area' | 'city' | 'pinCode' | 'state'> {
  const get = (...types: string[]) => {
    for (const t of types) {
      const c = components.find((x) => x.types.includes(t));
      if (c) return c.longText || c.long_name;
    }
    return undefined;
  };
  return {
    area: get('sublocality_level_1', 'sublocality', 'neighborhood', 'sublocality_level_2'),
    city: get('locality', 'administrative_area_level_3', 'administrative_area_level_2'),
    pinCode: get('postal_code'),
    state: get('administrative_area_level_1'),
  };
}

export async function placeDetails(placeId: string, sessionToken?: string): Promise<ResolvedAddress | null> {
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(placeId) || !mapsServerConfigured()) return null;
  return cached<ResolvedAddress>('pd', placeId, 60 * 60 * 24 * 7, async () => {
    const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
    if (sessionToken) url.searchParams.set('sessionToken', sessionToken);
    const json = (await gfetch(url.toString(), { method: 'GET', fieldMask: 'location,formattedAddress,addressComponents' })) as {
      location?: { latitude: number; longitude: number };
      formattedAddress?: string;
      addressComponents?: Component[];
    };
    if (!json.location) return null;
    return {
      lat: json.location.latitude,
      lng: json.location.longitude,
      formattedAddress: json.formattedAddress || '',
      ...fromComponents(json.addressComponents || []),
    };
  });
}

export async function reverseGeocode(p: LatLng): Promise<ResolvedAddress | null> {
  if (!mapsServerConfigured()) return null;
  // ~11 m grid so nearby taps share a cache entry.
  const k = [Math.round(p.lat * 1e4) / 1e4, Math.round(p.lng * 1e4) / 1e4];
  return cached<ResolvedAddress>('rg', k, 60 * 60 * 24 * 30, async () => {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('latlng', `${k[0]},${k[1]}`);
    url.searchParams.set('key', env.googleServerKey!);
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
    const json = (await res.json()) as { status: string; results?: { formatted_address: string; address_components: Component[] }[] };
    if (json.status !== 'OK' || !json.results?.length) return null;
    const best = json.results[0];
    // Merge components from the first few results: the top hit often lacks a PIN code.
    const merged = json.results.slice(0, 4).flatMap((r) => r.address_components);
    return { lat: p.lat, lng: p.lng, formattedAddress: best.formatted_address, ...fromComponents(merged) };
  });
}

export interface RouteResult {
  distanceKm: number;
  minutes: number;
  polyline?: string;
  source: 'routes_api' | 'estimate';
}

function parseDuration(d?: string): number {
  const s = Number(String(d || '0s').replace('s', ''));
  return Math.max(1, Math.round(s / 60));
}

/** Driving route origin → destination. Falls back to a labelled straight-line estimate. */
export async function computeRoute(origin: LatLng, dest: LatLng): Promise<RouteResult> {
  const fallback = (): RouteResult => ({ ...estimateDrive(origin, dest), source: 'estimate' });
  if (!mapsServerConfigured()) return fallback();
  // Cache on a ~100 m grid for 2 minutes: live tracking polls stay cheap.
  const k = [origin, dest].map((p) => [Math.round(p.lat * 1e3), Math.round(p.lng * 1e3)]);
  try {
    const r = await cached<RouteResult>('rt', k, 120, async () => {
      const json = (await gfetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        fieldMask: 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
          destination: { location: { latLng: { latitude: dest.lat, longitude: dest.lng } } },
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_AWARE',
          units: 'METRIC',
        }),
      })) as { routes?: { duration?: string; distanceMeters?: number; polyline?: { encodedPolyline?: string } }[] };
      const route = json.routes?.[0];
      if (!route) return null;
      return {
        distanceKm: round1((route.distanceMeters || 0) / 1000),
        minutes: parseDuration(route.duration),
        polyline: route.polyline?.encodedPolyline,
        source: 'routes_api',
      };
    });
    return r || fallback();
  } catch (e) {
    console.warn('[maps] computeRoute failed, using estimate:', (e as Error).message);
    return fallback();
  }
}

/** Driving distance/time from many origins to one destination (agent ranking). */
export async function routeMatrix(origins: LatLng[], dest: LatLng): Promise<(Omit<RouteResult, 'polyline'> | null)[]> {
  if (!origins.length) return [];
  const est = () => origins.map((o) => ({ ...estimateDrive(o, dest), source: 'estimate' as const }));
  if (!mapsServerConfigured()) return est();
  try {
    const k = [origins.map((p) => [Math.round(p.lat * 1e3), Math.round(p.lng * 1e3)]), [Math.round(dest.lat * 1e3), Math.round(dest.lng * 1e3)]];
    const r = await cached<(Omit<RouteResult, 'polyline'> | null)[]>('rm', k, 300, async () => {
      const json = (await gfetch('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
        method: 'POST',
        fieldMask: 'originIndex,destinationIndex,duration,distanceMeters,status,condition',
        body: JSON.stringify({
          origins: origins.slice(0, 25).map((o) => ({ waypoint: { location: { latLng: { latitude: o.lat, longitude: o.lng } } } })),
          destinations: [{ waypoint: { location: { latLng: { latitude: dest.lat, longitude: dest.lng } } } }],
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_AWARE',
        }),
      })) as { originIndex?: number; duration?: string; distanceMeters?: number; condition?: string }[];
      const out: (Omit<RouteResult, 'polyline'> | null)[] = origins.map(() => null);
      for (const el of Array.isArray(json) ? json : []) {
        const i = el.originIndex ?? 0;
        if (el.condition === 'ROUTE_EXISTS' && i < out.length) {
          out[i] = { distanceKm: round1((el.distanceMeters || 0) / 1000), minutes: parseDuration(el.duration), source: 'routes_api' };
        }
      }
      return out;
    });
    const base = est();
    return (r || base).map((x, i) => x || base[i]);
  } catch (e) {
    console.warn('[maps] routeMatrix failed, using estimates:', (e as Error).message);
    return est();
  }
}
