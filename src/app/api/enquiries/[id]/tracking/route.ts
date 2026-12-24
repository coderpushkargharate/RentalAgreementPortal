import { z } from 'zod';
import { route, ok, parseJson } from '@/lib/http';
import { requireApprovedAgent } from '@/lib/auth/guard';
import { setTracking, updateLocation } from '@/lib/tracking';
import { lat, lng } from '@/lib/validation';

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start') }),
  z.object({ action: z.literal('stop') }),
  z.object({ action: z.literal('update'), lat, lng, accuracy: z.coerce.number().min(0).max(100_000).optional() }),
]);

// Assigned agent controls live location sharing for this enquiry only.
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireApprovedAgent(req);
  const body = await parseJson(req, Body);
  if (body.action === 'start') return ok(await setTracking(id, actor, true));
  if (body.action === 'stop') return ok(await setTracking(id, actor, false));
  return ok(await updateLocation(id, actor, { lat: body.lat, lng: body.lng }, body.accuracy));
});
