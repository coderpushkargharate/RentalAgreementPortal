import { Types } from 'mongoose';
import { Enquiry, type EnquiryDoc } from '@/models/Enquiry';
import { AgentProfile } from '@/models/AgentProfile';
import { User } from '@/models/User';
import { getSettings, type SystemSettings } from '../settings';
import { fromPoint, haversineKm, round1, type LatLng } from '../geo';
import { routeMatrix } from '../maps/google';
import { logActivity } from '../enquiry/activity';
import { adminRecipients, notify, ALL_EXTERNAL } from '../notifications/service';
import { PROPERTY_TYPE_LABELS, VISIT_SLOT_LABELS, type EnquiryStatus, type PropertyType } from '../constants';
import { ApiError, conflict, notFound } from '../http';

// Nearest-agent assignment engine. See docs/AGENT-ASSIGNMENT-FLOW.md.
//
//  1. $geoNear on AgentProfile.baseLocation within settings.radiusKm, filtered to
//     approved + available + not deleted (+ PIN/area coverage when required).
//  2. Rank: area match first, then driving minutes (Routes API, or a labelled
//     estimate) minus 3 minutes per priority point.
//  3. Offer the top N agents for acceptTimeoutMinutes. First to accept wins via a
//     single conditional findOneAndUpdate (atomic on the enquiry document).
//  4. All rejected / timed out → next round, excluding everyone offered so far.
//  5. No candidates, rounds exhausted or auto-assign off → manual_queue for admins.

export const OPEN_STATUSES: EnquiryStatus[] = ['pending_assignment', 'offered', 'manual_queue'];
const PRIORITY_MINUTES = 3;

export interface Candidate {
  agentId: Types.ObjectId;
  userId: Types.ObjectId;
  name: string;
  mobile: string;
  email?: string;
  priority: number;
  areaMatch: boolean;
  distanceKm: number; // straight line
  drivingDistanceKm: number;
  etaMinutes: number;
  etaSource: 'routes_api' | 'estimate';
  availability: string;
  location: LatLng;
  score: number;
}

/** Is `now` inside the agent's working hours (IST)? */
export function withinWorkingHours(wh: { start?: string; end?: string; days?: number[] } | undefined, now = new Date()): boolean {
  if (!wh) return true;
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  const hm = `${get('hour').replace('24', '00')}:${get('minute')}`;
  if (wh.days && wh.days.length && !wh.days.includes(day)) return false;
  const start = wh.start || '00:00';
  const end = wh.end || '23:59';
  return start <= end ? hm >= start && hm <= end : hm >= start || hm <= end; // overnight shifts
}

export async function findCandidates(
  enq: Pick<EnquiryDoc, 'property'>,
  settings: SystemSettings,
  opts: { exclude?: Types.ObjectId[]; limit?: number; includeUnavailable?: boolean; radiusKm?: number; only?: Types.ObjectId } = {},
): Promise<Candidate[]> {
  const loc = fromPoint(enq.property.location);
  if (!loc) return [];
  const a = settings.assignment;
  const pin = enq.property.pinCode;
  const areaKeys = [enq.property.area, enq.property.city].filter(Boolean).map((s) => String(s).toLowerCase().trim());

  const query: Record<string, unknown> = { verificationStatus: 'approved', deletedAt: null };
  if (!opts.includeUnavailable) query.availability = 'available';
  if (opts.exclude?.length) query._id = { $nin: opts.exclude };
  if (opts.only) query._id = opts.only;
  if (a.requireAreaMatch) query.$or = [{ pinCodes: pin }, { serviceAreas: { $in: areaKeys } }];

  const rows = await AgentProfile.aggregate<{
    _id: Types.ObjectId;
    userId: Types.ObjectId;
    distM: number;
    priority?: number;
    pinCodes?: string[];
    serviceAreas?: string[];
    workingHours?: { start?: string; end?: string; days?: number[] };
    availability: string;
    baseLocation: { coordinates: number[] };
    user: { name: string; mobile: string; email?: string; status: string; deletedAt?: Date | null }[];
  }>([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [loc.lng, loc.lat] },
        key: 'baseLocation',
        distanceField: 'distM',
        maxDistance: (opts.radiusKm ?? a.radiusKm) * 1000,
        spherical: true,
        query,
      },
    },
    { $limit: 60 },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'user', pipeline: [{ $project: { name: 1, mobile: 1, email: 1, status: 1, deletedAt: 1 } }] } },
  ]);

  let eligible = rows.filter((r) => r.user[0] && r.user[0].status === 'active' && !r.user[0].deletedAt);
  if (a.respectWorkingHours && !opts.includeUnavailable) eligible = eligible.filter((r) => withinWorkingHours(r.workingHours));

  // Driving distance for the closest few only (cost control: one matrix call).
  const top = eligible.slice(0, 10);
  const origins = top.map((r) => ({ lat: r.baseLocation.coordinates[1], lng: r.baseLocation.coordinates[0] }));
  const drive = a.useDrivingDistance ? await routeMatrix(origins, loc) : origins.map(() => null);

  const list: Candidate[] = eligible.map((r, i) => {
    const location = { lat: r.baseLocation.coordinates[1], lng: r.baseLocation.coordinates[0] };
    const straight = round1(r.distM / 1000);
    const d = drive[i];
    const etaMinutes = d ? d.minutes : Math.max(2, Math.round(((straight * 1.35) / 22) * 60));
    const areaMatch = Boolean((r.pinCodes || []).includes(pin) || (r.serviceAreas || []).some((s) => areaKeys.includes(s)));
    const priority = r.priority || 0;
    return {
      agentId: r._id,
      userId: r.userId,
      name: r.user[0].name,
      mobile: r.user[0].mobile,
      email: r.user[0].email,
      priority,
      areaMatch,
      distanceKm: straight,
      drivingDistanceKm: d ? d.distanceKm : round1(straight * 1.35),
      etaMinutes,
      etaSource: d?.source === 'routes_api' ? 'routes_api' : 'estimate',
      availability: r.availability,
      location,
      score: etaMinutes - priority * PRIORITY_MINUTES,
    };
  });
  list.sort((x, y) => Number(y.areaMatch) - Number(x.areaMatch) || x.score - y.score || x.distanceKm - y.distanceKm);
  return opts.limit ? list.slice(0, opts.limit) : list;
}

type Lean = EnquiryDoc;

// How far from the property a customer may choose an agent.
const CHOICE_RADIUS_KM = 50;
const SWITCHED = 'Customer chose another agent';

// A customer's explicit choice is not limited by area or working-hour rules, and
// listing agents must not cost a Google Routes call.
const choiceSettings = (s: SystemSettings): SystemSettings => ({ ...s, assignment: { ...s.assignment, requireAreaMatch: false, respectWorkingHours: false, useDrivingDistance: false } });

/** Approved agents around a property for the customer to choose from, available ones first. */
export async function choosableAgents(property: Pick<EnquiryDoc['property'], 'location' | 'pinCode' | 'area' | 'city'>): Promise<Candidate[]> {
  const list = await findCandidates({ property } as Pick<EnquiryDoc, 'property'>, choiceSettings(await getSettings()), { includeUnavailable: true, radiusKm: CHOICE_RADIUS_KM });
  return list.sort((a, b) => Number(b.availability === 'available') - Number(a.availability === 'available')).slice(0, 20);
}

function offerSummary(enq: Lean) {
  const type = PROPERTY_TYPE_LABELS[enq.property.type as PropertyType] || enq.property.type;
  const slot = VISIT_SLOT_LABELS[enq.preferredVisit.slot as keyof typeof VISIT_SLOT_LABELS] || enq.preferredVisit.slot;
  const date = new Date(enq.preferredVisit.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  return `${type} in ${enq.property.area ? `${enq.property.area}, ` : ''}${enq.property.city} ${enq.property.pinCode}. Visit ${date}, ${slot}.`;
}

/** Move an open enquiry to the admin manual-assignment queue. */
async function toManualQueue(enq: Lean, reason: string): Promise<Lean | null> {
  const updated = await Enquiry.findOneAndUpdate(
    { _id: enq._id, status: { $in: OPEN_STATUSES }, 'assignment.rev': enq.assignment?.rev ?? 0 },
    {
      $set: {
        status: 'manual_queue',
        'assignment.note': reason,
        'assignment.lastRunAt': new Date(),
        'assignment.roundExpiresAt': null,
        'assignment.preferredAgentId': null,
        'assignment.offers.$[p].response': 'expired',
      },
      $inc: { 'assignment.rev': 1 },
    },
    { arrayFilters: [{ 'p.response': 'pending' }], new: true },
  ).lean<Lean>();
  if (!updated) return null;
  if (enq.status !== 'manual_queue') {
    await logActivity({ enquiryId: enq._id, actorRole: 'system', action: 'manual_queue', fromStatus: enq.status, toStatus: 'manual_queue', note: reason, internal: true });
    await notify({
      event: 'manual_queue',
      enquiryId: enq._id,
      title: `Enquiry ${enq.enquiryId} needs manual assignment`,
      body: `${reason}. ${offerSummary(enq)}`,
      path: `/admin/enquiries/${enq._id}`,
      recipients: await adminRecipients(),
    });
  }
  return updated;
}

/**
 * Run (or advance) automatic assignment for one enquiry. Safe to call
 * concurrently: every write is conditional on the revision it read.
 */
export async function runAssignmentRound(enquiryId: Types.ObjectId | string, opts: { force?: boolean } = {}): Promise<Lean | null> {
  const settings = await getSettings();
  const enq = await Enquiry.findById(enquiryId).lean<Lean>();
  if (!enq || !OPEN_STATUSES.includes(enq.status as EnquiryStatus)) return enq;
  const a = settings.assignment;
  const now = new Date();
  const offers = enq.assignment?.offers || [];
  const round = enq.assignment?.round || 0;

  if (enq.status === 'offered' && !opts.force) {
    const pendingInRound = offers.some((o) => o.round === round && o.response === 'pending');
    const expired = enq.assignment?.roundExpiresAt && new Date(enq.assignment.roundExpiresAt) <= now;
    if (pendingInRound && !expired) return enq; // still waiting for answers
  }
  if (enq.status === 'manual_queue' && !opts.force) return enq;

  // The customer's own choice is asked first and alone; afterwards the normal rounds apply.
  const preferredId = enq.assignment?.preferredAgentId;
  const preferred = preferredId ? await findCandidates(enq, choiceSettings(settings), { only: preferredId, radiusKm: CHOICE_RADIUS_KM, limit: 1 }) : [];

  if (!preferred.length && !a.autoAssign) return toManualQueue(enq, 'Auto-assignment is turned off');
  if (!preferred.length && round >= a.maxRounds) return toManualQueue(enq, `No agent accepted after ${round} round${round === 1 ? '' : 's'}`);

  const exclude = [...offers.filter((o) => o.reason !== SWITCHED).map((o) => o.agentId as Types.ObjectId), ...((enq.assignment?.excludedAgentIds as Types.ObjectId[]) || [])];
  const candidates = preferred.length ? preferred : await findCandidates(enq, settings, { exclude, limit: a.maxAgentsPerRound });
  if (!candidates.length) {
    return toManualQueue(enq, round === 0 ? `No available approved agent within ${a.radiusKm} km` : 'No more eligible agents to offer');
  }

  const expiresAt = new Date(now.getTime() + a.acceptTimeoutMinutes * 60_000);
  const nextRound = round + 1;
  const newOffers = candidates.map((c) => ({
    agentId: c.agentId,
    round: nextRound,
    distanceKm: c.distanceKm,
    drivingDistanceKm: c.drivingDistanceKm,
    etaMinutes: c.etaMinutes,
    notifiedAt: now,
    expiresAt,
    response: 'pending' as const,
  }));
  // Old pending offers expire; the new round is appended. One conditional write.
  const merged = offers.map((o) => (o.response === 'pending' ? { ...o, response: 'expired' as const, respondedAt: now } : o)).concat(newOffers);
  const updated = await Enquiry.findOneAndUpdate(
    { _id: enq._id, status: enq.status, 'assignment.rev': enq.assignment?.rev ?? 0 },
    {
      $set: {
        status: 'offered',
        'assignment.round': nextRound,
        'assignment.roundExpiresAt': expiresAt,
        'assignment.offers': merged,
        'assignment.mode': 'auto',
        'assignment.lastRunAt': now,
        'assignment.note': preferred.length ? `Round ${nextRound}: offered to the customer's choice` : `Round ${nextRound}: offered to ${candidates.length} agent(s)`,
        'assignment.preferredAgentId': null,
        'assignment.requestedAgentId': preferred.length ? preferred[0].agentId : null,
      },
      $inc: { 'assignment.rev': 1 },
    },
    { new: true },
  ).lean<Lean>();
  if (!updated) return Enquiry.findById(enq._id).lean<Lean>(); // someone else advanced it

  await logActivity({
    enquiryId: enq._id,
    actorRole: 'system',
    action: 'offered',
    fromStatus: enq.status,
    toStatus: 'offered',
    note: `Round ${nextRound}: ${candidates.map((c) => `${c.name} (${c.distanceKm} km)`).join(', ')}`,
    internal: true,
  });
  await notify({
    event: 'agent_offer',
    enquiryId: enq._id,
    title: preferred.length ? `A customer chose you · ${enq.enquiryId}` : `New enquiry near you · ${enq.enquiryId}`,
    body: `${offerSummary(enq)} Accept within ${a.acceptTimeoutMinutes} min.`,
    path: `/agent/enquiries/${enq._id}`,
    recipients: candidates.map((c) => ({ userId: c.userId, mobile: c.mobile, email: c.email, channels: ALL_EXTERNAL })),
  });
  return updated;
}

/** The customer picks (or changes) the agent of a booking that nobody has accepted yet. */
export async function chooseAgent(enq: Lean, agentProfileId: string, customerUserId: string): Promise<Lean> {
  if (!OPEN_STATUSES.includes(enq.status as EnquiryStatus)) throw conflict('An agent is already assigned, or this booking is closed.');
  const agentId = new Types.ObjectId(agentProfileId);
  const offers = enq.assignment?.offers || [];
  const mine = offers.filter((o) => String(o.agentId) === agentProfileId);
  if (mine.some((o) => o.response === 'pending') && String(enq.assignment?.requestedAgentId) === agentProfileId) throw conflict('Your request is already with this agent.');
  if (mine.some((o) => o.response === 'rejected') || (enq.assignment?.excludedAgentIds || []).some((x) => String(x) === agentProfileId)) throw conflict('This agent cannot take this booking. Please choose another one.');
  const [agent] = await findCandidates(enq, choiceSettings(await getSettings()), { only: agentId, radiusKm: CHOICE_RADIUS_KM, limit: 1 });
  if (!agent) throw conflict('This agent is not available right now. Please choose another one.');

  const now = new Date();
  const updated = await Enquiry.findOneAndUpdate(
    { _id: enq._id, status: { $in: OPEN_STATUSES }, 'assignment.rev': enq.assignment?.rev ?? 0 },
    {
      $set: {
        'assignment.preferredAgentId': agentId,
        'assignment.roundExpiresAt': now,
        'assignment.offers': offers.map((o) => (o.response === 'pending' ? { ...o, response: 'withdrawn' as const, respondedAt: now, reason: SWITCHED } : o)),
      },
      $inc: { 'assignment.rev': 1 },
    },
    { new: true },
  ).lean<Lean>();
  if (!updated) throw conflict('This booking was just updated. Please refresh and try again.');
  await logActivity({ enquiryId: enq._id, actorId: customerUserId, actorRole: 'customer', action: 'agent_requested', note: agent.name });
  return (await runAssignmentRound(enq._id, { force: true })) || updated;
}

/** Agent accepts an offer. Exactly one agent can win, enforced by MongoDB. */
export async function acceptOffer(enquiryId: string, agentProfileId: string, agentUserId: string): Promise<Lean> {
  const agentId = new Types.ObjectId(agentProfileId);
  const profile = await AgentProfile.findOne({ _id: agentId, deletedAt: null }).lean();
  if (!profile || profile.verificationStatus !== 'approved') throw new ApiError(403, 'forbidden', 'Your agent account is not approved.');
  if (profile.availability !== 'available') throw new ApiError(409, 'unavailable', 'Set your status to Available before accepting enquiries.');

  const now = new Date();
  const updated = await Enquiry.findOneAndUpdate(
    {
      _id: enquiryId,
      status: 'offered',
      assignedAgentId: null,
      'assignment.offers': { $elemMatch: { agentId, response: 'pending', expiresAt: { $gt: now } } },
    },
    {
      $set: {
        status: 'accepted',
        assignedAgentId: agentId,
        assignedAt: now,
        'timeline.acceptedAt': now,
        'assignment.roundExpiresAt': null,
        'assignment.offers.$[mine].response': 'accepted',
        'assignment.offers.$[mine].respondedAt': now,
        'assignment.offers.$[other].response': 'withdrawn',
      },
      $inc: { 'assignment.rev': 1 },
    },
    {
      new: true,
      arrayFilters: [
        { 'mine.agentId': agentId, 'mine.response': 'pending' },
        { 'other.agentId': { $ne: agentId }, 'other.response': 'pending' },
      ],
    },
  ).lean<Lean>();

  if (!updated) {
    const cur = await Enquiry.findById(enquiryId, { status: 1, assignedAgentId: 1, assignment: 1 }).lean<Lean>();
    if (!cur) throw notFound('Enquiry not found.');
    if (cur.assignedAgentId && String(cur.assignedAgentId) === agentProfileId) return Enquiry.findById(enquiryId).lean<Lean>() as Promise<Lean>;
    if (cur.assignedAgentId) throw conflict('Another agent has already accepted this enquiry.');
    throw conflict('This offer is no longer available (it expired or was withdrawn).');
  }

  const offer = updated.assignment.offers.find((o) => String(o.agentId) === agentProfileId && o.response === 'accepted');
  if (offer?.etaMinutes) {
    await Enquiry.updateOne(
      { _id: updated._id },
      { $set: { eta: { minutes: offer.etaMinutes, distanceKm: offer.drivingDistanceKm ?? offer.distanceKm, source: 'estimate', computedAt: now } } },
    );
  }
  const agentUser = await User.findById(agentUserId, { name: 1 }).lean();
  await logActivity({ enquiryId: updated._id, actorId: agentUserId, actorRole: 'agent', action: 'accepted', fromStatus: 'offered', toStatus: 'accepted', note: `Accepted by ${agentUser?.name || 'agent'}` });
  await notify({
    event: 'agent_accepted',
    enquiryId: updated._id,
    title: `Agent assigned · ${updated.enquiryId}`,
    body: `${agentUser?.name || 'Your agent'} has accepted your rent agreement enquiry and will visit as scheduled.`,
    path: `/account/enquiries/${updated._id}`,
    recipients: [{ userId: updated.customerId, mobile: updated.customer.mobile, email: updated.customer.email, channels: ALL_EXTERNAL }],
  });
  return updated;
}

/** Agent declines an offer. When nobody in the round is left pending, the next round starts. */
export async function rejectOffer(enquiryId: string, agentProfileId: string, agentUserId: string, reason: string): Promise<Lean | null> {
  const agentId = new Types.ObjectId(agentProfileId);
  const now = new Date();
  const updated = await Enquiry.findOneAndUpdate(
    { _id: enquiryId, status: 'offered', 'assignment.offers': { $elemMatch: { agentId, response: 'pending' } } },
    {
      $set: {
        'assignment.offers.$[mine].response': 'rejected',
        'assignment.offers.$[mine].respondedAt': now,
        'assignment.offers.$[mine].reason': reason,
      },
      $inc: { 'assignment.rev': 1 },
    },
    { new: true, arrayFilters: [{ 'mine.agentId': agentId, 'mine.response': 'pending' }] },
  ).lean<Lean>();
  if (!updated) throw conflict('This offer is no longer open.');
  await logActivity({ enquiryId: updated._id, actorId: agentUserId, actorRole: 'agent', action: 'rejected', note: reason, internal: true });
  await notify({
    event: 'agent_rejected',
    enquiryId: updated._id,
    title: `Agent declined ${updated.enquiryId}`,
    body: `An agent declined: ${reason}`,
    path: `/admin/enquiries/${updated._id}`,
    recipients: (await adminRecipients()).map((r) => ({ ...r, channels: [] })), // in-app only for admins
  });
  const round = updated.assignment.round;
  const stillPending = updated.assignment.offers.some((o) => o.round === round && o.response === 'pending');
  if (!stillPending) return runAssignmentRound(updated._id, { force: true });
  return updated;
}

/** Process enquiries whose offer round timed out, and stuck new ones. Called by cron and lazily. */
export async function sweepAssignments(limit = 25): Promise<number> {
  const now = new Date();
  const due = await Enquiry.find(
    {
      $or: [
        { status: 'offered', 'assignment.roundExpiresAt': { $lte: now } },
        { status: 'pending_assignment', createdAt: { $lte: new Date(now.getTime() - 60_000) } },
      ],
    },
    { _id: 1 },
  )
    .limit(limit)
    .lean();
  for (const d of due) {
    try {
      await runAssignmentRound(d._id);
    } catch (e) {
      console.error('[assignment] sweep failed for', String(d._id), e);
    }
  }
  return due.length;
}

let lastLazySweep = 0;
/** Cheap opportunistic sweep (at most every 20 s per process) for hosts without cron. */
export async function lazySweep() {
  if (Date.now() - lastLazySweep < 20_000) return;
  lastLazySweep = Date.now();
  await sweepAssignments(10).catch((e) => console.error('[assignment] lazy sweep failed', e));
}

/** Admin assigns (or reassigns) any approved agent directly, whatever their distance or availability. */
export async function manualAssign(enquiryId: string, agentProfileId: string, admin: { id: string; name: string }, note?: string): Promise<Lean> {
  const agentId = new Types.ObjectId(agentProfileId);
  const profile = await AgentProfile.findOne({ _id: agentId, deletedAt: null }).lean();
  if (!profile) throw notFound('Agent not found.');
  if (profile.verificationStatus !== 'approved') throw new ApiError(409, 'not_approved', 'Only approved agents can be assigned.');
  const agentUser = await User.findOne({ _id: profile.userId, status: 'active', deletedAt: null }).lean();
  if (!agentUser) throw new ApiError(409, 'inactive', 'This agent account is disabled.');

  const enq = await Enquiry.findById(enquiryId).lean<Lean>();
  if (!enq) throw notFound('Enquiry not found.');
  const allowed: EnquiryStatus[] = [...OPEN_STATUSES, 'accepted', 'on_the_way'];
  if (!allowed.includes(enq.status as EnquiryStatus)) throw conflict(`Cannot assign an agent while the enquiry is ${enq.status.replace(/_/g, ' ')}.`);
  if (enq.assignedAgentId && String(enq.assignedAgentId) === agentProfileId) throw conflict('This agent is already assigned.');

  const now = new Date();
  const loc = fromPoint(enq.property.location)!;
  const distanceKm = round1(haversineKm(loc, { lat: profile.baseLocation.coordinates[1], lng: profile.baseLocation.coordinates[0] }));
  const previousAgentId = enq.assignedAgentId;
  const offers = (enq.assignment?.offers || []).map((o) => (o.response === 'pending' ? { ...o, response: 'withdrawn' as const, respondedAt: now } : o));
  offers.push({ agentId, round: enq.assignment?.round || 0, distanceKm, notifiedAt: now, expiresAt: now, response: 'accepted', respondedAt: now, reason: 'Assigned by admin' } as never);

  const updated = await Enquiry.findOneAndUpdate(
    { _id: enq._id, status: enq.status, 'assignment.rev': enq.assignment?.rev ?? 0 },
    {
      $set: {
        status: 'accepted',
        assignedAgentId: agentId,
        assignedAt: now,
        'timeline.acceptedAt': now,
        'assignment.offers': offers,
        'assignment.mode': 'manual',
        'assignment.preferredAgentId': null,
        'assignment.requestedAgentId': null,
        'assignment.roundExpiresAt': null,
        'assignment.note': note || 'Assigned manually by admin',
        tracking: { active: false, stoppedAt: previousAgentId ? now : undefined },
      },
      $unset: { 'timeline.onTheWayAt': 1 },
      ...(previousAgentId ? { $addToSet: { 'assignment.excludedAgentIds': previousAgentId } } : {}),
      $inc: { 'assignment.rev': 1 },
    },
    { new: true },
  ).lean<Lean>();
  if (!updated) throw conflict('The enquiry changed while you were assigning. Please refresh and try again.');

  await logActivity({
    enquiryId: enq._id,
    actorId: admin.id,
    actorRole: 'admin',
    action: previousAgentId ? 'reassigned' : 'assigned',
    fromStatus: enq.status,
    toStatus: 'accepted',
    note: `${previousAgentId ? 'Reassigned' : 'Assigned'} to ${agentUser.name} by ${admin.name}${note ? ` — ${note}` : ''}`,
  });
  await notify({
    event: 'agent_assigned',
    enquiryId: enq._id,
    title: `Enquiry assigned to you · ${enq.enquiryId}`,
    body: offerSummary(enq),
    path: `/agent/enquiries/${enq._id}`,
    recipients: [{ userId: agentUser._id, mobile: agentUser.mobile, email: agentUser.email, channels: ALL_EXTERNAL }],
  });
  await notify({
    event: 'agent_accepted',
    enquiryId: enq._id,
    title: `Agent assigned · ${enq.enquiryId}`,
    body: `${agentUser.name} will handle your rent agreement visit.`,
    path: `/account/enquiries/${enq._id}`,
    recipients: [{ userId: enq.customerId, mobile: enq.customer.mobile, email: enq.customer.email, channels: ALL_EXTERNAL }],
  });
  if (previousAgentId) {
    const prev = await AgentProfile.findById(previousAgentId, { userId: 1 }).lean();
    if (prev)
      await notify({
        event: 'enquiry_cancelled',
        enquiryId: enq._id,
        title: `Enquiry ${enq.enquiryId} reassigned`,
        body: 'This enquiry has been reassigned to another agent by the admin team. No further action is needed.',
        path: `/agent`,
        recipients: [{ userId: prev.userId }],
      });
  }
  return updated;
}

/** Agent hands back an accepted enquiry (before arriving). It re-enters auto-assignment without them. */
export async function releaseByAgent(enquiryId: string, agentProfileId: string, agentUserId: string, reason: string): Promise<Lean | null> {
  const agentId = new Types.ObjectId(agentProfileId);
  const now = new Date();
  const enq = await Enquiry.findOneAndUpdate(
    { _id: enquiryId, assignedAgentId: agentId, status: { $in: ['accepted', 'on_the_way'] } },
    {
      $set: {
        status: 'pending_assignment',
        assignedAgentId: null,
        assignedAt: null,
        'assignment.round': 0,
        'assignment.note': `Released by agent: ${reason}`,
        tracking: { active: false, stoppedAt: now },
        eta: {},
      },
      $unset: { 'timeline.acceptedAt': 1, 'timeline.onTheWayAt': 1 },
      $addToSet: { 'assignment.excludedAgentIds': agentId },
      $inc: { 'assignment.rev': 1 },
    },
    { new: true },
  ).lean<Lean>();
  if (!enq) throw conflict('You can only release an enquiry assigned to you before arriving.');
  await logActivity({ enquiryId: enq._id, actorId: agentUserId, actorRole: 'agent', action: 'released', toStatus: 'pending_assignment', note: reason });
  await notify({
    event: 'agent_rejected',
    enquiryId: enq._id,
    title: `Finding a new agent · ${enq.enquiryId}`,
    body: 'Your assigned agent is unable to make the visit. We are assigning another agent near you.',
    path: `/account/enquiries/${enq._id}`,
    recipients: [{ userId: enq.customerId, mobile: enq.customer.mobile, email: enq.customer.email, channels: ALL_EXTERNAL }],
  });
  return runAssignmentRound(enq._id, { force: true });
}
