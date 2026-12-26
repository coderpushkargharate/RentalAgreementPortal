import { z } from 'zod';
import { route, ok, parseJson } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { chooseAgent } from '@/lib/assignment/engine';
import { loadForActor } from '@/lib/enquiry/service';
import { rateLimit } from '@/lib/rate-limit';
import { objectId } from '@/lib/validation';

const Body = z.object({ agentId: objectId });

// The customer picks an agent for a booking that has none yet.
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req, ['customer']);
  await rateLimit('choose-agent', actor.id, 20, 3600);
  const { agentId } = await parseJson(req, Body);
  const { enq } = await loadForActor(id, actor);
  const e = await chooseAgent(enq, agentId, actor.id);
  return ok({ status: e.status });
});
