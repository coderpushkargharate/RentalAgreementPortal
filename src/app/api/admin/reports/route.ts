import { csvCell } from '@/lib/csv';
import { z } from 'zod';
import { NextResponse } from 'next/server';
import { route, ok, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { STATUS_LABELS, type EnquiryStatus } from '@/lib/constants';
import { Enquiry } from '@/models/Enquiry';
import { AgentProfile } from '@/models/AgentProfile';
import { User } from '@/models/User';

export const dynamic = 'force-dynamic';

const Q = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  format: z.enum(['json', 'csv']).default('json'),
});


export const GET = route(async (req) => {
  await requireAdmin(req, 'reports.view');
  const q = parseQuery(req, Q);
  const to = q.to ? new Date(new Date(`${q.to}T00:00:00+05:30`).getTime() + 86400_000) : new Date();
  const from = q.from ? new Date(`${q.from}T00:00:00+05:30`) : new Date(to.getTime() - 30 * 86400_000);
  const match = { createdAt: { $gte: from, $lt: to } };

  if (q.format === 'csv') {
    const rows = await Enquiry.find(match).sort({ createdAt: 1 }).limit(50_000).lean();
    const agentIds = [...new Set(rows.map((r) => r.assignedAgentId && String(r.assignedAgentId)).filter(Boolean))];
    const profiles = await AgentProfile.find({ _id: { $in: agentIds } }, { userId: 1 }).lean();
    const users = await User.find({ _id: { $in: profiles.map((p) => p.userId) } }, { name: 1 }).lean();
    const agentName = (id: unknown) => {
      const p = profiles.find((x) => String(x._id) === String(id));
      return users.find((u) => p && String(u._id) === String(p.userId))?.name || '';
    };
    const header = ['Enquiry ID', 'Created', 'Status', 'Customer', 'Mobile', 'City', 'Area', 'PIN', 'Property', 'Rent', 'Deposit', 'Months', 'Agent', 'Service total', 'Payment', 'Paid amount', 'Commission'];
    const lines = rows.map((r) =>
      [
        r.enquiryId,
        r.createdAt,
        STATUS_LABELS[r.status as EnquiryStatus],
        r.customer.name,
        r.customer.mobile,
        r.property.city,
        r.property.area,
        r.property.pinCode,
        r.property.type,
        r.terms.monthlyRent,
        r.terms.securityDeposit,
        r.terms.durationMonths,
        agentName(r.assignedAgentId),
        r.pricing?.total,
        r.payment?.status,
        r.payment?.amount,
        r.commission?.amount,
      ]
        .map(csvCell)
        .join(','),
    );
    return new NextResponse([header.map(csvCell).join(','), ...lines].join('\r\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="enquiries-${from.toISOString().slice(0, 10)}-to-${to.toISOString().slice(0, 10)}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    });
  }

  const [byStatus, byCity, byDay, byAgent, timing, revenue] = await Promise.all([
    Enquiry.aggregate([{ $match: match }, { $group: { _id: '$status', n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
    Enquiry.aggregate([
      { $match: match },
      { $group: { _id: { $toLower: '$property.city' }, n: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } },
      { $sort: { n: -1 } },
      { $limit: 20 },
    ]),
    Enquiry.aggregate([
      { $match: match },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } }, n: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Enquiry.aggregate([
      { $match: { ...match, assignedAgentId: { $ne: null } } },
      {
        $group: {
          _id: '$assignedAgentId',
          assigned: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
          rating: { $avg: '$feedback.rating' },
          commission: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, { $ifNull: ['$commission.amount', 0] }, 0] } },
          revenue: { $sum: { $cond: [{ $eq: ['$payment.status', 'paid'] }, { $ifNull: ['$payment.amount', 0] }, 0] } },
        },
      },
      { $sort: { completed: -1 } },
      { $limit: 50 },
    ]),
    Enquiry.aggregate([
      { $match: { ...match, 'timeline.acceptedAt': { $ne: null } } },
      {
        $group: {
          _id: null,
          acceptMin: { $avg: { $divide: [{ $subtract: ['$timeline.acceptedAt', '$createdAt'] }, 60000] } },
          completeHours: {
            $avg: { $cond: [{ $ifNull: ['$timeline.completedAt', false] }, { $divide: [{ $subtract: ['$timeline.completedAt', '$createdAt'] }, 3600000] }, null] },
          },
        },
      },
    ]),
    Enquiry.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          revenue: { $sum: { $cond: [{ $eq: ['$payment.status', 'paid'] }, { $ifNull: ['$payment.amount', 0] }, 0] } },
          commission: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, { $ifNull: ['$commission.amount', 0] }, 0] } },
          quoted: { $sum: { $ifNull: ['$pricing.total', 0] } },
        },
      },
    ]),
  ]);
  const profiles = await AgentProfile.find({ _id: { $in: byAgent.map((a) => a._id) } }, { userId: 1, city: 1 }).lean();
  const users = await User.find({ _id: { $in: profiles.map((p) => p.userId) } }, { name: 1 }).lean();
  return ok({
    range: { from, to },
    byStatus: byStatus.map((s) => ({ status: s._id, label: STATUS_LABELS[s._id as EnquiryStatus] || s._id, count: s.n })),
    byCity: byCity.map((c) => ({ city: c._id || 'unknown', count: c.n, completed: c.completed })),
    byDay: byDay.map((d) => ({ date: d._id, count: d.n })),
    agents: byAgent.map((a) => {
      const p = profiles.find((x) => String(x._id) === String(a._id));
      return {
        agentId: String(a._id),
        name: users.find((u) => p && String(u._id) === String(p.userId))?.name || 'Agent',
        city: p?.city,
        assigned: a.assigned,
        completed: a.completed,
        cancelled: a.cancelled,
        completionRate: a.assigned ? Math.round((a.completed / a.assigned) * 100) : 0,
        rating: a.rating ? Math.round(a.rating * 10) / 10 : null,
        commission: a.commission,
        revenue: a.revenue,
      };
    }),
    timing: { avgMinutesToAccept: timing[0]?.acceptMin ? Math.round(timing[0].acceptMin) : null, avgHoursToComplete: timing[0]?.completeHours ? Math.round(timing[0].completeHours * 10) / 10 : null },
    money: revenue[0] || { revenue: 0, commission: 0, quoted: 0 },
  });
});
