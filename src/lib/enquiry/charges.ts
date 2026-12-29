import { z } from 'zod';
import { Enquiry, type EnquiryDoc } from '@/models/Enquiry';
import { DocumentFile } from '@/models/misc';
import type { Actor } from '../auth/guard';
import { ApiError, badRequest, conflict, forbidden } from '../http';
import { inr } from '../format';
import { adminRecipients, notify, ALL_EXTERNAL } from '../notifications/service';
import { FIELD_ACTIONS, type EnquiryStatus } from '../constants';
import { logActivity } from './activity';
import { commissionFor, loadForActor, transition } from './service';

// The end of an executive's visit: record the portal / biometric steps, set the
// final amount, share it with the customer, and hand the file to the back office.

const VISIT_STATUSES: EnquiryStatus[] = ['in_progress', 'agreement_prepared', 'signed'];

export const ChargesSchema = z.object({
  items: z
    .array(z.object({ name: z.string().trim().min(2, 'Name every charge').max(120), price: z.coerce.number().min(0).max(1_000_000) }))
    .min(1, 'Add at least one charge')
    .max(15),
  gstPercent: z.coerce.number().min(0).max(28),
});

const slug = (s: string, i: number) => `${s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'charge'}_${i + 1}`;

/** Totals are always computed here, never taken from the browser. */
export function computeCharges(input: z.infer<typeof ChargesSchema>) {
  const items = input.items.map((x, i) => ({ code: slug(x.name, i), name: x.name, price: Math.round(x.price) }));
  const net = items.reduce((s, x) => s + x.price, 0);
  const gst = Math.round((net * input.gstPercent) / 100);
  if (gst > 0) items.push({ code: 'gst', name: `GST (${input.gstPercent}%)`, price: gst });
  return { items, gst, gstPercent: input.gstPercent, total: net + gst };
}

async function assigned(id: string, actor: Actor): Promise<EnquiryDoc> {
  const { enq, relation } = await loadForActor(id, actor);
  if (relation !== 'assigned_agent') throw forbidden('Only the assigned executive can do this.');
  return enq;
}

/** Save the final bill and show it to the customer as the amount to pay. */
export async function shareCharges(id: string, actor: Actor, input: z.infer<typeof ChargesSchema>): Promise<EnquiryDoc> {
  const enq = await assigned(id, actor);
  if (!VISIT_STATUSES.includes(enq.status as EnquiryStatus)) throw conflict('The amount can be shared once the visit has started and before the job is closed.');
  if (enq.payment?.status === 'paid') throw conflict('The customer has already paid. Ask an admin to correct the amount.');
  const c = computeCharges(input);
  if (c.total <= 0) throw badRequest('The total must be more than zero.');
  // Unpaid is part of the filter: a payment that lands first is never overwritten by a new bill.
  const updated = await Enquiry.findOneAndUpdate(
    { _id: enq._id, status: { $in: VISIT_STATUSES }, 'payment.status': { $ne: 'paid' } },
    {
      $set: { 'pricing.items': c.items, 'pricing.total': c.total, 'pricing.gst': c.gst, 'pricing.gstPercent': c.gstPercent, 'pricing.sharedAt': new Date() },
      // An order for the old amount must not be payable any more.
      $unset: { gateway: 1 },
    },
    { new: true },
  ).lean<EnquiryDoc>();
  if (!updated) throw conflict('This job has just changed. Please refresh.');
  await logActivity({ enquiryId: enq._id, actorId: actor.id, actorRole: 'agent', action: 'amount_shared', note: `Total ${inr(c.total)}` });
  await notify({
    event: 'amount_shared',
    enquiryId: enq._id,
    title: `Amount to pay: ${inr(c.total)} · ${enq.enquiryId}`,
    body: `${actor.name} has shared the final amount for your rent agreement. Open your booking to see the breakup and pay.`,
    path: `/account/enquiries/${enq._id}`,
    recipients: [{ userId: enq.customerId, mobile: enq.customer.mobile, email: enq.customer.email, channels: ALL_EXTERNAL }],
  });
  return updated;
}

export const FieldActionSchema = z.object({ action: z.enum(FIELD_ACTIONS), reference: z.string().trim().max(80).optional() });

const FIELD_RULES = {
  client_called: { field: 'clientCalledAt', from: ['accepted', 'on_the_way', 'arrived'], log: 'client_called' },
  portal_done: { field: 'portalAt', from: ['agreement_prepared', 'signed'], log: 'portal_done' },
  biometric_done: { field: 'biometricAt', from: ['agreement_prepared', 'signed'], log: 'biometric_done' },
} as const;

/** Steps that do not change the status: client called, portal entry done, biometric done. */
export async function recordFieldStep(id: string, actor: Actor, body: z.infer<typeof FieldActionSchema>): Promise<EnquiryDoc> {
  const enq = await assigned(id, actor);
  const rule = FIELD_RULES[body.action];
  if (!(rule.from as readonly string[]).includes(enq.status)) throw conflict('This step is not available at this stage of the visit.');
  if (body.action === 'biometric_done' && !enq.field?.portalAt) throw conflict('Complete the government portal entry first.');
  const set: Record<string, unknown> = { [`field.${rule.field}`]: new Date() };
  if (body.action === 'portal_done') {
    if (!body.reference || body.reference.length < 3) throw badRequest('Enter the application / token number from the government portal.', { reference: 'Enter the application / token number' });
    set['field.portalReference'] = body.reference;
  }
  const updated = await Enquiry.findOneAndUpdate({ _id: enq._id, [`field.${rule.field}`]: null }, { $set: set }, { new: true }).lean<EnquiryDoc>();
  if (!updated) return enq; // already recorded: a double tap changes nothing
  await logActivity({ enquiryId: enq._id, actorId: actor.id, actorRole: 'agent', action: rule.log, note: body.reference });
  return updated;
}

/** "Send to Back Office": closes the visit and puts the file in the registration queue. */
export async function submitToBackOffice(id: string, actor: Actor): Promise<EnquiryDoc> {
  const enq = await assigned(id, actor);
  if (enq.status !== 'signed') throw conflict('Upload the signed agreement before sending the file to the back office.');
  if (!enq.pricing?.sharedAt && enq.payment?.status === 'unpaid') throw new ApiError(409, 'amount_required', 'Share the final amount with the customer first.');
  if (!(await DocumentFile.exists({ enquiryId: enq._id, kind: 'signed_agreement', deletedAt: null }))) throw new ApiError(409, 'signed_required', 'Upload the signed agreement first.');
  const updated = await transition(enq, 'completed', { id: actor.id, role: 'agent', name: actor.name }, { note: 'Sent to back office', set: await commissionFor(enq) });
  await notify({
    event: 'back_office_submitted',
    enquiryId: enq._id,
    title: `New file for registration · ${enq.enquiryId}`,
    body: `${actor.name} completed the visit in ${enq.property.area || enq.property.city}.`,
    path: `/admin/back-office?id=${enq._id}`,
    recipients: (await adminRecipients()).map((r) => ({ ...r, channels: [] })),
  });
  return updated;
}
