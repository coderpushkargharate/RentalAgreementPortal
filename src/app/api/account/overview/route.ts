import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, parseQuery } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { istMonthStart } from '@/lib/dates';
import { Enquiry } from '@/models/Enquiry';

export const dynamic = 'force-dynamic';

const Q = z.object({ period: z.enum(['month', 'year', 'all']).default('all') });
const sumIf = (cond: unknown, value: unknown) => ({ $sum: { $cond: [cond, value, 0] } });

// Figures on the customer's dashboard. An amount counts as pending only once the
// executive has shared the final bill.
export const GET = route(async (req) => {
  const actor = await requireUser(req, ['customer']);
  const { period } = parseQuery(req, Q);
  const month = istMonthStart();
  const since = period === 'month' ? month : period === 'year' ? new Date(`${new Date(month.getTime() + 5.5 * 3600_000).getUTCFullYear()}-01-01T00:00:00+05:30`) : null;
  const paid = { $eq: ['$payment.status', 'paid'] };
  const due = { $and: [{ $eq: ['$payment.status', 'unpaid'] }, { $ne: [{ $ifNull: ['$pricing.sharedAt', null] }, null] }] };
  const bill = { $ifNull: ['$pricing.total', 0] };
  const got = { $ifNull: ['$payment.amount', 0] };
  const [r] = await Enquiry.aggregate<Record<string, number>>([
    { $match: { customerId: new Types.ObjectId(actor.id), status: { $ne: 'cancelled' }, ...(since ? { createdAt: { $gte: since } } : {}) } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        completed: sumIf({ $ne: [{ $ifNull: ['$delivery.deliveredAt', null] }, null] }, 1),
        pendingCount: sumIf(due, 1),
        received: sumIf(paid, got),
        pendingAmount: sumIf(due, bill),
      },
    },
  ]);
  const s = r || { total: 0, completed: 0, pendingCount: 0, received: 0, pendingAmount: 0 };
  return ok({ total: s.total, completed: s.completed, inProcess: s.total - s.completed, paymentPending: s.pendingCount, received: s.received, pendingAmount: s.pendingAmount, amount: s.received + s.pendingAmount });
});
