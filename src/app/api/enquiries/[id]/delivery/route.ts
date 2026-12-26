import { z } from 'zod';
import { route, ok, parseJson } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { deliveryAction } from '@/lib/enquiry/delivery';
import { DELIVERY_ACTIONS } from '@/lib/constants';

const Body = z.object({ action: z.enum(DELIVERY_ACTIONS) });

// Challan + registered agreement hand-over (see lib/enquiry/delivery.ts).
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req, ['agent', 'admin']);
  const { action } = await parseJson(req, Body);
  const e = await deliveryAction(id, actor, action);
  if (actor.role === 'admin') await audit(actor, `delivery_${action}`, 'enquiry', id, undefined, req);
  return ok({ delivery: e.delivery });
});
