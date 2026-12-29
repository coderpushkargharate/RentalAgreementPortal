import { route, ok, parseJson } from '@/lib/http';
import { requireApprovedAgent } from '@/lib/auth/guard';
import { ChargesSchema, shareCharges } from '@/lib/enquiry/charges';

// The executive's final bill; from here the customer sees it as the amount to pay.
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireApprovedAgent(req);
  const e = await shareCharges(id, actor, await parseJson(req, ChargesSchema));
  return ok({ pricing: e.pricing });
});
