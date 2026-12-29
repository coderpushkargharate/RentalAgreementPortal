import { Types } from 'mongoose';
import { route, ok } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { lazySweep } from '@/lib/assignment/engine';
import { Enquiry } from '@/models/Enquiry';
import { AgentProfile } from '@/models/AgentProfile';
import { fromPoint, haversineKm, round1 } from '@/lib/geo';
import { ACTIVE_FIELD_STATUSES } from '@/lib/constants';
import { attendanceMonth } from '@/lib/attendance';
import { istDay, istMonthStart } from '@/lib/dates';
import { expectedCommission } from '@/lib/enquiry/views';
import { payoutBalance } from '@/lib/payouts';
import { getSettings } from '@/lib/settings';
import { Draft } from '@/models/misc';

export const dynamic = 'force-dynamic';

// Agent home: stats, open offers (limited info) and assigned work.
export const GET = route(async (req) => {
  const actor = await requireUser(req, ['agent']);
  const profile = await AgentProfile.findById(actor.agentProfileId).lean();
  if (!profile) return ok(null);
  if (profile.verificationStatus !== 'approved') {
    return ok({ verificationStatus: profile.verificationStatus, verificationNote: profile.verificationNote, availability: profile.availability });
  }
  await lazySweep();
  const agentId = new Types.ObjectId(actor.agentProfileId);
  const now = new Date();
  const istStart = new Date(new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10) + 'T00:00:00+05:30');
  const istEnd = new Date(istStart.getTime() + 86400_000);
  const mineCond = { $eq: ['$assignedAgentId', agentId] };

  const month = istMonthStart(now);
  const [offers, mine, stats, attendance, balance, savedDrafts, settings] = await Promise.all([
    Enquiry.find({ status: 'offered', 'assignment.offers': { $elemMatch: { agentId, response: 'pending', expiresAt: { $gt: now } } } })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
    // Open jobs, plus completed ones whose registered documents are still to be delivered.
    Enquiry.find({ assignedAgentId: agentId, $or: [{ status: { $in: ACTIVE_FIELD_STATUSES } }, { status: 'completed', 'delivery.sentAt': { $ne: null }, 'delivery.deliveredAt': null }] })
      .sort({ updatedAt: -1 })
      .limit(200)
      .lean(),
    Enquiry.aggregate([
      { $match: { assignedAgentId: agentId } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          accepted: { $sum: { $cond: [{ $in: ['$status', ACTIVE_FIELD_STATUSES] }, 1, 0] } },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
          todayVisits: {
            $sum: { $cond: [{ $and: [mineCond, { $gte: ['$preferredVisit.date', istStart] }, { $lt: ['$preferredVisit.date', istEnd] }, { $ne: ['$status', 'cancelled'] }] }, 1, 0] },
          },
          earnings: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, { $ifNull: ['$commission.amount', 0] }, 0] } },
          todayEarnings: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'completed'] }, { $gte: ['$timeline.completedAt', istStart] }] }, { $ifNull: ['$commission.amount', 0] }, 0] } },
          monthEarnings: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'completed'] }, { $gte: ['$timeline.completedAt', month] }] }, { $ifNull: ['$commission.amount', 0] }, 0] } },
          monthVisits: { $sum: { $cond: [{ $gte: ['$timeline.arrivedAt', month] }, 1, 0] } },
          monthCompleted: { $sum: { $cond: [{ $gte: ['$timeline.completedAt', month] }, 1, 0] } },
          drafts: { $sum: { $cond: [{ $eq: ['$status', 'agreement_prepared'] }, 1, 0] } },
        },
      },
    ]),
    attendanceMonth(actor.agentProfileId!, istDay(now).slice(0, 7), now),
    payoutBalance(actor.agentProfileId!),
    Draft.countDocuments({ userId: actor.id, enquiryId: null, deletedAt: null }),
    getSettings(),
  ]);
  const rate = profile.commissionRatePercent ?? settings.commission.defaultRatePercent;
  const base = fromPoint(profile.baseLocation)!;
  const s = stats[0] || { total: 0, accepted: 0, completed: 0, cancelled: 0, todayVisits: 0, earnings: 0, todayEarnings: 0, monthEarnings: 0, monthVisits: 0, monthCompleted: 0, drafts: 0 };
  return ok({
    name: actor.name,
    photoUrl: profile.photoDocId ? `/api/documents/${profile.photoDocId}` : null,
    verificationStatus: profile.verificationStatus,
    availability: profile.availability,
    stats: { totalAssigned: s.total, newOffers: offers.length, accepted: s.accepted, todayVisits: s.todayVisits, completed: s.completed, cancelled: s.cancelled, earnings: s.earnings },
    city: [profile.serviceAreas?.[0], profile.city].filter(Boolean).join(', '),
    today: { earnings: s.todayEarnings },
    month: { earnings: s.monthEarnings, visits: s.monthVisits, completed: s.monthCompleted, workingDays: attendance.workingDays, minutes: attendance.minutes },
    draftCount: s.drafts + savedDrafts,
    balance,
    offers: offers.map((e) => {
      const o = e.assignment.offers.find((x) => String(x.agentId) === actor.agentProfileId && x.response === 'pending');
      const chosen = String(e.assignment.requestedAgentId) === actor.agentProfileId;
      return {
        id: String(e._id),
        enquiryId: e.enquiryId,
        chosen,
        address: chosen ? e.property.address : undefined,
        customerMobile: chosen ? e.customer.mobile : undefined,
        customerFirstName: chosen ? e.customer.name : e.customer.name.split(' ')[0],
        area: e.property.area,
        city: e.property.city,
        pinCode: e.property.pinCode,
        propertyType: e.property.type,
        visitDate: e.preferredVisit.date,
        visitSlot: e.preferredVisit.slot,
        monthlyRent: e.terms.monthlyRent,
        durationMonths: e.terms.durationMonths,
        requiredServices: e.requiredServices,
        total: e.pricing?.total || 0,
        distanceKm: o?.distanceKm ?? round1(haversineKm(base, fromPoint(e.property.location)!)),
        etaMinutes: o?.etaMinutes,
        earning: expectedCommission(e, rate),
        draftReady: Boolean(e.draftId),
        expiresAt: o?.expiresAt,
      };
    }),
    assigned: mine.map((e) => ({
      id: String(e._id),
      enquiryId: e.enquiryId,
      status: e.status,
      customerName: e.customer.name,
      area: e.property.area,
      city: e.property.city,
      pinCode: e.property.pinCode,
      propertyType: e.property.type,
      visitDate: e.preferredVisit.date,
      visitSlot: e.preferredVisit.slot,
      trackingActive: Boolean(e.tracking?.active),
      earning: e.commission?.amount ?? expectedCommission(e, rate),
      address: e.property.address,
      location: fromPoint(e.property.location),
      documentsReady: Boolean(e.delivery?.sentAt && !e.delivery.deliveredAt),
    })),
  });
});
