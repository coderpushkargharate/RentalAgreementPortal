import { Enquiry, type EnquiryDoc } from '@/models/Enquiry';
import { AgentProfile } from '@/models/AgentProfile';
import type { Actor } from './auth/guard';
import { conflict, forbidden, tooMany } from './http';
import { computeRoute, mapsServerConfigured } from './maps/google';
import { fromPoint, toPoint, type LatLng } from './geo';
import { getSettings } from './settings';
import { logActivity } from './enquiry/activity';
import { loadForActor } from './enquiry/service';
import { TRACKABLE_STATUSES, type EnquiryStatus } from './constants';

// Agent live location — privacy rules:
//  * Off by default. Only the assigned agent can turn it on, per enquiry, and only
//    while the enquiry is accepted / on the way / arrived / in progress.
//  * Location updates are rejected unless tracking is on for that enquiry.
//  * Tracking stops automatically on completion, cancellation or reassignment
//    (lib/enquiry/service.ts transition(), assignment/engine.ts).
//  * Customers and admins see the location only while tracking is active.

// Google Routes calls cost money, so they are spaced out; the built-in estimate is free.
const ETA_REFRESH_MS = 120_000;

async function assigned(id: string, actor: Actor): Promise<EnquiryDoc> {
  const { enq, relation } = await loadForActor(id, actor);
  if (relation !== 'assigned_agent') throw forbidden('Only the assigned agent can share location for this enquiry.');
  return enq;
}

export async function setTracking(id: string, actor: Actor, on: boolean) {
  const enq = await assigned(id, actor);
  if (on && !TRACKABLE_STATUSES.includes(enq.status as EnquiryStatus)) throw conflict('Location sharing is only available during an active visit.');
  if (on && enq.tracking?.active) return { active: true };
  const now = new Date();
  // Never show an old point or distance as if it were live.
  const set = on ? { 'tracking.active': true, 'tracking.startedAt': now } : { 'tracking.active': false, 'tracking.stoppedAt': now };
  await Enquiry.updateOne({ _id: enq._id, assignedAgentId: enq.assignedAgentId }, { $set: set, $unset: { 'tracking.location': 1, 'tracking.updatedAt': 1, eta: 1 } });
  await logActivity({ enquiryId: enq._id, actorId: actor.id, actorRole: 'agent', action: on ? 'tracking_on' : 'tracking_off', note: on ? 'Agent started sharing live location' : 'Agent stopped sharing live location' });
  return { active: on };
}

export async function updateLocation(id: string, actor: Actor, p: LatLng, accuracyM?: number) {
  const enq = await assigned(id, actor);
  if (!enq.tracking?.active) throw conflict('Turn on location sharing first.');
  if (!TRACKABLE_STATUSES.includes(enq.status as EnquiryStatus)) {
    await Enquiry.updateOne({ _id: enq._id }, { $set: { 'tracking.active': false, 'tracking.stoppedAt': new Date() } });
    throw conflict('This visit is no longer active; location sharing has stopped.');
  }
  const settings = await getSettings();
  const now = new Date();
  const last = enq.tracking.updatedAt ? new Date(enq.tracking.updatedAt).getTime() : 0;
  const minGap = settings.privacy.trackingMinIntervalSeconds * 1000 * 0.8;
  if (now.getTime() - last < minGap) throw tooMany(Math.ceil((minGap - (now.getTime() - last)) / 1000));

  const set: Record<string, unknown> = { 'tracking.location': toPoint(p), 'tracking.updatedAt': now, 'tracking.accuracyM': accuracyM };
  const dest = fromPoint(enq.property.location)!;
  const etaAge = enq.eta?.computedAt ? now.getTime() - new Date(enq.eta.computedAt).getTime() : Infinity;
  if (etaAge > (mapsServerConfigured() ? ETA_REFRESH_MS : 0) && ['accepted', 'on_the_way'].includes(enq.status)) {
    const r = await computeRoute(p, dest);
    set.eta = { minutes: r.minutes, distanceKm: r.distanceKm, source: r.source, computedAt: now };
  }
  const res = await Enquiry.updateOne({ _id: enq._id, 'tracking.active': true, assignedAgentId: enq.assignedAgentId }, { $set: set });
  if (!res.modifiedCount) throw conflict('Location sharing has stopped for this visit.');
  await AgentProfile.updateOne({ _id: actor.agentProfileId }, { $set: { lastLiveLocation: toPoint(p), lastLiveAt: now } });
  return { ok: true, eta: set.eta || enq.eta || null };
}

/** Route (polyline + ETA) from the agent's live location (or base) to the property. */
export async function routeForEnquiry(enq: EnquiryDoc, opts: { allowBaseOrigin: boolean }) {
  const dest = fromPoint(enq.property.location)!;
  let origin = enq.tracking?.active ? fromPoint(enq.tracking.location) : null;
  if (!origin && opts.allowBaseOrigin && enq.assignedAgentId) {
    const p = await AgentProfile.findById(enq.assignedAgentId, { baseLocation: 1 }).lean();
    origin = p ? fromPoint(p.baseLocation) : null;
  }
  if (!origin) return null;
  const r = await computeRoute(origin, dest);
  return { origin, destination: dest, ...r };
}
