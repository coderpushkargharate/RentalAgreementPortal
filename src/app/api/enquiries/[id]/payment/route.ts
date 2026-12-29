import { z } from 'zod';
import { route, ok, parseJson, forbidden, conflict } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { hasPermission } from '@/lib/auth/permissions';
import { loadForActor } from '@/lib/enquiry/service';
import { logActivity } from '@/lib/enquiry/activity';
import { audit } from '@/lib/audit';
import { Enquiry } from '@/models/Enquiry';

const Body = z.object({
  status: z.enum(['paid', 'unpaid', 'waived']),
  amount: z.coerce.number().min(0).max(10_000_000).optional(),
  method: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'other']).optional(),
  reference: z.string().trim().max(120).optional(),
});

// Record the service fee collected in person (online payments: ../pay).
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req, ['agent', 'admin']);
  const body = await parseJson(req, Body);
  const { enq, relation } = await loadForActor(id, actor);
  if (relation === 'admin' ? !hasPermission(actor.adminRole, 'enquiries.manage') : relation !== 'assigned_agent') throw forbidden();
  if (enq.status === 'cancelled') throw conflict('This enquiry is cancelled.');
  if (relation === 'assigned_agent' && body.status === 'waived') throw forbidden('Only admins can waive the fee.');
  // Money received through the payment gateway is not the executive's to change.
  if (relation === 'assigned_agent' && enq.gateway?.paymentId) throw conflict('The customer paid online. Contact the office to correct this.');
  const amount = body.status === 'paid' ? (body.amount ?? enq.pricing?.total ?? 0) : undefined;
  // Completed jobs already have a commission: keep its rate and apply it to the recorded fee.
  const rate = enq.status === 'completed' ? enq.commission?.ratePercent : undefined;
  const commission = rate != null ? { 'commission.amount': Math.round((Math.max(0, (amount ?? enq.pricing?.total ?? 0) - (enq.pricing?.gst || 0)) * rate) / 100) } : {};
  await Enquiry.updateOne(
    { _id: enq._id },
    { $set: { ...commission, payment: { status: body.status, amount, method: body.method, reference: body.reference, recordedAt: new Date(), recordedBy: actor.id } } },
  );
  await logActivity({
    enquiryId: enq._id,
    actorId: actor.id,
    actorRole: actor.role,
    action: 'payment',
    note: `${body.status}${amount != null ? ` Rs.${amount}` : ''}${body.method ? ` via ${body.method}` : ''}`,
    internal: true,
  });
  if (actor.role === 'admin') await audit(actor, 'payment_recorded', 'enquiry', id, body, req);
  return ok({ saved: true });
});
