import { Types } from 'mongoose';
import { route, ok, conflict, notFound } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { DAY_MS, termEnd } from '@/lib/dates';
import { date } from '@/lib/format';
import { ALL_EXTERNAL, notify } from '@/lib/notifications/service';
import { Enquiry, type EnquiryDoc } from '@/models/Enquiry';

// Remind the customer that their agreement is ending (at most once a day).
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'enquiries.manage');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  const now = new Date();
  const e = await Enquiry.findOneAndUpdate(
    { _id: id, status: { $in: ['signed', 'completed'] }, $or: [{ renewalReminderAt: null }, { renewalReminderAt: { $lt: new Date(now.getTime() - DAY_MS) } }] },
    { $set: { renewalReminderAt: now } },
    { new: true },
  ).lean<EnquiryDoc>();
  if (!e) throw conflict('A reminder was already sent in the last 24 hours, or this agreement cannot be renewed.');
  const end = termEnd(e.terms.startDate, e.terms.durationMonths);
  await notify({
    event: 'renewal_reminder',
    enquiryId: e._id,
    title: `Agreement renewal · ${e.enquiryId}`,
    body: `Your rent agreement term ends on ${date(end)}. Book a visit to renew it.`,
    path: '/enquiry/new',
    recipients: [{ userId: e.customerId, mobile: e.customer.mobile, email: e.customer.email, channels: ALL_EXTERNAL }],
  });
  await audit(actor, 'renewal_reminder', 'enquiry', id, undefined, req);
  return ok({ remindedAt: now });
});
