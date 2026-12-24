// Pure geometry helpers (client- and server-safe).

export interface LatLng {
  lat: number;
  lng: number;
}

/** Great-circle distance in kilometres. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Rough driving estimate when the Routes API is unavailable: city roads are
 * ~1.35x the straight line at ~22 km/h average. Always labelled "estimate" in the UI.
 */
export function estimateDrive(a: LatLng, b: LatLng): { distanceKm: number; minutes: number } {
  const km = haversineKm(a, b) * 1.35;
  return { distanceKm: round1(km), minutes: Math.max(2, Math.round((km / 22) * 60)) };
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

export const toPoint = (p: LatLng) => ({ type: 'Point' as const, coordinates: [p.lng, p.lat] });
export const fromPoint = (pt?: { coordinates?: number[] } | null): LatLng | null =>
  pt?.coordinates && pt.coordinates.length === 2 ? { lng: pt.coordinates[0], lat: pt.coordinates[1] } : null;

/** Decode a Google encoded polyline into points. */
export function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    result = 0;
    shift = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

/** Google Maps URL that opens turn-by-turn navigation (no API key needed). */
export function directionsUrl(dest: LatLng, origin?: LatLng | null): string {
  const u = new URL('https://www.google.com/maps/dir/');
  u.searchParams.set('api', '1');
  u.searchParams.set('destination', `${dest.lat},${dest.lng}`);
  if (origin) u.searchParams.set('origin', `${origin.lat},${origin.lng}`);
  u.searchParams.set('travelmode', 'driving');
  return u.toString();
}
