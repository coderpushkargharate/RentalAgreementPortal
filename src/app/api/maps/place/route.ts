import { z } from 'zod';
import { route, ok, parseQuery, clientIp, notFound } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';
import { placeDetails } from '@/lib/maps/google';

const Q = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{10,300}$/), session: z.string().regex(/^[A-Za-z0-9-]{8,64}$/).optional() });

export const GET = route(async (req) => {
  const q = parseQuery(req, Q);
  await rateLimit('maps-place', clientIp(req), 30, 60);
  const r = await placeDetails(q.id, q.session);
  if (!r) throw notFound('Place not found.');
  return ok(r);
});
