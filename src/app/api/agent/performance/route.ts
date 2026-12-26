import { Types } from 'mongoose';
import { route, ok } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { istDayStart, istMonthStart, istWeekStart } from '@/lib/dates';
import { Enquiry, type EnquiryDoc } from '@/models/Enquiry';

export const dynamic = 'force-dynamic';

type Row = Pick<EnquiryDoc, '_id' | 'enquiryId' | 'status' | 'commission' | 'feedback' | 'timeline' | 'assignedAt' | 'createdAt' | 'property' | 'customer'>;

// Earnings and quality figures for the signed-in agent.
export const GET = route(async (req) => {
  const actor = await requireUser(req, ['agent']);
  const agentId = new Types.ObjectId(actor.agentProfileId);
  const month = istMonthStart();
  const [jobs, offers] = await Promise.all([
    Enquiry.find({ assignedAgentId: agentId }, { enquiryId: 1, status: 1, commission: 1, feedback: 1, timeline: 1, assignedAt: 1, createdAt: 1, 'property.area': 1, 'property.city': 1, 'customer.name': 1 }).lean<Row[]>(),
    Enquiry.aggregate<{ _id: { response: string; month: boolean }; n: number }>([
      { $match: { 'assignment.offers.agentId': agentId } },
      { $unwind: '$assignment.offers' },
      { $match: { 'assignment.offers.agentId': agentId } },
      { $group: { _id: { response: '$assignment.offers.response', month: { $gte: ['$assignment.offers.notifiedAt', month] } }, n: { $sum: 1 } } },
    ]),
  ]);
  const completed = jobs.filter((j) => j.status === 'completed' && j.timeline?.completedAt).sort((a, b) => +b.timeline!.completedAt! - +a.timeline!.completedAt!);

  const earningsSince = (since: Date) => {
    const done = completed.filter((j) => j.timeline!.completedAt! >= since);
    const amount = done.reduce((s, j) => s + (j.commission?.amount || 0), 0);
    return { amount, completed: done.length, cancelled: jobs.filter((j) => j.status === 'cancelled' && j.timeline?.cancelledAt && j.timeline.cancelledAt >= since).length, average: done.length ? Math.round(amount / done.length) : 0 };
  };
  const quality = (since: Date | null) => {
    const mine = since ? jobs.filter((j) => (j.assignedAt || j.createdAt) >= since) : jobs;
    const count = (r: string) => offers.filter((o) => o._id.response === r && (!since || o._id.month)).reduce((s, o) => s + o.n, 0);
    const accepted = count('accepted');
    const answered = accepted + count('rejected') + count('expired');
    const cancelled = mine.filter((j) => j.status === 'cancelled').length;
    // Only customers' ratings count towards the agent's score.
    const ratings = mine.filter((j) => j.feedback?.rating && j.feedback.byRole === 'customer').map((j) => j.feedback!.rating!);
    return {
      total: mine.length,
      completed: mine.filter((j) => j.status === 'completed').length,
      cancelled,
      acceptanceRate: answered ? Math.round((accepted / answered) * 100) : null,
      cancellationRate: mine.length ? Math.round((cancelled / mine.length) * 100) : null,
      rating: ratings.length ? Math.round((ratings.reduce((s, r) => s + r, 0) / ratings.length) * 10) / 10 : null,
      ratingCount: ratings.length,
    };
  };
  return ok({
    earnings: { today: earningsSince(istDayStart()), week: earningsSince(istWeekStart()), month: earningsSince(month) },
    performance: { month: quality(month), all: quality(null) },
    since: { today: istDayStart(), week: istWeekStart(), month },
    jobs: completed.slice(0, 200).map((j) => ({ id: String(j._id), enquiryId: j.enquiryId, amount: j.commission?.amount || 0, completedAt: j.timeline!.completedAt, customerName: j.customer.name, locality: [j.property.area, j.property.city].filter(Boolean).join(', ') })),
  });
});
