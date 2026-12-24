import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, parseJson, notFound, forbidden } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { AgreementTemplate } from '@/models/misc';

const Patch = z.object({
  name: z.string().trim().min(3).max(150).optional(),
  description: z.string().trim().max(500).optional(),
  state: z.string().trim().max(80).optional(),
  agreementType: z.enum(['leave_and_license', 'rent_agreement']).optional(),
  body: z.string().min(50).max(100_000).optional(),
  active: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  // Marking a template legally reviewed is a super-admin decision and records who reviewed it.
  legalReview: z.object({ status: z.enum(['pending_legal_review', 'approved']), reviewedBy: z.string().trim().min(3).max(150) }).optional(),
});

export const GET = route<{ id: string }>(async (req, { id }) => {
  await requireAdmin(req, 'templates.manage');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  const t = await AgreementTemplate.findOne({ _id: id, deletedAt: null }).lean();
  if (!t) throw notFound();
  return ok({ ...t, id: String(t._id), _id: undefined });
});

export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'templates.manage');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  const body = await parseJson(req, Patch);
  const t = await AgreementTemplate.findOne({ _id: id, deletedAt: null });
  if (!t) throw notFound();
  const { legalReview, ...rest } = body;
  if (rest.body !== undefined && rest.body !== t.body) {
    // Any wording change creates a new version that needs legal review again.
    t.body = rest.body;
    t.version = (t.version || 1) + 1;
    t.legalReviewStatus = 'pending_legal_review';
    t.reviewedBy = undefined;
    t.reviewedAt = undefined;
  }
  for (const k of ['name', 'description', 'state', 'agreementType', 'active'] as const) if (rest[k] !== undefined) (t as unknown as Record<string, unknown>)[k] = rest[k];
  if (rest.isDefault) {
    await AgreementTemplate.updateMany({ _id: { $ne: t._id } }, { $set: { isDefault: false } });
    t.isDefault = true;
  } else if (rest.isDefault === false) t.isDefault = false;
  if (legalReview) {
    if (actor.adminRole !== 'super_admin') throw forbidden('Only a super admin can record legal review.');
    t.legalReviewStatus = legalReview.status;
    t.reviewedBy = legalReview.status === 'approved' ? legalReview.reviewedBy : undefined;
    t.reviewedAt = legalReview.status === 'approved' ? new Date() : undefined;
  }
  await t.save();
  await audit(actor, legalReview ? `template_${legalReview.status}` : 'template_updated', 'template', id, { version: t.version, reviewedBy: legalReview?.reviewedBy }, req);
  return ok({ version: t.version, legalReviewStatus: t.legalReviewStatus });
});

export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'templates.manage');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  await AgreementTemplate.updateOne({ _id: id }, { $set: { deletedAt: new Date(), active: false, isDefault: false } });
  await audit(actor, 'template_deleted', 'template', id, undefined, req);
  return ok({ deleted: true });
});
