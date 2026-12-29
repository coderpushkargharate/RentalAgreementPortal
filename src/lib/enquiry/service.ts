import { Types } from 'mongoose';
import { Enquiry, type EnquiryDoc } from '@/models/Enquiry';
import { Counter, ServicePricing, DocumentFile, Agreement, Draft } from '@/models/misc';
import { AgentProfile } from '@/models/AgentProfile';
import { User } from '@/models/User';
import type { Actor } from '../auth/guard';
import type { EnquiryCreateInput } from '../validation';
import { fromPoint, haversineKm, toPoint, type LatLng } from '../geo';
import { ApiError, badRequest, conflict, forbidden, notFound } from '../http';
import { getSettings } from '../settings';
import { logActivity } from './activity';
import { canTransition, AGENT_STATUS_ACTIONS, CUSTOMER_CANCELLABLE, TIMELINE_FIELD } from './status';
import { adminRecipients, notify, ALL_EXTERNAL } from '../notifications/service';
import { runAssignmentRound } from '../assignment/engine';
import { STATUS_LABELS, type DocumentKind, type EnquiryStatus } from '../constants';

type Lean = EnquiryDoc;

/** RA + yymmdd (IST) + '-' + daily sequence, e.g. RA261218-0007. Atomic via $inc. */
export async function nextEnquiryId(now = new Date()): Promise<string> {
  const ist = new Date(now.getTime() + 5.5 * 3600_000);
  const ymd = ist.toISOString().slice(2, 10).replace(/-/g, '');
  const c = await Counter.findOneAndUpdate({ _id: `enquiry-${ymd}` }, { $inc: { seq: 1 } }, { upsert: true, new: true }).lean();
  return `RA${ymd}-${String(c!.seq).padStart(4, '0')}`;
}

export async function createEnquiry(actor: Actor, input: EnquiryCreateInput): Promise<{ enquiry: Lean; created: boolean }> {
  const customerId = new Types.ObjectId(actor.id);
  const existing = await Enquiry.findOne({ customerId, idempotencyKey: input.idempotencyKey }).lean<Lean>();
  if (existing) return { enquiry: existing, created: false };

  // Price lines from the admin-managed catalogue; unknown codes are rejected.
  const codes = [...new Set(input.requiredServices)];
  const services = codes.length ? await ServicePricing.find({ code: { $in: codes }, active: true }).lean() : [];
  if (services.length !== codes.length) throw badRequest('One or more selected services are no longer available. Please refresh.');
  const items = services.map((s) => ({ code: s.code, name: s.name, price: s.price }));
  const total = items.reduce((sum, i) => sum + i.price, 0);
  const mrp = services.reduce((sum, s) => sum + Math.max(s.mrp || 0, s.price), 0);
  // Only the customer's own, unused draft can be attached.
  const draft = input.draftId ? await Draft.findOne({ _id: input.draftId, userId: customerId, enquiryId: null, deletedAt: null }).lean() : null;

  let enquiry: Lean;
  try {
    const doc = await Enquiry.create({
      enquiryId: await nextEnquiryId(),
      customerId,
      idempotencyKey: input.idempotencyKey,
      customer: { name: input.customerName, mobile: actor.mobile, email: input.customerEmail || actor.email },
      customerRole: input.customerRole,
      property: {
        address: input.property.address,
        area: input.property.area,
        city: input.property.city,
        pinCode: input.property.pinCode,
        type: input.property.type,
        location: toPoint({ lat: input.property.lat, lng: input.property.lng }),
        locationSource: input.property.locationSource,
      },
      owner: input.owner,
      tenant: input.tenant,
      terms: input.terms,
      requiredServices: codes,
      preferredVisit: input.preferredVisit,
      instructions: input.instructions,
      status: 'pending_assignment',
      visitType: input.visitType,
      draftId: draft?._id,
      pricing: { items, total, ...(mrp > total ? { mrp } : {}) },
      ...(input.preferredAgentId ? { assignment: { preferredAgentId: new Types.ObjectId(input.preferredAgentId) } } : {}),
    });
    enquiry = doc.toObject() as Lean;
  } catch (e) {
    // A double submit raced past the findOne above: return the first one.
    if ((e as { code?: number }).code === 11000) {
      const again = await Enquiry.findOne({ customerId, idempotencyKey: input.idempotencyKey }).lean<Lean>();
      if (again) return { enquiry: again, created: false };
    }
    throw e;
  }

  if (draft) {
    await Draft.updateOne({ _id: draft._id, enquiryId: null }, { $set: { enquiryId: enquiry._id } });
    // From here the paper follows the booking's own document rules.
    if (draft.documentId) await DocumentFile.updateOne({ _id: draft.documentId, enquiryId: null }, { $set: { enquiryId: enquiry._id } });
  }

  // Keep the customer's profile name / email filled in.
  await User.updateOne({ _id: customerId, $or: [{ email: { $exists: false } }, { email: null }, { email: '' }] }, { $set: { email: input.customerEmail } }).catch(() => {});

  await logActivity({ enquiryId: enquiry._id, actorId: actor.id, actorRole: 'customer', action: 'created', toStatus: 'pending_assignment', note: 'Enquiry submitted' });
  await notify({
    event: 'enquiry_created',
    enquiryId: enquiry._id,
    title: `Enquiry received · ${enquiry.enquiryId}`,
    body: 'We have received your rent agreement request and are finding the nearest available agent.',
    path: `/account/enquiries/${enquiry._id}`,
    recipients: [{ userId: customerId, mobile: actor.mobile, email: enquiry.customer.email, channels: ALL_EXTERNAL }],
  });
  await notify({
    event: 'enquiry_created',
    enquiryId: enquiry._id,
    title: `New enquiry ${enquiry.enquiryId}`,
    body: `${input.property.type.toUpperCase()} in ${input.property.area || input.property.city} ${input.property.pinCode}`,
    path: `/admin/enquiries/${enquiry._id}`,
    recipients: (await adminRecipients()).map((r) => ({ ...r, channels: [] })),
  });

  const after = await runAssignmentRound(enquiry._id).catch((e) => {
    console.error('[enquiry] assignment failed (will be retried by sweep)', e);
    return null;
  });
  return { enquiry: after || enquiry, created: true };
}

/**
 * Change status with an atomic compare-and-set on the current status.
 * Side effects (timeline, tracking stop, notifications) are applied here.
 */
export async function transition(
  enq: Lean,
  to: EnquiryStatus,
  actor: { id?: string; role: 'customer' | 'agent' | 'admin' | 'system'; name?: string },
  opts: { note?: string; set?: Record<string, unknown>; skipNotify?: boolean } = {},
): Promise<Lean> {
  const from = enq.status as EnquiryStatus;
  if (!canTransition(from, to)) throw conflict(`Cannot move from "${STATUS_LABELS[from]}" to "${STATUS_LABELS[to]}".`);
  const now = new Date();
  const set: Record<string, unknown> = { status: to, ...(opts.set || {}) };
  const tf = TIMELINE_FIELD[to];
  if (tf) set[tf] = now;
  if (to === 'completed' || to === 'cancelled') {
    set['tracking.active'] = false;
    set['tracking.stoppedAt'] = now;
    set['assignment.roundExpiresAt'] = null;
  }
  // A finished visit always enters the registration queue, whoever closes it.
  if (to === 'completed' && !enq.backOffice?.submittedAt) Object.assign(set, { 'backOffice.submittedAt': now, 'backOffice.stage': 'verify', 'backOffice.updatedAt': now });
  const updated = await Enquiry.findOneAndUpdate({ _id: enq._id, status: from }, { $set: set, $inc: { 'assignment.rev': 1 } }, { new: true }).lean<Lean>();
  if (!updated) throw conflict('This enquiry was updated by someone else. Please refresh.');

  await logActivity({ enquiryId: enq._id, actorId: actor.id, actorRole: actor.role, action: 'status', fromStatus: from, toStatus: to, note: opts.note });
  if (!opts.skipNotify) await notifyStatus(updated, to, opts.note);
  return updated;
}

async function notifyStatus(enq: Lean, to: EnquiryStatus, note?: string) {
  const customer = { userId: enq.customerId, mobile: enq.customer.mobile, email: enq.customer.email, channels: ALL_EXTERNAL };
  const path = `/account/enquiries/${enq._id}`;
  const agentUser = enq.assignedAgentId ? await agentUserFor(enq.assignedAgentId as Types.ObjectId) : null;
  const msg: Partial<Record<EnquiryStatus, { event: Parameters<typeof notify>[0]['event']; title: string; body: string }>> = {
    on_the_way: { event: 'agent_on_the_way', title: `Agent on the way · ${enq.enquiryId}`, body: `${agentUser?.name || 'Your agent'} is on the way to your property.` },
    arrived: { event: 'agent_arrived', title: `Agent arrived · ${enq.enquiryId}`, body: `${agentUser?.name || 'Your agent'} has arrived at your property.` },
    agreement_prepared: { event: 'agreement_pdf_ready', title: `Agreement draft ready · ${enq.enquiryId}`, body: 'Your agreement has been prepared. Review the PDF in your portal before signing.' },
    completed: { event: 'agreement_completed', title: `Agreement completed · ${enq.enquiryId}`, body: 'Your rent agreement service is complete. The signed copy is available in your portal.' },
    cancelled: { event: 'enquiry_cancelled', title: `Enquiry cancelled · ${enq.enquiryId}`, body: `Your enquiry has been cancelled.${note ? ` Reason: ${note}` : ''}` },
  };
  const m = msg[to];
  if (!m) return;
  await notify({ ...m, enquiryId: enq._id, path, recipients: [customer] });
  if (to === 'cancelled' && agentUser) {
    await notify({ event: 'enquiry_cancelled', enquiryId: enq._id, title: `Enquiry cancelled · ${enq.enquiryId}`, body: m.body, path: '/agent', recipients: [{ userId: agentUser._id, mobile: agentUser.mobile, channels: ['whatsapp', 'sms'] }] });
  }
}

async function agentUserFor(agentProfileId: Types.ObjectId) {
  const p = await AgentProfile.findById(agentProfileId, { userId: 1 }).lean();
  return p ? User.findById(p.userId, { name: 1, mobile: 1, email: 1 }).lean() : null;
}

/** Load an enquiry the actor is allowed to see, or throw 404 (never reveal existence). */
export async function loadForActor(id: string, actor: Actor): Promise<{ enq: Lean; relation: 'customer' | 'assigned_agent' | 'offered_agent' | 'admin' }> {
  if (!Types.ObjectId.isValid(id)) throw notFound('Enquiry not found.');
  const enq = await Enquiry.findById(id).lean<Lean>();
  if (!enq) throw notFound('Enquiry not found.');
  if (actor.role === 'admin') return { enq, relation: 'admin' };
  if (actor.role === 'customer' && String(enq.customerId) === actor.id) return { enq, relation: 'customer' };
  if (actor.role === 'agent' && actor.agentProfileId) {
    if (enq.assignedAgentId && String(enq.assignedAgentId) === actor.agentProfileId) return { enq, relation: 'assigned_agent' };
    const offered = (enq.assignment?.offers || []).some((o) => String(o.agentId) === actor.agentProfileId && o.response === 'pending' && enq.status === 'offered');
    if (offered) return { enq, relation: 'offered_agent' };
  }
  throw notFound('Enquiry not found.');
}

export async function cancelEnquiry(id: string, actor: Actor, reason: string): Promise<Lean> {
  const { enq, relation } = await loadForActor(id, actor);
  if (relation === 'customer') {
    if (!CUSTOMER_CANCELLABLE.includes(enq.status as EnquiryStatus))
      throw conflict('The agent is already on the way. Please contact support to cancel.');
  } else if (relation !== 'admin') throw forbidden();
  return transition(enq, 'cancelled', { id: actor.id, role: actor.role, name: actor.name }, {
    note: reason,
    set: { cancellation: { by: relation === 'admin' ? 'admin' : 'customer', reason, at: new Date() } },
  });
}

/** An arrival within this distance of the property pin counts as GPS verified. */
const ARRIVAL_RADIUS_M = 300;

/** Agent field actions: on_the_way → arrived → in_progress, and signed → completed. */
export async function agentStatusAction(id: string, actor: Actor, to: EnquiryStatus, note?: string, at?: LatLng): Promise<Lean> {
  const { enq, relation } = await loadForActor(id, actor);
  if (relation !== 'assigned_agent') throw forbidden('Only the assigned agent can update this enquiry.');
  if (AGENT_STATUS_ACTIONS[enq.status as EnquiryStatus] !== to) throw conflict(`You cannot mark this enquiry as ${STATUS_LABELS[to]} now.`);
  const extra: Record<string, unknown> = {};
  if (to === 'arrived' && at) {
    // Only the distance is kept, not the executive's position.
    const distanceM = Math.round(haversineKm(at, fromPoint(enq.property.location)!) * 1000);
    extra['field.arrivalGps'] = { distanceM, verified: distanceM <= ARRIVAL_RADIUS_M };
  }
  if (to === 'completed') {
    const signed = await DocumentFile.exists({ enquiryId: enq._id, kind: 'signed_agreement', deletedAt: null });
    if (!signed) throw new ApiError(409, 'signed_required', 'Upload the signed agreement before marking the enquiry completed.');
    Object.assign(extra, await commissionFor(enq));
  }
  return transition(enq, to, { id: actor.id, role: 'agent', name: actor.name }, { note, set: extra });
}

export async function commissionFor(enq: Lean): Promise<Record<string, unknown>> {
  const settings = await getSettings();
  const profile = enq.assignedAgentId ? await AgentProfile.findById(enq.assignedAgentId, { commissionRatePercent: 1 }).lean() : null;
  const rate = profile?.commissionRatePercent ?? settings.commission.defaultRatePercent;
  const gross = enq.payment?.status === 'paid' && enq.payment.amount != null ? enq.payment.amount : enq.pricing?.total || 0;
  const base = Math.max(0, gross - (enq.pricing?.gst || 0)); // no commission on tax
  return { commission: { ratePercent: rate, amount: Math.round((base * rate) / 100) } };
}

/** Admin moves status manually (any allowed transition), with a mandatory note. */
export async function adminSetStatus(id: string, actor: Actor, to: EnquiryStatus, note: string): Promise<Lean> {
  const { enq } = await loadForActor(id, actor);
  if (['accepted', 'on_the_way', 'arrived', 'in_progress', 'agreement_prepared', 'signed', 'completed'].includes(to) && !enq.assignedAgentId)
    throw conflict('Assign an agent first.');
  if (to === 'offered' || to === 'pending_assignment') {
    // Restart automatic assignment.
    const reset = await Enquiry.findOneAndUpdate(
      { _id: enq._id, status: { $in: ['manual_queue', 'pending_assignment', 'offered'] } },
      { $set: { status: 'pending_assignment', 'assignment.round': 0 }, $inc: { 'assignment.rev': 1 } },
      { new: true },
    ).lean<Lean>();
    if (!reset) throw conflict('Automatic assignment can only be restarted for unassigned enquiries.');
    await logActivity({ enquiryId: enq._id, actorId: actor.id, actorRole: 'admin', action: 'restart_assignment', note, internal: true });
    return (await runAssignmentRound(enq._id, { force: true })) || reset;
  }
  // Document-backed stages need their document even when an admin sets them, so a
  // "prepared" or "signed" status always corresponds to a real file.
  const requiredDoc: Partial<Record<EnquiryStatus, [DocumentKind, string]>> = {
    agreement_prepared: ['prepared_agreement', 'Generate the agreement PDF first.'],
    signed: ['signed_agreement', 'Upload the signed agreement first.'],
    completed: ['signed_agreement', 'Upload the signed agreement before marking the enquiry completed.'],
  };
  const req = requiredDoc[to];
  if (req && !(await DocumentFile.exists({ enquiryId: enq._id, kind: req[0], deletedAt: null }))) throw new ApiError(409, 'document_required', req[1]);
  const extra = to === 'completed' ? await commissionFor(enq) : {};
  if (to === 'cancelled') Object.assign(extra, { cancellation: { by: 'admin', reason: note, at: new Date() } });
  return transition(enq, to, { id: actor.id, role: 'admin', name: actor.name }, { note, set: extra });
}

export async function agreementExists(enquiryId: Types.ObjectId) {
  return Agreement.exists({ enquiryId });
}
