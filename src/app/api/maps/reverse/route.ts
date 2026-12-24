import { z } from 'zod';
import { route, ok, parseQuery, clientIp } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';
import { reverseGeocode } from '@/lib/maps/google';

const Q = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });

export const GET = route(async (req) => {
  const q = parseQuery(req, Q);
  await rateLimit('maps-rev', clientIp(req), 30, 60);
  return ok(await reverseGeocode(q));
});
