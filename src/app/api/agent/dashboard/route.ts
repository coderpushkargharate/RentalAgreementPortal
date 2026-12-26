import { Types } from 'mongoose';
import { route, ok } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { lazySweep } from '@/lib/assignment/engine';
import { Enquiry } from '@/models/Enquiry';
import { AgentProfile } from '@/models/AgentProfile';
import { fromPoint, haversineKm, round1 } from '@/lib/geo';
import { ACTIVE_FIELD_STATUSES } from '@/lib/constants';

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

  const [offers, mine, stats] = await Promise.all([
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
        },
      },
    ]),
  ]);
  const base = fromPoint(profile.baseLocation)!;
  const s = stats[0] || { total: 0, accepted: 0, completed: 0, cancelled: 0, todayVisits: 0, earnings: 0 };
  return ok({
    name: actor.name,
    photoUrl: profile.photoDocId ? `/api/documents/${profile.photoDocId}` : null,
    verificationStatus: profile.verificationStatus,
    availability: profile.availability,
    stats: { totalAssigned: s.total, newOffers: offers.length, accepted: s.accepted, todayVisits: s.todayVisits, completed: s.completed, cancelled: s.cancelled, earnings: s.earnings },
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
      address: e.property.address,
      location: fromPoint(e.property.location),
      documentsReady: Boolean(e.delivery?.sentAt && !e.delivery.deliveredAt),
    })),
  });
});
