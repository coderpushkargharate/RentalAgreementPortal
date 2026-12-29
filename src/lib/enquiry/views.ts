import type { Types } from 'mongoose';
import type { EnquiryDoc } from '@/models/Enquiry';
import { AgentProfile } from '@/models/AgentProfile';
import { User } from '@/models/User';
import { Activity, Agreement, DocumentFile } from '@/models/misc';
import { fromPoint, haversineKm, round1, directionsUrl } from '../geo';
import { getSettings, type SystemSettings } from '../settings';
import { env } from '../env';
import { Enquiry } from '@/models/Enquiry';
import { isBackOfficeKind, type EnquiryStatus } from '../constants';

// What each party may see of an enquiry. These projections are the only way
// enquiry data leaves the API, so privacy rules live in one place:
//  - offered (not yet accepted) agents: area / city / PIN, approximate location,
//    distance, property type, visit preference, terms summary — no mobile,
//    exact address, owner/tenant details, instructions or documents.
//  - assigned agent: full details needed for the visit.
//  - customer: their enquiry + assigned agent's public profile (mobile per
//    privacy setting) + live location only while the agent's tracking is on.

const ON_THE_WAY_OR_LATER: EnquiryStatus[] = ['on_the_way', 'arrived', 'in_progress', 'agreement_prepared', 'signed', 'completed'];

async function docsFor(enquiryId: Types.ObjectId, showBackOffice: boolean) {
  const docs = await DocumentFile.find({ enquiryId, deletedAt: null }).sort({ createdAt: 1 }).lean();
  return docs.filter((d) => showBackOffice || !isBackOfficeKind(d.kind)).map((d) => ({
    id: String(d._id),
    kind: d.kind,
    name: d.originalName,
    mimeType: d.mimeType,
    sizeBytes: d.sizeBytes,
    uploadedByRole: d.uploadedByRole,
    createdAt: d.createdAt,
    url: `/api/documents/${d._id}`,
  }));
}

async function agreementFor(enquiryId: Types.ObjectId) {
  const a = await Agreement.findOne({ enquiryId }).lean();
  if (!a) return null;
  return {
    id: String(a._id),
    stage: a.stage,
    templateLegalStatus: a.templateLegalStatus,
    details: a.details,
    preparedDocId: a.preparedDocId ? String(a.preparedDocId) : null,
    signedDocId: a.signedDocId ? String(a.signedDocId) : null,
    eStampReference: a.eStampReference,
    registrationReference: a.registrationReference,
    history: a.history,
  };
}

async function timeline(enquiryId: Types.ObjectId, includeInternal: boolean) {
  const rows = await Activity.find({ enquiryId, ...(includeInternal ? {} : { internal: { $ne: true } }) })
    .sort({ createdAt: 1 })
    .limit(200)
    .lean();
  return rows.map((r) => ({ id: String(r._id), action: r.action, actorRole: r.actorRole, fromStatus: r.fromStatus, toStatus: r.toStatus, note: r.note, at: (r as { createdAt?: Date }).createdAt }));
}

function base(e: EnquiryDoc) {
  return {
    id: String(e._id),
    enquiryId: e.enquiryId,
    status: e.status,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
    property: { area: e.property.area, city: e.property.city, pinCode: e.property.pinCode, type: e.property.type },
    terms: e.terms,
    requiredServices: e.requiredServices,
    preferredVisit: e.preferredVisit,
    pricing: e.pricing,
    timeline: e.timeline,
    delivery: e.delivery || {},
    visitType: e.visitType || 'my_agreement',
    field: e.field || {},
  };
}

/** The five milestones shown in the customer's agreement list. Each needs its real date. */
export function agreementProgress(e: EnquiryDoc) {
  return {
    visit: e.timeline?.arrivedAt || null,
    challan: e.backOffice?.challanAt || null,
    submitted: e.backOffice?.governmentAt || null,
    registered: e.backOffice?.registeredAt || null,
    delivered: e.delivery?.deliveredAt || null,
  };
}

export function expectedCommission(e: EnquiryDoc, ratePercent: number) {
  return Math.round((Math.max(0, (e.pricing?.total || 0) - (e.pricing?.gst || 0)) * ratePercent) / 100);
}

/** Completed jobs and customers' average rating (never an executive's own entry). */
async function agentStats(agentId: Types.ObjectId) {
  const [s] = await Enquiry.aggregate<{ completed: number; rating: number | null }>([
    { $match: { assignedAgentId: agentId, status: 'completed' } },
    { $group: { _id: null, completed: { $sum: 1 }, rating: { $avg: { $cond: [{ $eq: ['$feedback.byRole', 'customer'] }, '$feedback.rating', null] } } } },
  ]);
  return { completed: s?.completed || 0, rating: s?.rating != null ? Math.round(s.rating * 10) / 10 : null };
}

async function agentPublic(agentProfileId: Types.ObjectId | null | undefined) {
  if (!agentProfileId) return null;
  const p = await AgentProfile.findById(agentProfileId).lean();
  if (!p) return null;
  const u = await User.findById(p.userId, { name: 1, mobile: 1, email: 1 }).lean();
  return { profile: p, user: u };
}

export async function customerView(e: EnquiryDoc, settings: SystemSettings) {
  const a = await agentPublic(e.assignedAgentId as Types.ObjectId);
  const vis = settings.privacy.agentMobileVisibility;
  const showMobile = a && (vis === 'after_accept' || (vis === 'on_the_way' && ON_THE_WAY_OR_LATER.includes(e.status as EnquiryStatus)));
  const propertyLoc = fromPoint(e.property.location);
  const live = e.tracking?.active ? fromPoint(e.tracking.location) : null;
  // The agent this customer asked for, while the answer is pending.
  const asked = e.status === 'offered' && e.assignment?.requestedAgentId ? e.assignment.offers.find((o) => o.response === 'pending' && String(o.agentId) === String(e.assignment.requestedAgentId)) : null;
  const askedAgent = asked ? await agentPublic(asked.agentId) : null;
  return {
    ...base(e),
    property: { ...base(e).property, address: e.property.address, location: propertyLoc },
    customer: e.customer,
    customerRole: e.customerRole,
    owner: e.owner,
    tenant: e.tenant,
    instructions: e.instructions,
    payment: { status: e.payment?.status || 'unpaid', amount: e.payment?.amount, method: e.payment?.method, at: e.payment?.recordedAt },
    onlinePayment: env.razorpay.configured,
    progress: agreementProgress(e),
    feedback: e.feedback,
    cancellation: e.cancellation,
    agent: a?.user
      ? {
          name: a.user.name,
          ...(await agentStats(a.profile._id)),
          mobile: showMobile ? a.user.mobile : null,
          email: settings.privacy.showAgentEmail ? a.user.email : null,
          photoUrl: a.profile.photoDocId ? `/api/documents/${a.profile.photoDocId}` : null,
          // Rounded, from their usual base: the same figure shown when choosing an agent.
          distanceKm: propertyLoc && fromPoint(a.profile.baseLocation) ? Math.max(1, Math.round(haversineKm(fromPoint(a.profile.baseLocation)!, propertyLoc))) : null,
          mobileHiddenReason: showMobile ? null : vis === 'hidden' ? 'Contact via support' : 'Shown once the agent is on the way',
        }
      : null,
    requestedAgent: askedAgent?.user ? { id: String(asked!.agentId), name: askedAgent.user.name, expiresAt: asked!.expiresAt } : null,
    tracking: { active: Boolean(e.tracking?.active && live), location: live, updatedAt: e.tracking?.updatedAt, ageSeconds: live && e.tracking?.updatedAt ? Math.max(0, Math.round((Date.now() - new Date(e.tracking.updatedAt).getTime()) / 1000)) : null },
    // How far the agent is: only from their shared live position, never from their base.
    eta: live && e.eta?.minutes != null && ['accepted', 'on_the_way'].includes(e.status) ? e.eta : null,
    directionsUrl: propertyLoc ? directionsUrl(propertyLoc, live) : null,
    documents: await docsFor(e._id, Boolean(e.delivery?.sentAt)),
    agreement: await agreementFor(e._id),
    activity: await timeline(e._id, false),
  };
}

export async function agentView(e: EnquiryDoc, agentProfileId: string, relation: 'assigned_agent' | 'offered_agent') {
  const myOffer = (e.assignment?.offers || []).filter((o) => String(o.agentId) === agentProfileId).pop();
  const loc = fromPoint(e.property.location)!;
  if (relation === 'offered_agent' && String(e.assignment?.requestedAgentId) === agentProfileId) {
    // The customer picked this agent by name, so they see who and where before deciding.
    // ID documents and the agreement still unlock only on acceptance.
    return {
      ...base(e),
      relation,
      chosen: true,
      customer: e.customer,
      property: { ...base(e).property, address: e.property.address, location: loc },
      instructions: e.instructions,
      directionsUrl: directionsUrl(loc),
      offer: myOffer ? { distanceKm: myOffer.distanceKm, drivingDistanceKm: myOffer.drivingDistanceKm, etaMinutes: myOffer.etaMinutes, expiresAt: myOffer.expiresAt } : null,
    };
  }
  if (relation === 'offered_agent') {
    // Approximate (~1 km) location until accepted.
    return {
      ...base(e),
      relation,
      customer: { name: e.customer.name.split(' ')[0] },
      approxLocation: { lat: Math.round(loc.lat * 100) / 100, lng: Math.round(loc.lng * 100) / 100 },
      offer: myOffer ? { distanceKm: myOffer.distanceKm, drivingDistanceKm: myOffer.drivingDistanceKm, etaMinutes: myOffer.etaMinutes, expiresAt: myOffer.expiresAt } : null,
    };
  }
  const [profile, settings] = await Promise.all([AgentProfile.findById(agentProfileId, { baseLocation: 1, lastLiveLocation: 1, commissionRatePercent: 1 }).lean(), getSettings()]);
  const rate = profile?.commissionRatePercent ?? settings.commission.defaultRatePercent;
  const from = e.tracking?.active ? fromPoint(e.tracking.location) : profile ? fromPoint(profile.baseLocation) : null;
  return {
    ...base(e),
    relation,
    customer: e.customer,
    customerRole: e.customerRole,
    property: { ...base(e).property, address: e.property.address, location: loc },
    owner: e.owner,
    tenant: e.tenant,
    instructions: e.instructions,
    payment: e.payment,
    paidOnline: Boolean(e.gateway?.paymentId),
    commission: e.commission,
    earning: e.commission?.amount ?? expectedCommission(e, rate),
    chargeDefaults: settings.charges,
    progress: agreementProgress(e),
    feedback: e.feedback,
    cancellation: e.cancellation,
    tracking: { active: Boolean(e.tracking?.active), location: fromPoint(e.tracking?.location), updatedAt: e.tracking?.updatedAt },
    eta: e.eta?.minutes != null ? e.eta : null,
    distanceKm: from ? round1(haversineKm(from, loc)) : null,
    directionsUrl: directionsUrl(loc),
    offer: myOffer ? { distanceKm: myOffer.distanceKm, etaMinutes: myOffer.etaMinutes } : null,
    documents: await docsFor(e._id, Boolean(e.delivery?.sentAt)),
    agreement: await agreementFor(e._id),
    activity: await timeline(e._id, false),
  };
}

export async function adminView(e: EnquiryDoc, opts: { canSeeLocation: boolean }) {
  const a = await agentPublic(e.assignedAgentId as Types.ObjectId);
  const offerAgents = await AgentProfile.find({ _id: { $in: (e.assignment?.offers || []).map((o) => o.agentId) } }, { userId: 1 }).lean();
  const users = await User.find({ _id: { $in: offerAgents.map((p) => p.userId) } }, { name: 1 }).lean();
  const nameOf = (agentId: unknown) => {
    const p = offerAgents.find((x) => String(x._id) === String(agentId));
    return users.find((u) => p && String(u._id) === String(p.userId))?.name || 'Agent';
  };
  return {
    ...base(e),
    property: { ...e.property, location: fromPoint(e.property.location) },
    customerId: String(e.customerId),
    customer: e.customer,
    customerRole: e.customerRole,
    owner: e.owner,
    tenant: e.tenant,
    instructions: e.instructions,
    payment: e.payment,
    commission: e.commission,
    backOffice: { ...(e.backOffice || {}), stage: e.delivery?.sentAt ? 'completed' : e.backOffice?.stage || 'verify' },
    feedback: e.feedback,
    cancellation: e.cancellation,
    assignment: {
      round: e.assignment?.round,
      mode: e.assignment?.mode,
      note: e.assignment?.note,
      roundExpiresAt: e.assignment?.roundExpiresAt,
      offers: (e.assignment?.offers || []).map((o) => ({ ...o, agentId: String(o.agentId), agentName: nameOf(o.agentId) })),
    },
    agent: a?.user ? { id: String(a.profile._id), name: a.user.name, mobile: a.user.mobile, email: a.user.email, availability: a.profile.availability, photoUrl: a.profile.photoDocId ? `/api/documents/${a.profile.photoDocId}` : null } : null,
    tracking: {
      active: Boolean(e.tracking?.active),
      // Live agent location is visible to admins only with the agent's consent (tracking on) and permission.
      location: opts.canSeeLocation && e.tracking?.active ? fromPoint(e.tracking.location) : null,
      updatedAt: e.tracking?.updatedAt,
    },
    eta: e.eta?.minutes != null ? e.eta : null,
    documents: await docsFor(e._id, true),
    agreement: await agreementFor(e._id),
    activity: await timeline(e._id, true),
  };
}

/** Compact row for lists. */
export function listRow(e: EnquiryDoc) {
  return {
    id: String(e._id),
    enquiryId: e.enquiryId,
    status: e.status,
    createdAt: e.createdAt,
    customerName: e.customer?.name,
    customerMobile: e.customer?.mobile,
    city: e.property.city,
    area: e.property.area,
    pinCode: e.property.pinCode,
    propertyType: e.property.type,
    visitDate: e.preferredVisit?.date,
    visitSlot: e.preferredVisit?.slot,
    total: e.pricing?.total || 0,
    visitType: e.visitType || 'my_agreement',
    updatedAt: e.updatedAt,
    requiredServices: e.requiredServices,
    paymentStatus: e.payment?.status || 'unpaid',
    paidAmount: e.payment?.status === 'paid' ? e.payment.amount : undefined,
    amountShared: Boolean(e.pricing?.sharedAt),
    progress: agreementProgress(e),
    assignedAgentId: e.assignedAgentId ? String(e.assignedAgentId) : null,
  };
}
