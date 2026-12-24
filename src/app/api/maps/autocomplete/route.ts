import { z } from 'zod';
import { route, ok, parseQuery, clientIp } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';
import { autocomplete } from '@/lib/maps/google';

const Q = z.object({
  q: z.string().trim().min(3).max(120),
  session: z.string().regex(/^[A-Za-z0-9-]{8,64}$/).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

export const GET = route(async (req) => {
  const q = parseQuery(req, Q);
  await rateLimit('maps-ac', clientIp(req), 60, 60);
  const bias = q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : null;
  return ok(await autocomplete(q.q, q.session, bias));
});
