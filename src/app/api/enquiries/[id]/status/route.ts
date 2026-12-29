import { z } from 'zod';
import { route, ok, parseJson, forbidden } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { hasPermission } from '@/lib/auth/permissions';
import { agentStatusAction, adminSetStatus } from '@/lib/enquiry/service';
import { audit } from '@/lib/audit';
import { lat, lng } from '@/lib/validation';
import { ENQUIRY_STATUSES } from '@/lib/constants';

const Body = z.object({ status: z.enum(ENQUIRY_STATUSES), note: z.string().trim().max(500).optional(), lat: lat.optional(), lng: lng.optional() });

// Agents: on_the_way / arrived / in_progress / completed (own enquiries only).
// Admins: any allowed transition, with a note (audited).
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req, ['agent', 'admin']);
  const body = await parseJson(req, Body);
  if (actor.role === 'agent') {
    if (actor.agentVerification !== 'approved') throw forbidden('Your agent account is not approved.');
    const e = await agentStatusAction(id, actor, body.status, body.note, body.lat != null && body.lng != null ? { lat: body.lat, lng: body.lng } : undefined);
    return ok({ status: e.status });
  }
  if (!hasPermission(actor.adminRole, 'enquiries.manage')) throw forbidden();
  const note = z.string().trim().min(3, 'Add a note explaining the change').parse(body.note ?? '');
  const e = await adminSetStatus(id, actor, body.status, note);
  await audit(actor, 'enquiry_status', 'enquiry', id, { to: body.status, note }, req);
  return ok({ status: e.status });
});
