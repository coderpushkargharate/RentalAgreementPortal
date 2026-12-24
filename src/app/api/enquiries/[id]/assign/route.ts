import { z } from 'zod';
import { route, ok, parseJson } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { objectId } from '@/lib/validation';
import { manualAssign } from '@/lib/assignment/engine';
import { audit } from '@/lib/audit';

const Body = z.object({ agentId: objectId, note: z.string().trim().max(300).optional() });

export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'enquiries.manage');
  const body = await parseJson(req, Body);
  const e = await manualAssign(id, body.agentId, actor, body.note);
  await audit(actor, 'enquiry_assigned', 'enquiry', id, { agentId: body.agentId, note: body.note }, req);
  return ok({ status: e.status, assignedAgentId: String(e.assignedAgentId) });
});
