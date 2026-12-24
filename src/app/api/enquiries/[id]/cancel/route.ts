import { z } from 'zod';
import { route, ok, parseJson, forbidden } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { hasPermission } from '@/lib/auth/permissions';
import { cancelEnquiry } from '@/lib/enquiry/service';
import { audit } from '@/lib/audit';

const Body = z.object({ reason: z.string().trim().min(3, 'Please give a reason').max(500) });

export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req, ['customer', 'admin']);
  if (actor.role === 'admin' && !hasPermission(actor.adminRole, 'enquiries.manage')) throw forbidden();
  const { reason } = await parseJson(req, Body);
  const e = await cancelEnquiry(id, actor, reason);
  if (actor.role === 'admin') await audit(actor, 'enquiry_cancelled', 'enquiry', id, { reason }, req);
  return ok({ status: e.status });
});
