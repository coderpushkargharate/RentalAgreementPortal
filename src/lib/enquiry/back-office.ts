import { z } from 'zod';
import { Enquiry, type EnquiryDoc } from '@/models/Enquiry';
import { Agreement } from '@/models/misc';
import type { Actor } from '../auth/guard';
import { ApiError, conflict, notFound } from '../http';
import { notify, ALL_EXTERNAL } from '../notifications/service';
import { recordStatutoryStep } from '../agreements/service';
import { backOfficeDocsReady } from '../documents/service';
import { BACK_OFFICE_CHECKS, type BackOfficeStage } from '../constants';
import { logActivity } from './activity';
import { deliveryAction } from './delivery';
import { loadForActor } from './service';

// Registration queue: verify -> challan -> submitted -> (query <-> follow_up) -> completed.
// Every move is conditional on the stage it leaves, so two people working on the
// same file can never skip or repeat a step. Numbers are typed in from official
// papers; the portal does not talk to any government system.

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date').transform((v) => new Date(`${v}T00:00:00.000Z`));
const text = (label: string) => z.string().trim().min(3, `Enter ${label}`).max(500);

export const BackOfficeActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save_checks'), checks: z.object(Object.fromEntries(BACK_OFFICE_CHECKS.map((c) => [c, z.boolean()])) as Record<(typeof BACK_OFFICE_CHECKS)[number], z.ZodBoolean>) }),
  z.object({ action: z.literal('forward_to_challan') }),
  z.object({
    action: z.literal('save_challan'),
    grn: z.string().trim().min(5, 'Enter the GRN number').max(60),
    challanDate: day,
    challanAmount: z.coerce.number().min(1, 'Enter the challan amount').max(100_000_000),
    dscNumber: z.string().trim().min(3, 'Enter the DSC number').max(80),
    dscDate: day,
  }),
  z.object({ action: z.literal('submit_government'), reference: z.string().trim().min(3, 'Enter the submission number').max(80) }),
  z.object({ action: z.literal('raise_query'), text: text('the query') }),
  z.object({ action: z.literal('resolve_query'), reply: text('the reply sent') }),
  z.object({ action: z.literal('follow_up'), note: text('a follow-up note'), nextAt: day.optional() }),
  z.object({ action: z.literal('complete'), registrationReference: z.string().trim().min(3, 'Enter the registration number').max(80) }),
]);
export type BackOfficeAction = z.infer<typeof BackOfficeActionSchema>;

/** Files handed over by the executive (older completed jobs have no submittedAt). */
export const QUEUE_FILTER = { $or: [{ 'backOffice.submittedAt': { $ne: null } }, { status: 'completed' }], status: { $ne: 'cancelled' } };

/** Where a file is now. Files from before the queue existed start at "verify", or are done if sent. */
export function stageOf(e: Pick<EnquiryDoc, 'backOffice' | 'delivery'>): BackOfficeStage {
  if (e.delivery?.sentAt) return 'completed';
  return e.backOffice?.stage || 'verify';
}
export const stageFilter = (s: BackOfficeStage): Record<string, unknown> =>
  s === 'completed' ? { 'delivery.sentAt': { $ne: null } } : { 'delivery.sentAt': null, 'backOffice.stage': s === 'verify' ? { $in: ['verify', null] } : s };

export async function backOfficeAction(id: string, actor: Actor, a: BackOfficeAction): Promise<EnquiryDoc> {
  const { enq } = await loadForActor(id, actor);
  if (!(await Enquiry.exists({ _id: enq._id, ...QUEUE_FILTER }))) throw conflict('The executive has not sent this file to the back office yet.');
  const stage = stageOf(enq);
  const now = new Date();
  const b = enq.backOffice || {};
  let from: BackOfficeStage[];
  const set: Record<string, unknown> = { 'backOffice.updatedAt': now };
  const push: Record<string, unknown> = {};
  let log = '';
  let note: string | undefined;
  let extra: Record<string, unknown> = {};

  switch (a.action) {
    case 'save_checks':
      from = ['verify'];
      set['backOffice.checks'] = a.checks;
      break;
    case 'forward_to_challan':
      from = ['verify'];
      if (!BACK_OFFICE_CHECKS.every((c) => b.checks?.[c])) throw new ApiError(409, 'checks_required', 'Tick and save every check before forwarding.');
      extra = Object.fromEntries(BACK_OFFICE_CHECKS.map((c) => [`backOffice.checks.${c}`, true]));
      Object.assign(set, { 'backOffice.stage': 'challan', 'backOffice.verifiedAt': now });
      log = 'back_office_verified';
      break;
    case 'save_challan':
      from = ['challan'];
      Object.assign(set, { 'backOffice.grn': a.grn, 'backOffice.challanDate': a.challanDate, 'backOffice.challanAmount': a.challanAmount, 'backOffice.dscNumber': a.dscNumber, 'backOffice.dscDate': a.dscDate, 'backOffice.challanAt': now });
      log = 'challan_prepared';
      note = `GRN ${a.grn}`;
      break;
    case 'submit_government':
      from = ['challan'];
      if (!b.challanAt) throw conflict('Save the challan and DSC details first.');
      Object.assign(set, { 'backOffice.stage': 'submitted', 'backOffice.governmentReference': a.reference, 'backOffice.governmentAt': now });
      log = 'government_submitted';
      note = `Submission no. ${a.reference}`;
      break;
    case 'raise_query':
      from = ['submitted', 'follow_up'];
      set['backOffice.stage'] = 'query';
      push['backOffice.queries'] = { text: a.text, raisedAt: now };
      log = 'government_query';
      note = a.text;
      break;
    case 'resolve_query': {
      from = ['query'];
      const i = (b.queries || []).length - 1;
      if (i < 0) throw notFound('No open query.');
      Object.assign(set, { 'backOffice.stage': 'follow_up', [`backOffice.queries.${i}.reply`]: a.reply, [`backOffice.queries.${i}.resolvedAt`]: now });
      log = 'government_query_resolved';
      note = a.reply;
      break;
    }
    case 'follow_up':
      from = ['submitted', 'follow_up'];
      set['backOffice.stage'] = 'follow_up';
      set['backOffice.nextFollowUpAt'] = a.nextAt ?? null;
      push['backOffice.followUps'] = { note: a.note, at: now };
      break;
    case 'complete':
      from = ['submitted', 'follow_up'];
      if (!(await backOfficeDocsReady(enq._id))) throw new ApiError(409, 'documents_required', 'Upload both the government challan and the registered agreement first.');
      if (!enq.assignedAgentId) throw conflict('Assign an executive first; they deliver the documents.');
      set['backOffice.registeredAt'] = b.registeredAt || now;
      break;
  }
  if (!from.includes(stage)) throw conflict('This file has moved to another stage. Please refresh.');

  const updated = await Enquiry.findOneAndUpdate(
    { _id: enq._id, 'delivery.sentAt': null, 'backOffice.stage': stage === 'verify' ? { $in: ['verify', null] } : stage, ...extra },
    { $set: set, ...(Object.keys(push).length ? { $push: push } : {}) },
    { new: true },
  ).lean<EnquiryDoc>();
  if (!updated) throw conflict('This file was updated by someone else. Please refresh.');
  // Queries and challan numbers are office matters; the customer sees only the milestones.
  if (log) await logActivity({ enquiryId: enq._id, actorId: actor.id, actorRole: 'admin', action: log, note, internal: ['government_query', 'government_query_resolved', 'back_office_verified'].includes(log) });

  if (a.action === 'complete') {
    const ag = await Agreement.findOne({ enquiryId: enq._id }, { stage: 1 }).lean();
    if (ag && ag.stage !== 'registered') await recordStatutoryStep(id, actor, 'registered', a.registrationReference);
    const done = await deliveryAction(id, actor, 'send');
    await notify({
      event: 'registration_completed',
      enquiryId: enq._id,
      title: `Registered agreement ready · ${enq.enquiryId}`,
      body: 'Your agreement is registered. Download the registered copy and challan from your booking.',
      path: `/account/enquiries/${enq._id}`,
      recipients: [{ userId: enq.customerId, mobile: enq.customer.mobile, email: enq.customer.email, channels: ALL_EXTERNAL }],
    });
    return done;
  }
  return updated;
}
