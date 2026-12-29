import { route, ok, parseJson } from '@/lib/http';
import { requireApprovedAgent } from '@/lib/auth/guard';
import { FieldActionSchema, recordFieldStep } from '@/lib/enquiry/charges';

// On-site steps that do not change the status (called, portal entry, biometric).
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireApprovedAgent(req);
  const e = await recordFieldStep(id, actor, await parseJson(req, FieldActionSchema));
  return ok({ field: e.field });
});
