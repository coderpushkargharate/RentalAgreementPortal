import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { DocumentFile, Agreement } from '@/models/misc';
import { Enquiry } from '@/models/Enquiry';
import type { Actor } from '../auth/guard';
import { hasPermission } from '../auth/permissions';
import { badRequest, conflict, forbidden, notFound } from '../http';
import { getSettings } from '../settings';
import { loadForActor, transition } from '../enquiry/service';
import { logActivity } from '../enquiry/activity';
import { putFile, getFile } from './storage';
import { validateUpload, UploadError, type AllowedExt } from './validate';
import { BACK_OFFICE_KINDS, BACK_OFFICE_MAX_MB, BACK_OFFICE_STATUSES, EXECUTIVE_DOC_KINDS, isBackOfficeKind, type DocumentKind, type EnquiryStatus, type ExecutiveDocKind } from '../constants';

const isExecutiveKind = (k: string) => (EXECUTIVE_DOC_KINDS as readonly string[]).includes(k);

// Who may upload which kind of document on an enquiry.
const CUSTOMER_KINDS: DocumentKind[] = ['owner_id_proof', 'tenant_id_proof', 'property_proof', 'photo', 'other'];
const AGENT_KINDS: DocumentKind[] = ['owner_id_proof', 'tenant_id_proof', 'property_proof', 'photo', 'signed_agreement', 'e_stamp_certificate', 'registration_receipt', 'other'];

export async function uploadEnquiryDocument(enquiryId: string, actor: Actor, file: File, kind: DocumentKind, note?: string) {
  const { enq, relation } = await loadForActor(enquiryId, actor);
  if (relation === 'offered_agent') throw forbidden('Accept the enquiry before uploading documents.');
  if (relation === 'customer' && !CUSTOMER_KINDS.includes(kind)) throw forbidden('Customers cannot upload this document type.');
  if (relation === 'assigned_agent' && !AGENT_KINDS.includes(kind)) throw forbidden('Agents cannot upload this document type.');
  const canUpload = hasPermission(actor.adminRole, 'enquiries.manage') || (isBackOfficeKind(kind) && hasPermission(actor.adminRole, 'backoffice.manage'));
  if (relation === 'admin' && !canUpload) throw forbidden();
  if (['cancelled'].includes(enq.status)) throw conflict('This enquiry is cancelled.');
  if (relation === 'customer' && enq.status === 'completed') throw conflict('This enquiry is already completed.');

  const backOffice = isBackOfficeKind(kind);
  if (backOffice) {
    if (relation !== 'admin') throw forbidden('Only the back office can upload this document type.');
    if (!BACK_OFFICE_STATUSES.includes(enq.status as EnquiryStatus)) throw conflict('The agreement must be signed before the challan and registered agreement are uploaded.');
    if (enq.delivery?.sentAt) throw conflict('These documents have already been sent to the agent.');
  }

  const settings = await getSettings();
  const allow: AllowedExt[] | undefined = backOffice ? ['pdf', 'jpg', 'png'] : undefined;
  let v;
  try {
    v = await validateUpload(file, { maxMb: backOffice ? BACK_OFFICE_MAX_MB[kind] : settings.uploads.maxSizeMb, allow });
  } catch (e) {
    if (e instanceof UploadError) throw badRequest(e.message);
    throw e;
  }
  if (kind === 'signed_agreement' && !['agreement_prepared', 'signed'].includes(enq.status))
    throw conflict('Generate and review the agreement before uploading the signed copy.');

  const stored = await putFile(v.buf, v.ext, v.mimeType, `enquiries/${enq._id}`);
  const doc = await DocumentFile.create({
    enquiryId: enq._id,
    kind,
    originalName: v.name,
    mimeType: v.mimeType,
    sizeBytes: v.buf.length,
    sha256: createHash('sha256').update(v.buf).digest('hex'),
    storageDriver: stored.driver,
    storageKey: stored.key,
    uploadedBy: new Types.ObjectId(actor.id),
    uploadedByRole: actor.role,
    note,
  });
  await logActivity({ enquiryId: enq._id, actorId: actor.id, actorRole: actor.role, action: 'document_uploaded', note: `${kind.replace(/_/g, ' ')}: ${v.name}`, internal: backOffice });
  // A new challan / registered copy replaces the earlier one.
  if (backOffice) await DocumentFile.updateMany({ enquiryId: enq._id, kind, _id: { $ne: doc._id }, deletedAt: null }, { $set: { deletedAt: new Date(), note: 'Superseded by a newer upload' } });

  // Agreement stage follows the documents that actually exist.
  if (kind === 'signed_agreement') {
    await Agreement.updateOne(
      { enquiryId: enq._id },
      { $set: { stage: 'signed', signedDocId: doc._id }, $push: { history: { stage: 'signed', action: 'signed_uploaded', by: actor.id, byRole: actor.role, at: new Date() } } },
    );
    if (enq.status === 'agreement_prepared') await transition(enq, 'signed', { id: actor.id, role: actor.role, name: actor.name }, { note: 'Signed agreement uploaded' });
  }
  if (kind === 'e_stamp_certificate') {
    await Agreement.updateOne({ enquiryId: enq._id, stage: { $in: ['signed', 'prepared'] } }, { $set: { eStampDocId: doc._id } });
  }
  if (kind === 'registration_receipt') {
    await Agreement.updateOne({ enquiryId: enq._id }, { $set: { registrationDocId: doc._id } });
  }
  return { id: String(doc._id), kind, name: v.name, mimeType: v.mimeType, sizeBytes: v.buf.length };
}

/** Both back-office documents exist (required before sending to the agent). */
export async function backOfficeDocsReady(enquiryId: Types.ObjectId): Promise<boolean> {
  const kinds = await DocumentFile.distinct('kind', { enquiryId, kind: { $in: BACK_OFFICE_KINDS }, deletedAt: null });
  return kinds.length === BACK_OFFICE_KINDS.length;
}

/** Store a file that belongs to a person rather than a booking (draft source, personnel paper). */
export async function uploadOwnedDocument(owner: string, by: Actor, file: File, kind: ExecutiveDocKind | 'other', folder: string) {
  const settings = await getSettings();
  let v;
  try {
    v = await validateUpload(file, { maxMb: settings.uploads.maxSizeMb });
  } catch (e) {
    if (e instanceof UploadError) throw badRequest(e.message);
    throw e;
  }
  const stored = await putFile(v.buf, v.ext, v.mimeType, folder);
  const doc = await DocumentFile.create({
    ownerUserId: owner,
    kind,
    originalName: v.name,
    mimeType: v.mimeType,
    sizeBytes: v.buf.length,
    sha256: createHash('sha256').update(v.buf).digest('hex'),
    storageDriver: stored.driver,
    storageKey: stored.key,
    uploadedBy: by.id,
    uploadedByRole: by.role,
  });
  return { id: doc._id, name: v.name, buf: v.buf, mimeType: v.mimeType };
}

export async function uploadAgentPhoto(userId: string, file: File) {
  let v;
  try {
    v = await validateUpload(file, { maxMb: 5, allow: ['jpg', 'png', 'webp'] });
  } catch (e) {
    if (e instanceof UploadError) throw badRequest(e.message);
    throw e;
  }
  const stored = await putFile(v.buf, v.ext, v.mimeType, 'agents');
  const doc = await DocumentFile.create({
    ownerUserId: userId,
    kind: 'agent_photo',
    originalName: v.name,
    mimeType: v.mimeType,
    sizeBytes: v.buf.length,
    sha256: createHash('sha256').update(v.buf).digest('hex'),
    storageDriver: stored.driver,
    storageKey: stored.key,
    uploadedBy: userId,
    uploadedByRole: 'agent',
  });
  return doc._id;
}

/** Authorise and read one document. 404 for anything the actor may not see. */
export async function readDocument(id: string, actor: Actor) {
  if (!Types.ObjectId.isValid(id)) throw notFound();
  const doc = await DocumentFile.findOne({ _id: id, deletedAt: null }).lean();
  if (!doc) throw notFound();
  if (doc.kind === 'agent_photo') {
    // Agent profile photos are visible to signed-in users (shown on the customer's enquiry page).
  } else if (actor.role === 'admin') {
    // Personnel papers need access to executives, not just to booking documents.
    if (!hasPermission(actor.adminRole, isExecutiveKind(doc.kind) ? 'agents.manage' : 'documents.view')) throw notFound();
  } else if (!doc.enquiryId && doc.ownerUserId && String(doc.ownerUserId) === actor.id) {
    // Their own draft paper or personnel document.
  } else {
    if (!doc.enquiryId) throw notFound();
    const { relation, enq } = await loadForActor(String(doc.enquiryId), actor).catch(() => ({ relation: null, enq: null }));
    // Offered-but-not-accepted agents never see customer documents.
    if (relation !== 'customer' && relation !== 'assigned_agent') throw notFound();
    // Back-office documents stay private until they are sent.
    if (isBackOfficeKind(doc.kind) && !enq?.delivery?.sentAt) throw notFound();
  }
  const buf = await getFile({ driver: doc.storageDriver as 'local' | 's3', key: doc.storageKey });
  return { doc, buf };
}

export async function softDeleteDocument(id: string, actor: Actor) {
  const doc = await DocumentFile.findOne({ _id: id, deletedAt: null });
  if (!doc) throw notFound();
  if (actor.role === 'admin') {
    // Read-only staff (support) may view documents but never remove them.
    if (!hasPermission(actor.adminRole, isExecutiveKind(doc.kind) ? 'agents.manage' : 'enquiries.manage')) throw forbidden();
  } else {
    // Uploaders may remove their own supporting documents while the visit is still open.
    if (String(doc.uploadedBy) !== actor.id || ['prepared_agreement', 'signed_agreement'].includes(doc.kind)) throw forbidden();
    const enq = doc.enquiryId ? await Enquiry.findById(doc.enquiryId, { status: 1 }).lean() : null;
    if (enq && ['completed', 'cancelled'].includes(enq.status as EnquiryStatus)) throw conflict('Documents of closed enquiries cannot be removed.');
  }
  if (isBackOfficeKind(doc.kind) && doc.enquiryId && (await Enquiry.exists({ _id: doc.enquiryId, 'delivery.sentAt': { $ne: null } })))
    throw conflict('This document has already been sent to the agent and cannot be removed.');
  doc.deletedAt = new Date();
  await doc.save();
  if (doc.enquiryId) await logActivity({ enquiryId: doc.enquiryId, actorId: actor.id, actorRole: actor.role, action: 'document_removed', note: doc.originalName, internal: actor.role === 'admin' });
}
