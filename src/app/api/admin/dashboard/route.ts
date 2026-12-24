import { route, ok } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { lazySweep } from '@/lib/assignment/engine';
import { listRow } from '@/lib/enquiry/views';
import { Enquiry } from '@/models/Enquiry';
import { AgentProfile } from '@/models/AgentProfile';

export const dynamic = 'force-dynamic';

const istDayStart = (d = new Date()) => new Date(new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10) + 'T00:00:00+05:30');

export const GET = route(async (req) => {
  await requireAdmin(req, 'dashboard.view');
  await lazySweep();
  const today = istDayStart();
  const since = new Date(today.getTime() - 13 * 86400_000);

  const [byStatus, todayCount, money, agents, trend, recent, queue] = await Promise.all([
    Enquiry.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Enquiry.countDocuments({ createdAt: { $gte: today } }),
    Enquiry.aggregate<{ revenue: number; commission: number }>([
      {
        $group: {
          _id: null,
          revenue: { $sum: { $cond: [{ $eq: ['$payment.status', 'paid'] }, { $ifNull: ['$payment.amount', 0] }, 0] } },
          commission: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, { $ifNull: ['$commission.amount', 0] }, 0] } },
        },
      },
    ]),
    AgentProfile.aggregate<{ _id: null; total: number; active: number; pending: number }>([
      { $match: { deletedAt: null } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $and: [{ $eq: ['$verificationStatus', 'approved'] }, { $eq: ['$availability', 'available'] }] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $eq: ['$verificationStatus', 'pending'] }, 1, 0] } },
        },
      },
    ]),
    Enquiry.aggregate<{ _id: string; n: number; completed: number }>([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
          n: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Enquiry.find({}).sort({ createdAt: -1 }).limit(8).lean(),
    Enquiry.find({ status: 'manual_queue' }).sort({ createdAt: 1 }).limit(8).lean(),
  ]);
  const s = Object.fromEntries(byStatus.map((r) => [r._id, r.n])) as Record<string, number>;
  const sum = (...k: string[]) => k.reduce((t, x) => t + (s[x] || 0), 0);
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(since.getTime() + i * 86400_000 + 5.5 * 3600_000).toISOString().slice(0, 10);
    const r = trend.find((t) => t._id === d);
    return { date: d, enquiries: r?.n || 0, completed: r?.completed || 0 };
  });
  const a = agents[0] || { total: 0, active: 0, pending: 0 };
  return ok({
    stats: {
      total: sum(...Object.keys(s)),
      today: todayCount,
      pending: sum('pending_assignment', 'offered', 'manual_queue'),
      manualQueue: sum('manual_queue'),
      assigned: sum('accepted', 'on_the_way', 'arrived', 'in_progress', 'agreement_prepared', 'signed'),
      accepted: sum('accepted'),
      onTheWay: sum('on_the_way'),
      completed: sum('completed'),
      cancelled: sum('cancelled'),
      totalAgents: a.total,
      activeAgents: a.active,
      pendingAgents: a.pending,
      revenue: money[0]?.revenue || 0,
      commission: money[0]?.commission || 0,
    },
    byStatus: s,
    trend: days,
    recent: recent.map(listRow),
    manualQueue: queue.map(listRow),
  });
});
