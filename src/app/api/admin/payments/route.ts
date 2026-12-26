import { z } from 'zod';
import { route, ok, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { agentNames } from '@/lib/agents';
import { Enquiry } from '@/models/Enquiry';

export const dynamic = 'force-dynamic';

const Q = z.object({ status: z.enum(['paid', 'unpaid', 'waived']).optional(), page: z.coerce.number().int().min(1).max(10_000).default(1) });
const PAGE = 25;

export const GET = route(async (req) => {
  await requireAdmin(req, 'reports.view');
  const { status, page } = parseQuery(req, Q);
  const live = { status: { $ne: 'cancelled' } };
  const filter = status ? { ...live, 'payment.status': status } : live;
  const [rows, total, sums] = await Promise.all([
    Enquiry.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE).limit(PAGE).lean(),
    Enquiry.countDocuments(filter),
    Enquiry.aggregate<{ _id: string; n: number; amount: number }>([
      { $match: live },
      { $group: { _id: '$payment.status', n: { $sum: 1 }, amount: { $sum: { $cond: [{ $eq: ['$payment.status', 'paid'] }, { $ifNull: ['$payment.amount', 0] }, { $ifNull: ['$pricing.total', 0] }] } } } },
    ]),
  ]);
  const names = await agentNames(rows.map((r) => r.assignedAgentId));
  const of = (s: string) => sums.find((x) => x._id === s) || { n: 0, amount: 0 };
  return ok({
    totals: Object.fromEntries(['paid', 'unpaid', 'waived'].map((s) => [s, { count: of(s).n, amount: of(s).amount }])),
    items: rows.map((e) => ({
      id: String(e._id),
      enquiryId: e.enquiryId,
      customerName: e.customer.name,
      agentName: names.get(String(e.assignedAgentId)) || null,
      fee: e.pricing?.total || 0,
      status: e.payment?.status || 'unpaid',
      amount: e.payment?.amount ?? null,
      method: e.payment?.method || null,
      reference: e.payment?.reference || null,
      recordedAt: e.payment?.recordedAt || null,
      commission: e.commission?.amount ?? null,
    })),
    total,
    page,
    pageSize: PAGE,
  });
});
