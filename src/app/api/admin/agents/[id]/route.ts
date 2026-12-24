import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, notFound, conflict } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { hasPermission } from '@/lib/auth/permissions';
import { AgentProfileInput, splitList, optionalEmail, name } from '@/lib/validation';
import { AGENT_AVAILABILITY, ACTIVE_FIELD_STATUSES } from '@/lib/constants';
import { audit } from '@/lib/audit';
import { fromPoint, toPoint } from '@/lib/geo';
import { listRow } from '@/lib/enquiry/views';
import { User } from '@/models/User';
import { AgentProfile } from '@/models/AgentProfile';
import { Enquiry } from '@/models/Enquiry';

export const dynamic = 'force-dynamic';

async function load(id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound('Agent not found.');
  const p = await AgentProfile.findById(id).lean();
  if (!p) throw notFound('Agent not found.');
  const u = await User.findById(p.userId, { name: 1, mobile: 1, email: 1, status: 1, lastLoginAt: 1, createdAt: 1 }).lean();
  return { p, u };
}

export const GET = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'agents.view');
  const { p, u } = await load(id);
  const [enquiries, perf, tracking] = await Promise.all([
    Enquiry.find({ assignedAgentId: p._id }).sort({ createdAt: -1 }).limit(25).lean(),
    Enquiry.aggregate([
      { $match: { assignedAgentId: p._id } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
          active: { $sum: { $cond: [{ $in: ['$status', ACTIVE_FIELD_STATUSES] }, 1, 0] } },
          rating: { $avg: '$feedback.rating' },
          commission: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, { $ifNull: ['$commission.amount', 0] }, 0] } },
          acceptMinutes: { $avg: { $cond: [{ $and: ['$timeline.acceptedAt', '$createdAt'] }, { $divide: [{ $subtract: ['$timeline.acceptedAt', '$createdAt'] }, 60000] }, null] } },
        },
      },
    ]),
    Enquiry.findOne({ assignedAgentId: p._id, 'tracking.active': true }, { enquiryId: 1, tracking: 1 }).lean(),
  ]);
  const offers = await Enquiry.aggregate([
    { $match: { 'assignment.offers.agentId': p._id } },
    { $unwind: '$assignment.offers' },
    { $match: { 'assignment.offers.agentId': p._id } },
    { $group: { _id: '$assignment.offers.response', n: { $sum: 1 } } },
  ]);
  // Live location is shown only while the agent is sharing it for an active visit (consent).
  const canSeeLive = hasPermission(actor.adminRole, 'agents.location') && tracking;
  const pf = perf[0] || {};
  return ok({
    id: String(p._id),
    user: u ? { id: String(u._id), name: u.name, mobile: u.mobile, email: u.email, status: u.status, lastLoginAt: u.lastLoginAt } : null,
    address: p.address,
    city: p.city,
    serviceAreas: p.serviceAreas,
    pinCodes: p.pinCodes,
    baseLocation: fromPoint(p.baseLocation),
    workingHours: p.workingHours,
    availability: p.availability,
    verificationStatus: p.verificationStatus,
    verificationNote: p.verificationNote,
    verifiedAt: p.verifiedAt,
    priority: p.priority,
    commissionRatePercent: p.commissionRatePercent,
    photoUrl: p.photoDocId ? `/api/documents/${p.photoDocId}` : null,
    deleted: Boolean(p.deletedAt),
    live: canSeeLive ? { enquiryId: tracking!.enquiryId, location: fromPoint(tracking!.tracking?.location), updatedAt: tracking!.tracking?.updatedAt } : null,
    performance: {
      total: pf.total || 0,
      completed: pf.completed || 0,
      cancelled: pf.cancelled || 0,
      active: pf.active || 0,
      rating: pf.rating ? Math.round(pf.rating * 10) / 10 : null,
      commission: pf.commission || 0,
      avgAcceptMinutes: pf.acceptMinutes ? Math.round(pf.acceptMinutes) : null,
      offers: Object.fromEntries(offers.map((o) => [o._id, o.n])),
    },
    enquiries: enquiries.map(listRow),
  });
});

const Patch = z.object({
  name: name.optional(),
  email: optionalEmail,
  profile: AgentProfileInput.partial().optional(),
  availability: z.enum(AGENT_AVAILABILITY).optional(),
  priority: z.coerce.number().int().min(0).max(10).optional(),
  commissionRatePercent: z.union([z.coerce.number().min(0).max(100), z.null()]).optional(),
  userStatus: z.enum(['active', 'disabled']).optional(),
});

export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'agents.manage');
  const { p, u } = await load(id);
  if (p.deletedAt) throw conflict('This agent has been deleted.');
  const raw = (await req.json().catch(() => ({}))) as { profile?: Record<string, unknown> };
  if (raw.profile) {
    if ('serviceAreas' in raw.profile) raw.profile.serviceAreas = splitList(raw.profile.serviceAreas);
    if ('pinCodes' in raw.profile) raw.profile.pinCodes = splitList(raw.profile.pinCodes);
  }
  const body = Patch.parse(raw);
  const set: Record<string, unknown> = {};
  const unset: Record<string, ''> = {};
  if (body.availability) {
    if (body.availability === 'available' && p.verificationStatus !== 'approved') throw conflict('Approve the agent before marking them available.');
    set.availability = body.availability;
  }
  if (body.priority !== undefined) set.priority = body.priority;
  if (body.commissionRatePercent === null) unset.commissionRatePercent = '';
  else if (body.commissionRatePercent !== undefined) set.commissionRatePercent = body.commissionRatePercent;
  const pr = body.profile;
  if (pr) {
    for (const k of ['address', 'city', 'serviceAreas', 'pinCodes', 'workingHours'] as const) if (pr[k] !== undefined) set[k] = pr[k];
    if (pr.baseLat != null && pr.baseLng != null) set.baseLocation = toPoint({ lat: pr.baseLat, lng: pr.baseLng });
  }
  await AgentProfile.updateOne({ _id: p._id }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  const userSet: Record<string, unknown> = {};
  if (body.name) userSet.name = body.name;
  if (body.email !== undefined) userSet.email = body.email;
  if (body.userStatus) userSet.status = body.userStatus;
  if (Object.keys(userSet).length && u) {
    await User.updateOne({ _id: u._id }, { $set: userSet, ...(body.userStatus === 'disabled' ? { $inc: { tokenVersion: 1 } } : {}) });
    if (body.userStatus === 'disabled') await AgentProfile.updateOne({ _id: p._id }, { $set: { availability: 'offline' } });
  }
  await audit(actor, 'agent_updated', 'agent', id, body, req);
  return ok({ updated: true });
});

// Soft delete: the agent can no longer sign in or receive enquiries; history is kept.
export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'agents.manage');
  const { p, u } = await load(id);
  const active = await Enquiry.countDocuments({ assignedAgentId: p._id, status: { $in: ACTIVE_FIELD_STATUSES } });
  if (active) throw conflict(`Reassign this agent's ${active} active enquir${active === 1 ? 'y' : 'ies'} first.`);
  await AgentProfile.updateOne({ _id: p._id }, { $set: { deletedAt: new Date(), availability: 'offline' } });
  if (u) await User.updateOne({ _id: u._id }, { $set: { status: 'disabled', deletedAt: new Date() }, $inc: { tokenVersion: 1 } });
  // Withdraw any open offers.
  await Enquiry.updateMany(
    { status: 'offered', 'assignment.offers': { $elemMatch: { agentId: p._id, response: 'pending' } } },
    { $set: { 'assignment.offers.$[o].response': 'withdrawn' }, $inc: { 'assignment.rev': 1 } },
    { arrayFilters: [{ 'o.agentId': p._id, 'o.response': 'pending' }] },
  );
  await audit(actor, 'agent_deleted', 'agent', id, { name: u?.name }, req);
  return ok({ deleted: true });
});
