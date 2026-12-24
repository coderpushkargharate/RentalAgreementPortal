import { Types } from 'mongoose';
import { route, ok, notFound } from '@/lib/http';
import { requireApprovedAgent } from '@/lib/auth/guard';
import { rateLimit } from '@/lib/rate-limit';
import { acceptOffer } from '@/lib/assignment/engine';

export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireApprovedAgent(req);
  if (!Types.ObjectId.isValid(id)) throw notFound();
  await rateLimit('accept', actor.id, 30, 60);
  const enq = await acceptOffer(id, actor.agentProfileId, actor.id);
  return ok({ id: String(enq._id), status: enq.status });
});
