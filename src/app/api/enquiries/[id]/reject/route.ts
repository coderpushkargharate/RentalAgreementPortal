import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, parseJson, notFound } from '@/lib/http';
import { requireApprovedAgent } from '@/lib/auth/guard';
import { rejectOffer } from '@/lib/assignment/engine';

const Body = z.object({ reason: z.string().trim().min(3, 'Please give a reason').max(300) });

export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireApprovedAgent(req);
  if (!Types.ObjectId.isValid(id)) throw notFound();
  const { reason } = await parseJson(req, Body);
  await rejectOffer(id, actor.agentProfileId, actor.id, reason);
  return ok({ rejected: true });
});
