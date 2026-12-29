import { route, ok, parseJson } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { backOfficeAction, BackOfficeActionSchema } from '@/lib/enquiry/back-office';

export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'backoffice.manage');
  const body = await parseJson(req, BackOfficeActionSchema);
  const e = await backOfficeAction(id, actor, body);
  await audit(actor, `back_office_${body.action}`, 'enquiry', id, undefined, req);
  return ok({ backOffice: e.backOffice, delivery: e.delivery });
});
