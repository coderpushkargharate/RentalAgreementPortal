import { route, ok } from '@/lib/http';
import { requireApprovedAgent } from '@/lib/auth/guard';
import { submitToBackOffice } from '@/lib/enquiry/charges';

export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireApprovedAgent(req);
  const e = await submitToBackOffice(id, actor);
  return ok({ status: e.status });
});
