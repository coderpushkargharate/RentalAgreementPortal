import { z } from 'zod';
import { route, ok, parseJson } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { KNOWN_PLACEHOLDERS } from '@/lib/agreements/render';
import { AgreementTemplate } from '@/models/misc';

export const dynamic = 'force-dynamic';

const Create = z.object({
  name: z.string().trim().min(3).max(150),
  description: z.string().trim().max(500).optional(),
  state: z.string().trim().max(80).optional(),
  agreementType: z.enum(['leave_and_license', 'rent_agreement']).default('leave_and_license'),
  body: z.string().min(50, 'Template body is too short').max(100_000),
  isDefault: z.boolean().default(false),
});

export const GET = route(async (req) => {
  await requireAdmin(req, 'templates.manage');
  const items = await AgreementTemplate.find({ deletedAt: null }).sort({ isDefault: -1, updatedAt: -1 }).lean();
  return ok({ items: items.map((t) => ({ ...t, id: String(t._id), _id: undefined })), placeholders: KNOWN_PLACEHOLDERS });
});

// New templates always start as "pending legal review".
export const POST = route(async (req) => {
  const actor = await requireAdmin(req, 'templates.manage');
  const body = await parseJson(req, Create);
  if (body.isDefault) await AgreementTemplate.updateMany({}, { $set: { isDefault: false } });
  const t = await AgreementTemplate.create({ ...body, version: 1, legalReviewStatus: 'pending_legal_review', active: true });
  await audit(actor, 'template_created', 'template', String(t._id), { name: body.name }, req);
  return ok({ id: String(t._id) }, { status: 201 });
});
