import { z } from 'zod';
import { route, ok, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { hasPermission } from '@/lib/auth/permissions';
import { lazySweep } from '@/lib/assignment/engine';
import { listRow } from '@/lib/enquiry/views';
import { renewalCounts } from '@/lib/enquiry/renewals';
import { agentNames } from '@/lib/agents';
import { DAY_MS, istDay, istDayStart } from '@/lib/dates';
import { fromPoint } from '@/lib/geo';
import { Enquiry } from '@/models/Enquiry';
import { AgentProfile } from '@/models/AgentProfile';

export const dynamic = 'force-dynamic';

const Q = z.object({ days: z.enum(['7', '30', '90']).default('30') });
const OPEN = ['pending_assignment', 'offered', 'manual_queue'];
const ACTIVE = ['accepted', 'on_the_way', 'arrived', 'in_progress', 'signed'];
const PAID = { 'payment.status': 'paid' };
const dayKey = (field: string) => ({ $dateToString: { format: '%Y-%m-%d', date: field, timezone: 'Asia/Kolkata' } });
/** Percentage change, or null when there is no earlier figure to compare with. */
const change = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 100) : null);

export const GET = route(async (req) => {
  const actor = await requireAdmin(req, 'dashboard.view');
  const days = Number(parseQuery(req, Q).days);
  await lazySweep();
  const today = istDayStart();
  const since = new Date(today.getTime() - (days - 1) * DAY_MS);
  const before = new Date(since.getTime() - days * DAY_MS);
  const period = { $gte: since };
  const previous = { $gte: before, $lt: since };

  const statuses = (createdAt: object) => Enquiry.aggregate<{ _id: string; n: number }>([{ $match: { createdAt } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  const revenue = (recordedAt: object) => Enquiry.aggregate<{ total: number }>([{ $match: { ...PAID, 'payment.recordedAt': recordedAt } }, { $group: { _id: null, total: { $sum: { $ifNull: ['$payment.amount', 0] } } } }]);

  const [nowBy, prevBy, revNow, revPrev, byCreated, byCompleted, byPaid, money, ops, offers, recent, manualQueue, agents, working, renewals, awaiting] = await Promise.all([
    statuses(period),
    statuses(previous),
    revenue(period),
    revenue(previous),
    Enquiry.aggregate<{ _id: string; n: number }>([{ $match: { createdAt: period } }, { $group: { _id: dayKey('$createdAt'), n: { $sum: 1 } } }]),
    Enquiry.aggregate<{ _id: string; n: number }>([{ $match: { status: 'completed', 'timeline.completedAt': period } }, { $group: { _id: dayKey('$timeline.completedAt'), n: { $sum: 1 } } }]),
    Enquiry.aggregate<{ _id: string; n: number }>([{ $match: { ...PAID, 'payment.recordedAt': period } }, { $group: { _id: dayKey('$payment.recordedAt'), n: { $sum: { $ifNull: ['$payment.amount', 0] } } } }]),
    Enquiry.aggregate<{ pending: number; waived: number; commission: number }>([
      { $match: { createdAt: period, status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: null,
          pending: { $sum: { $cond: [{ $eq: ['$payment.status', 'unpaid'] }, { $ifNull: ['$pricing.total', 0] }, 0] } },
          waived: { $sum: { $cond: [{ $eq: ['$payment.status', 'waived'] }, { $ifNull: ['$pricing.total', 0] }, 0] } },
          commission: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, { $ifNull: ['$commission.amount', 0] }, 0] } },
        },
      },
    ]),
    Enquiry.aggregate<{ turnaroundMs: number | null; rating: number | null }>([
      { $match: { createdAt: period, status: 'completed' } },
      {
        $group: {
          _id: null,
          turnaroundMs: { $avg: { $subtract: ['$timeline.completedAt', '$createdAt'] } },
          rating: { $avg: { $cond: [{ $eq: ['$feedback.byRole', 'customer'] }, '$feedback.rating', null] } },
        },
      },
    ]),
    Enquiry.aggregate<{ _id: string; n: number }>([{ $match: { createdAt: period } }, { $unwind: '$assignment.offers' }, { $group: { _id: '$assignment.offers.response', n: { $sum: 1 } } }]),
    Enquiry.find({}).sort({ createdAt: -1 }).limit(6).lean(),
    Enquiry.countDocuments({ status: 'manual_queue' }),
    AgentProfile.find({ deletedAt: null, verificationStatus: 'approved' }, { availability: 1, baseLocation: 1 }).limit(500).lean(),
    Enquiry.find({ status: { $in: ['on_the_way', 'arrived', 'in_progress', 'agreement_prepared'] }, assignedAgentId: { $ne: null } }, { assignedAgentId: 1, status: 1, tracking: 1 }).lean(),
    renewalCounts(),
    Enquiry.countDocuments({ status: { $in: ['signed', 'completed'] }, 'delivery.sentAt': null }),
  ]);

  const tally = (rows: { _id: string; n: number }[], keys?: string[]) => rows.filter((r) => !keys || keys.includes(r._id)).reduce((s, r) => s + r.n, 0);
  const total = tally(nowBy);
  const completed = tally(nowBy, ['completed']);
  const cancelled = tally(nowBy, ['cancelled']);
  const collected = revNow[0]?.total || 0;
  const canLocate = hasPermission(actor.adminRole, 'agents.location');
  const names = await agentNames([...agents.map((a) => a._id), ...recent.map((r) => r.assignedAgentId)]);

  const executives = agents.map((a) => {
    const job = working.find((w) => String(w.assignedAgentId) === String(a._id));
    const state = job ? (job.status === 'on_the_way' ? 'in_transit' : 'on_job') : a.availability === 'offline' ? 'offline' : a.availability === 'busy' ? 'busy' : 'online';
    // Live position only with the agent's consent (tracking on); otherwise their registered base.
    const live = job?.tracking?.active ? fromPoint(job.tracking.location) : null;
    return { id: String(a._id), name: names.get(String(a._id)) || 'Agent', state, live: Boolean(live), location: canLocate ? live || fromPoint(a.baseLocation) : null };
  });

  const answered = tally(offers, ['accepted', 'rejected', 'expired']);
  const at = (rows: { _id: string; n: number }[], d: string) => rows.find((r) => r._id === d)?.n || 0;

  return ok({
    days,
    stats: {
      total,
      completed,
      inProgress: tally(nowBy, [...ACTIVE, 'agreement_prepared']),
      cancelled,
      revenue: collected,
      manualQueue,
      awaitingBackOffice: awaiting,
    },
    change: {
      total: change(total, tally(prevBy)),
      completed: change(completed, tally(prevBy, ['completed'])),
      cancelled: change(cancelled, tally(prevBy, ['cancelled'])),
      revenue: change(collected, revPrev[0]?.total || 0),
    },
    byStatus: { completed, active: tally(nowBy, ACTIVE), drafts: tally(nowBy, ['agreement_prepared']), open: tally(nowBy, OPEN), cancelled },
    trend: Array.from({ length: days }, (_, i) => {
      const date = istDay(new Date(since.getTime() + i * DAY_MS));
      return { date, bookings: at(byCreated, date), completed: at(byCompleted, date), revenue: at(byPaid, date) };
    }),
    recent: recent.map((r) => ({ ...listRow(r), agentName: names.get(String(r.assignedAgentId)) || null })),
    executives,
    payments: { collected, pending: money[0]?.pending || 0, waived: money[0]?.waived || 0, commission: money[0]?.commission || 0 },
    renewals,
    operations: {
      turnaroundHours: ops[0]?.turnaroundMs != null ? Math.round((ops[0].turnaroundMs / 3600_000) * 10) / 10 : null,
      acceptanceRate: answered ? Math.round((tally(offers, ['accepted']) / answered) * 100) : null,
      rating: ops[0]?.rating != null ? Math.round(ops[0].rating * 10) / 10 : null,
      completionRate: total ? Math.round((completed / total) * 100) : null,
    },
  });
});
