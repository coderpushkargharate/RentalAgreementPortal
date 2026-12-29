import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { z } from 'zod';
import { Agreement, AgreementTemplate, DocumentFile, Draft } from '@/models/misc';
import { Enquiry, type EnquiryDoc } from '@/models/Enquiry';
import type { Actor } from '../auth/guard';
import { hasPermission } from '../auth/permissions';
import { ApiError, conflict, forbidden, notFound } from '../http';
import { getSettings } from '../settings';
import { loadForActor, transition } from '../enquiry/service';
import { logActivity } from '../enquiry/activity';
import { putFile } from '../documents/storage';
import { PROPERTY_TYPE_LABELS, type DocumentKind, type PropertyType } from '../constants';
import { buildAgreementPdf } from './pdf';
import { missingRequired, placeholderValues, renderTemplate, type AgreementDetails } from './render';

// Only masked ID numbers are stored: X / * placeholders and AT MOST the last 4
// digits (e.g. XXXX-XXXX-1234). A full Aadhaar or other complete ID is refused.
const maskedId = z
  .string()
  .trim()
  .max(30)
  .regex(/^[Xx*\d\s-]*$/, 'Use a masked ID number (e.g. XXXX-XXXX-1234)')
  .refine((v) => (v.match(/\d/g) || []).length <= 4, 'Enter only the last 4 digits; mask the rest with X (e.g. XXXX-XXXX-1234)')
  .optional();

export const AgreementDetailsSchema = z.object({
  ownerName: z.string().trim().max(120).optional(),
  ownerAge: z.coerce.number().int().min(18).max(120).optional(),
  ownerAddress: z.string().trim().max(500).optional(),
  ownerMobile: z.string().trim().max(15).optional(),
  ownerIdType: z.string().trim().max(40).optional(),
  ownerIdNumberMasked: maskedId,
  tenantName: z.string().trim().max(120).optional(),
  tenantAge: z.coerce.number().int().min(18).max(120).optional(),
  tenantAddress: z.string().trim().max(500).optional(),
  tenantMobile: z.string().trim().max(15).optional(),
  tenantIdType: z.string().trim().max(40).optional(),
  tenantIdNumberMasked: maskedId,
  propertyAddress: z.string().trim().max(500).optional(),
  propertyType: z.string().trim().max(60).optional(),
  monthlyRent: z.coerce.number().min(0).max(10_000_000).optional(),
  securityDeposit: z.coerce.number().min(0).max(100_000_000).optional(),
  durationMonths: z.coerce.number().int().min(1).max(60).optional(),
  startDate: z.coerce.date().optional(),
  rentDueDay: z.coerce.number().int().min(1).max(28).optional(),
  noticePeriodDays: z.coerce.number().int().min(0).max(365).optional(),
  lockInMonths: z.coerce.number().int().min(0).max(60).optional(),
  escalationPercent: z.coerce.number().min(0).max(100).optional(),
  maintenanceAmount: z.coerce.number().min(0).max(1_000_000).optional(),
  maintenanceBy: z.enum(['owner', 'tenant', 'shared']).optional(),
  permittedUse: z.string().trim().max(200).optional(),
  additionalTerms: z.string().trim().max(5000).optional(),
  witness1: z.string().trim().max(200).optional(),
  witness2: z.string().trim().max(200).optional(),
});

/** Create the agreement record on first use, pre-filled from the enquiry. */
export async function ensureAgreement(enq: EnquiryDoc) {
  const existing = await Agreement.findOne({ enquiryId: enq._id });
  if (existing) return existing;
  const details: AgreementDetails = {
    ownerName: enq.owner?.name || undefined,
    ownerMobile: enq.owner?.mobile || undefined,
    ownerAddress: enq.owner?.address || undefined,
    tenantName: enq.tenant?.name || undefined,
    tenantMobile: enq.tenant?.mobile || undefined,
    tenantAddress: enq.tenant?.address || undefined,
    propertyAddress: enq.property.address,
    propertyType: PROPERTY_TYPE_LABELS[enq.property.type as PropertyType] || enq.property.type,
    monthlyRent: enq.terms.monthlyRent,
    securityDeposit: enq.terms.securityDeposit,
    durationMonths: enq.terms.durationMonths,
    startDate: enq.terms.startDate,
    permittedUse: 'Residential use only',
  };
  // Details captured from a document or by voice fill what the booking left empty.
  if (enq.draftId) {
    const draft = await Draft.findById(enq.draftId, { fields: 1 }).lean();
    const allowed = AgreementDetailsSchema.safeParse(draft?.fields || {});
    if (allowed.success) for (const [k, v] of Object.entries(allowed.data)) if (v !== undefined && v !== '' && !(details as Record<string, unknown>)[k]) (details as Record<string, unknown>)[k] = v;
  }
  try {
    return await Agreement.create({ enquiryId: enq._id, stage: 'draft', details, history: [{ stage: 'draft', action: 'created', byRole: 'system', at: new Date() }] });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return (await Agreement.findOne({ enquiryId: enq._id }))!;
    throw e;
  }
}

function canEdit(relation: string, actor: Actor) {
  return relation === 'assigned_agent' || (relation === 'admin' && hasPermission(actor.adminRole, 'enquiries.manage'));
}

export async function updateAgreementDetails(enquiryId: string, actor: Actor, patch: z.infer<typeof AgreementDetailsSchema>) {
  const { enq, relation } = await loadForActor(enquiryId, actor);
  if (!canEdit(relation, actor)) throw forbidden('Only the assigned agent or an admin can edit agreement details.');
  if (!['arrived', 'in_progress', 'agreement_prepared'].includes(enq.status)) throw conflict('Agreement details can be edited once the agent has arrived and before signing.');
  const ag = await ensureAgreement(enq);
  if (['signed', 'e_stamped', 'registered'].includes(ag.stage)) throw conflict('The agreement is already signed; details are locked.');
  const set: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) if (v !== undefined) set[`details.${k}`] = v;
  await Agreement.updateOne({ _id: ag._id }, { $set: set, $push: { history: { stage: ag.stage, action: 'details_updated', by: actor.id, byRole: actor.role, at: new Date() } } });
  // The terms agreed at the visit replace those of the booking (agreement period, renewals).
  const terms: Record<string, unknown> = {};
  for (const k of ['monthlyRent', 'securityDeposit', 'durationMonths', 'startDate'] as const) if (patch[k] !== undefined) terms[`terms.${k}`] = patch[k];
  if (Object.keys(terms).length) await Enquiry.updateOne({ _id: enq._id }, { $set: terms });
  await logActivity({ enquiryId: enq._id, actorId: actor.id, actorRole: actor.role, action: 'agreement_details', note: 'Agreement details updated', internal: true });
  return Agreement.findById(ag._id).lean();
}

export async function generateAgreementPdf(enquiryId: string, actor: Actor, templateId?: string) {
  const { enq, relation } = await loadForActor(enquiryId, actor);
  if (!canEdit(relation, actor)) throw forbidden('Only the assigned agent or an admin can generate the agreement.');
  if (!['in_progress', 'agreement_prepared'].includes(enq.status)) throw conflict('Start the service (verify requirements) before generating the agreement.');
  const ag = await ensureAgreement(enq);
  if (['signed', 'e_stamped', 'registered'].includes(ag.stage)) throw conflict('The agreement is already signed and cannot be regenerated.');

  const tpl = templateId
    ? await AgreementTemplate.findOne({ _id: Types.ObjectId.isValid(templateId) ? templateId : null, active: true, deletedAt: null }).lean()
    : (await AgreementTemplate.findOne({ active: true, isDefault: true, deletedAt: null }).lean()) || (await AgreementTemplate.findOne({ active: true, deletedAt: null }).sort({ updatedAt: -1 }).lean());
  if (!tpl) throw new ApiError(409, 'no_template', 'No active agreement template is configured. Ask an admin to add one.');

  const details = (ag.toObject().details || {}) as AgreementDetails;
  const missing = missingRequired(details);
  if (missing.length) throw new ApiError(400, 'incomplete', `Fill in before generating: ${missing.join(', ')}`);

  const settings = await getSettings();
  const values = placeholderValues(details, { enquiryId: enq.enquiryId, city: enq.property.city });
  const { text, unfilled } = renderTemplate(tpl.body, values);
  const now = new Date();
  const pdfBuf = await buildAgreementPdf({
    title: tpl.agreementType === 'rent_agreement' ? 'Rent Agreement' : 'Leave and License Agreement',
    text,
    enquiryId: enq.enquiryId,
    brandName: settings.content.brandName,
    templateName: tpl.name,
    templateVersion: tpl.version || 1,
    pendingLegalReview: tpl.legalReviewStatus !== 'approved',
    generatedAt: now,
  });
  const stored = await putFile(pdfBuf, 'pdf', 'application/pdf', `enquiries/${enq._id}`);
  const doc = await DocumentFile.create({
    enquiryId: enq._id,
    kind: 'prepared_agreement',
    originalName: `${enq.enquiryId}-agreement-v${(ag.history?.filter((h) => h.action === 'generated').length || 0) + 1}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: pdfBuf.length,
    sha256: createHash('sha256').update(pdfBuf).digest('hex'),
    storageDriver: stored.driver,
    storageKey: stored.key,
    uploadedBy: actor.id,
    uploadedByRole: actor.role,
    note: `Template: ${tpl.name} v${tpl.version}`,
  });
  // Older prepared versions are superseded (kept for history, hidden from lists).
  await DocumentFile.updateMany({ enquiryId: enq._id, kind: 'prepared_agreement', _id: { $ne: doc._id }, deletedAt: null }, { $set: { deletedAt: now, note: 'Superseded by a newer version' } });
  await Agreement.updateOne(
    { _id: ag._id },
    {
      $set: { stage: 'prepared', preparedDocId: doc._id, templateId: tpl._id, templateVersion: tpl.version, templateLegalStatus: tpl.legalReviewStatus },
      $push: { history: { stage: 'prepared', action: 'generated', by: actor.id, byRole: actor.role, at: now, note: `${tpl.name} v${tpl.version}` } },
    },
  );
  if (enq.status === 'in_progress') {
    await transition(enq, 'agreement_prepared', { id: actor.id, role: actor.role, name: actor.name }, { note: 'Agreement PDF generated' });
  } else {
    await logActivity({ enquiryId: enq._id, actorId: actor.id, actorRole: actor.role, action: 'agreement_regenerated', note: 'Agreement PDF regenerated' });
  }
  return { documentId: String(doc._id), unfilledPlaceholders: unfilled, pendingLegalReview: tpl.legalReviewStatus !== 'approved' };
}

/**
 * Record e-stamping / registration. Only allowed when the matching proof document
 * (e-stamp certificate / registration receipt) has been uploaded — the portal never
 * claims a document is e-stamped or registered without evidence.
 */
export async function recordStatutoryStep(enquiryId: string, actor: Actor, step: 'e_stamped' | 'registered', reference: string) {
  const { enq, relation } = await loadForActor(enquiryId, actor);
  if (!canEdit(relation, actor) && !(relation === 'admin' && hasPermission(actor.adminRole, 'backoffice.manage'))) throw forbidden();
  const ag = await Agreement.findOne({ enquiryId: enq._id });
  if (!ag) throw notFound('Agreement not found.');
  if (!['signed', 'e_stamped'].includes(ag.stage) && !(step === 'e_stamped' && ag.stage === 'prepared'))
    throw conflict(step === 'registered' ? 'The agreement must be signed before registration.' : 'Prepare the agreement first.');
  // The final registered copy uploaded by the back office is also valid proof of registration.
  const kinds: DocumentKind[] = step === 'e_stamped' ? ['e_stamp_certificate'] : relation === 'admin' ? ['registration_receipt', 'registered_agreement'] : ['registration_receipt'];
  const proof = await DocumentFile.findOne({ enquiryId: enq._id, kind: { $in: kinds }, deletedAt: null }).sort({ createdAt: -1 }).lean();
  if (!proof) throw new ApiError(409, 'proof_required', `Upload the ${step === 'e_stamped' ? 'e-stamp certificate' : 'registration receipt'} first.`);
  const set: Record<string, unknown> =
    step === 'e_stamped' ? { eStampReference: reference, eStampDocId: proof._id } : { stage: 'registered', registrationReference: reference, registrationDocId: proof._id };
  if (step === 'e_stamped' && ag.stage === 'signed') set.stage = 'e_stamped';
  await Agreement.updateOne({ _id: ag._id }, { $set: set, $push: { history: { stage: (set.stage as string) || ag.stage, action: step, by: actor.id, byRole: actor.role, at: new Date(), note: reference } } });
  await logActivity({ enquiryId: enq._id, actorId: actor.id, actorRole: actor.role, action: step, note: `Reference: ${reference}` });
  return Agreement.findById(ag._id).lean();
}
