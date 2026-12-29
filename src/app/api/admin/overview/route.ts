import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { agentNames } from '@/lib/agents';
import { VISIT_TYPES } from '@/lib/constants';
import { DAY_MS, istDayStart, istMonthStart, istWeekStart } from '@/lib/dates';
import { QUEUE_FILTER, stageOf } from '@/lib/enquiry/back-office';
import { escapeRegex } from '@/lib/validation';
import { AgentProfile } from '@/models/AgentProfile';
import { Enquiry } from '@/models/Enquiry';
import { Draft } from '@/models/misc';

export const dynamic = 'force-dynamic';

const Q = z.object({
  period: z.enum(['today', 'week', 'month', 'last_month']).default('month'),
  city: z.string().trim().max(100).optional(),
  agentId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

function range(period: z.infer<typeof Q>['period']) {
  const now = new Date();
  const month = istMonthStart();
  const lastMonth = istMonthStart(new Date(month.getTime() - DAY_MS));
  if (period === 'last_month') return { from: lastMonth, to: month, prevFrom: istMonthStart(new Date(lastMonth.getTime() - DAY_MS)), prevTo: lastMonth };
  const from = period === 'today' ? istDayStart() : period === 'week' ? istWeekStart() : month;
  const prevFrom = period === 'today' ? new Date(from.getTime() - DAY_MS) : period === 'week' ? new Date(from.getTime() - 7 * DAY_MS) : lastMonth;
  // Compare with the same stretch of the earlier period, not with all of it.
  return { from, to: now, prevFrom, prevTo: new Date(Math.min(prevFrom.getTime() + (now.getTime() - from.getTime()), from.getTime())) };
}
const change = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 100) : null);

// Operations view for the admin dashboard. Every figure is counted from the date
// the thing itself happened in the chosen period.
export const GET = route(async (req) => {
  await requireAdmin(req, 'dashboard.view');
  const q = parseQuery(req, Q);
  const r = range(q.period);
  const scope: Record<string, unknown> = {};
  if (q.city) scope['property.city'] = new RegExp(`^${escapeRegex(q.city)}$`, 'i');
  if (q.agentId) scope.assignedAgentId = new Types.ObjectId(q.agentId);
  const cur = { $gte: r.from, $lt: r.to };
  const prev = { $gte: r.prevFrom, $lt: r.prevTo };
  const count = (f: Record<string, unknown>) => Enquiry.countDocuments({ ...scope, ...f });
  const both = async (field: string, more: Record<string, unknown> = {}) => {
    const [a, b] = await Promise.all([count({ [field]: cur, ...more }), count({ [field]: prev, ...more })]);
    return { value: a, change: change(a, b) };
  };
  const hasScope = Boolean(q.city || q.agentId);
  const live = { status: { $ne: 'cancelled' } };

  const [drafts, savedDrafts, bookings, visits, received, byType, total, accepted, visited, ready, sentIn, delivered, team, recent, cities, agents] = await Promise.all([
    both('timeline.preparedAt'),
    // Drafts saved before booking belong to a person, not to a city or executive.
    hasScope ? Promise.resolve(null) : Draft.countDocuments({ createdAt: cur, deletedAt: null }),
    both('createdAt', live),
    both('timeline.arrivedAt'),
    both('backOffice.submittedAt'),
    Enquiry.aggregate<{ _id: string | null; bookings: number; visits: number }>([
      { $match: { ...scope, ...live, createdAt: cur } },
      { $group: { _id: { $ifNull: ['$visitType', 'my_agreement'] }, bookings: { $sum: 1 }, visits: { $sum: { $cond: [{ $gt: ['$timeline.arrivedAt', null] }, 1, 0] } } } },
    ]),
    count({ createdAt: cur, ...live }),
    count({ createdAt: cur, ...live, 'timeline.acceptedAt': { $ne: null } }),
    count({ createdAt: cur, ...live, 'timeline.arrivedAt': { $ne: null } }),
    count({ createdAt: cur, ...live, 'timeline.preparedAt': { $ne: null } }),
    count({ createdAt: cur, ...live, 'backOffice.submittedAt': { $ne: null } }),
    count({ createdAt: cur, ...live, 'delivery.deliveredAt': { $ne: null } }),
    Enquiry.aggregate<{ _id: Types.ObjectId; completed: number; visits: number; earnings: number }>([
      { $match: { ...scope, assignedAgentId: scope.assignedAgentId || { $ne: null }, $or: [{ 'timeline.arrivedAt': cur }, { 'timeline.completedAt': cur }] } },
      {
        $group: {
          _id: '$assignedAgentId',
          completed: { $sum: { $cond: [{ $and: [{ $gte: ['$timeline.completedAt', r.from] }, { $lt: ['$timeline.completedAt', r.to] }] }, 1, 0] } },
          visits: { $sum: { $cond: [{ $and: [{ $gte: ['$timeline.arrivedAt', r.from] }, { $lt: ['$timeline.arrivedAt', r.to] }] }, 1, 0] } },
          earnings: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'completed'] }, { $gte: ['$timeline.completedAt', r.from] }, { $lt: ['$timeline.completedAt', r.to] }] }, { $ifNull: ['$commission.amount', 0] }, 0] } },
        },
      },
      { $sort: { completed: -1, visits: -1 } },
      { $limit: 8 },
    ]),
    Enquiry.find({ $and: [QUEUE_FILTER, scope] }).sort({ 'backOffice.submittedAt': -1 }).limit(6).lean(),
    Enquiry.distinct('property.city'),
    AgentProfile.find({ deletedAt: null, verificationStatus: 'approved' }, { _id: 1 }).limit(300).lean(),
  ]);
  const names = await agentNames([...agents.map((a) => a._id), ...team.map((t) => t._id), ...recent.map((e) => e.assignedAgentId)]);
  const type = (k: string) => byType.find((b) => b._id === k);
  return ok({
    period: q.period,
    cards: { drafts, savedDrafts, bookings, visits, received },
    visitTypes: VISIT_TYPES.map((k) => ({ type: k, bookings: type(k)?.bookings || 0, visits: type(k)?.visits || 0 })),
    pipeline: { total, accepted, visited, ready, received: sentIn, delivered },
    team: team.map((t) => ({ id: String(t._id), name: names.get(String(t._id)) || 'Agent', completed: t.completed, visits: t.visits, earnings: t.earnings })),
    recent: recent.map((e) => ({ id: String(e._id), enquiryId: e.enquiryId, client: e.customer.name, property: [e.property.area, e.property.city].filter(Boolean).join(', '), executive: names.get(String(e.assignedAgentId)) || null, visitType: e.visitType || 'my_agreement', stage: stageOf(e), receivedAt: e.backOffice?.submittedAt || e.timeline?.completedAt })),
    filters: { cities: (cities as string[]).filter(Boolean).sort(), agents: agents.map((a) => ({ id: String(a._id), name: names.get(String(a._id)) || 'Agent' })).sort((a, b) => a.name.localeCompare(b.name)) },
  });
});
