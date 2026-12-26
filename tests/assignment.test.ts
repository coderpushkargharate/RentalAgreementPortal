import { beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { Enquiry } from '@/models/Enquiry';
import { AgentProfile } from '@/models/AgentProfile';
import { Notification } from '@/models/misc';
import { acceptOffer, rejectOffer, chooseAgent, choosableAgents, sweepAssignments, manualAssign, releaseByAgent, findCandidates, runAssignmentRound } from '@/lib/assignment/engine';
import { agentView } from '@/lib/enquiry/views';
import { getSettings } from '@/lib/settings';
import { ORIGIN, north, makeAgent, makeCustomer, makeAdmin, newEnquiry, setAssignment, seedPricing } from './helpers';

async function reset() {
  const db = mongoose.connection.db!;
  for (const c of ['enquiries', 'agentprofiles', 'users', 'notifications', 'activities']) await db.collection(c).deleteMany({});
  await setAssignment({ autoAssign: true, radiusKm: 15, maxAgentsPerRound: 2, acceptTimeoutMinutes: 10, maxRounds: 3, requireAreaMatch: false, useDrivingDistance: true, respectWorkingHours: false });
}

describe('nearest-agent assignment', () => {
  beforeEach(reset);

  it('creates an enquiry with a readable unique ID and prices from the catalogue', async () => {
    await seedPricing();
    const c = await makeCustomer();
    const { enquiry, created } = await newEnquiry(c, ORIGIN, { requiredServices: ['drafting', 'doorstep'] });
    expect(created).toBe(true);
    expect(enquiry.enquiryId).toMatch(/^RA\d{6}-\d{4}$/);
    expect(enquiry.pricing?.total).toBe(1499);
  });

  it('never duplicates an enquiry on double submit (idempotency key)', async () => {
    const c = await makeCustomer();
    const { enquiryInput } = await import('./helpers');
    const { createEnquiry } = await import('@/lib/enquiry/service');
    const input = enquiryInput();
    const results = await Promise.all([createEnquiry(c, input), createEnquiry(c, input), createEnquiry(c, input)]);
    const ids = new Set(results.map((r) => String(r.enquiry._id)));
    expect(ids.size).toBe(1);
    expect(await Enquiry.countDocuments({ customerId: c.id })).toBe(1);
  });

  it('offers only approved, available, active agents within the radius — nearest first', async () => {
    const near = await makeAgent(north(ORIGIN, 2), { name: 'Near' });
    const mid = await makeAgent(north(ORIGIN, 6), { name: 'Mid' });
    await makeAgent(north(ORIGIN, 9), { name: 'Third' });
    await makeAgent(north(ORIGIN, 25), { name: 'TooFar' });
    await makeAgent(north(ORIGIN, 0.5), { name: 'Pending', verification: 'pending' });
    await makeAgent(north(ORIGIN, 0.5), { name: 'Suspended', verification: 'suspended' });
    await makeAgent(north(ORIGIN, 0.5), { name: 'Offline', availability: 'offline' });
    await makeAgent(north(ORIGIN, 0.5), { name: 'Busy', availability: 'busy' });
    await makeAgent(north(ORIGIN, 0.5), { name: 'Disabled', disabled: true });
    await makeAgent(north(ORIGIN, 0.5), { name: 'Deleted', deleted: true });

    const c = await makeCustomer();
    const { enquiry } = await newEnquiry(c);
    expect(enquiry.status).toBe('offered');
    const offered = enquiry.assignment.offers.map((o) => String(o.agentId));
    expect(offered).toEqual([near.agentProfileId, mid.agentProfileId]); // maxAgentsPerRound = 2
    expect(enquiry.assignment.offers[0].distanceKm).toBeCloseTo(2, 0);
    // agents were notified in-app; external channels recorded honestly as skipped (not configured)
    expect(await Notification.countDocuments({ userId: near.id, event: 'agent_offer', channel: 'in_app' })).toBe(1);
    expect(await Notification.countDocuments({ event: 'agent_offer', channel: { $ne: 'in_app' }, status: 'sent' })).toBe(0);
    expect(await Notification.countDocuments({ event: 'agent_offer', channel: 'whatsapp', status: 'skipped' })).toBe(2);
  });

  it('respects area-wise allocation and priority', async () => {
    const s = await getSettings();
    await makeAgent(north(ORIGIN, 1), { name: 'NoArea' });
    const pinAgent = await makeAgent(north(ORIGIN, 8), { name: 'PinMatch', pinCodes: ['411038'] });
    const c = await makeCustomer();
    const { enquiry } = await newEnquiry(c);
    // Area match ranks first even when farther.
    expect(String(enquiry.assignment.offers[0].agentId)).toBe(pinAgent.agentProfileId);

    await setAssignment({ requireAreaMatch: true });
    const list = await findCandidates((await Enquiry.findById(enquiry._id).lean())!, await getSettings());
    expect(list.map((x) => x.name)).toEqual(['PinMatch']);
    await setAssignment({ requireAreaMatch: s.assignment.requireAreaMatch });

    // Priority: 4 points = 12 minutes of advantage.
    await AgentProfile.deleteMany({});
    await makeAgent(north(ORIGIN, 1), { name: 'Close' });
    await makeAgent(north(ORIGIN, 3), { name: 'Priority', priority: 4 });
    const ranked = await findCandidates((await Enquiry.findById(enquiry._id).lean())!, await getSettings());
    expect(ranked[0].name).toBe('Priority');
  });

  it('lets exactly one agent win when many accept at the same moment (race)', async () => {
    await setAssignment({ maxAgentsPerRound: 5 });
    const agents = await Promise.all([1, 2, 3, 4, 5].map((km) => makeAgent(north(ORIGIN, km))));
    const c = await makeCustomer();
    const { enquiry } = await newEnquiry(c);
    expect(enquiry.assignment.offers).toHaveLength(5);

    // 5 agents × 6 concurrent attempts each = 30 simultaneous accepts.
    const attempts = agents.flatMap((a) => Array.from({ length: 6 }, () => acceptOffer(String(enquiry._id), a.agentProfileId, a.id).then(() => a.agentProfileId)));
    const results = await Promise.allSettled(attempts);
    const winners = new Set(results.filter((r) => r.status === 'fulfilled').map((r) => (r as PromiseFulfilledResult<string>).value));
    expect(winners.size).toBe(1);

    const after = (await Enquiry.findById(enquiry._id).lean())!;
    expect(after.status).toBe('accepted');
    expect(String(after.assignedAgentId)).toBe([...winners][0]);
    expect(after.assignment.offers.filter((o) => o.response === 'accepted')).toHaveLength(1);
    expect(after.assignment.offers.filter((o) => o.response === 'pending')).toHaveLength(0);
    const losers = results.filter((r) => r.status === 'rejected').map((r) => (r as PromiseRejectedResult).reason.status);
    expect(losers.every((s) => s === 409)).toBe(true);
  });

  it('refuses acceptance by an agent who was not offered, or who went offline', async () => {
    const a = await makeAgent(north(ORIGIN, 1));
    const outsider = await makeAgent(north(ORIGIN, 40));
    const c = await makeCustomer();
    const { enquiry } = await newEnquiry(c);
    await expect(acceptOffer(String(enquiry._id), outsider.agentProfileId, outsider.id)).rejects.toMatchObject({ status: 409 });
    await AgentProfile.updateOne({ _id: a.agentProfileId }, { $set: { availability: 'offline' } });
    await expect(acceptOffer(String(enquiry._id), a.agentProfileId, a.id)).rejects.toMatchObject({ status: 409 });
    await AgentProfile.updateOne({ _id: a.agentProfileId }, { $set: { verificationStatus: 'suspended', availability: 'available' } });
    await expect(acceptOffer(String(enquiry._id), a.agentProfileId, a.id)).rejects.toMatchObject({ status: 403 });
  });

  it('moves to the next agents when all reject, then to the manual queue', async () => {
    await setAssignment({ maxAgentsPerRound: 1, maxRounds: 2 });
    const a1 = await makeAgent(north(ORIGIN, 1));
    const a2 = await makeAgent(north(ORIGIN, 2));
    const c = await makeCustomer();
    const { enquiry } = await newEnquiry(c);
    expect(String(enquiry.assignment.offers[0].agentId)).toBe(a1.agentProfileId);

    const r1 = await rejectOffer(String(enquiry._id), a1.agentProfileId, a1.id, 'Too far today');
    expect(r1!.status).toBe('offered');
    expect(r1!.assignment.round).toBe(2);
    expect(String(r1!.assignment.offers[1].agentId)).toBe(a2.agentProfileId);

    const r2 = await rejectOffer(String(enquiry._id), a2.agentProfileId, a2.id, 'Fully booked');
    expect(r2!.status).toBe('manual_queue');
    await expect(rejectOffer(String(enquiry._id), a2.agentProfileId, a2.id, 'again')).rejects.toMatchObject({ status: 409 });
  });

  it('re-offers after the acceptance timeout (sweep) and expires the old offer', async () => {
    await setAssignment({ maxAgentsPerRound: 1 });
    const a1 = await makeAgent(north(ORIGIN, 1));
    const a2 = await makeAgent(north(ORIGIN, 2));
    const c = await makeCustomer();
    const { enquiry } = await newEnquiry(c);
    // Simulate the timeout passing.
    await Enquiry.updateOne({ _id: enquiry._id }, { $set: { 'assignment.roundExpiresAt': new Date(Date.now() - 1000), 'assignment.offers.0.expiresAt': new Date(Date.now() - 1000) } });
    await expect(acceptOffer(String(enquiry._id), a1.agentProfileId, a1.id)).rejects.toMatchObject({ status: 409 });
    expect(await sweepAssignments()).toBeGreaterThanOrEqual(1);
    const after = (await Enquiry.findById(enquiry._id).lean())!;
    expect(after.assignment.round).toBe(2);
    expect(after.assignment.offers[0].response).toBe('expired');
    expect(String(after.assignment.offers[1].agentId)).toBe(a2.agentProfileId);
    // Both agents have now been offered: the next timeout goes to the manual queue,
    // and concurrent sweeps process it exactly once.
    await Enquiry.updateOne({ _id: enquiry._id }, { $set: { 'assignment.roundExpiresAt': new Date(Date.now() - 1000) } });
    await Promise.all([runAssignmentRound(enquiry._id), runAssignmentRound(enquiry._id), runAssignmentRound(enquiry._id)]);
    const after2 = (await Enquiry.findById(enquiry._id).lean())!;
    expect(after2.status).toBe('manual_queue');
    expect(after2.assignment.round).toBe(2);
    const { Activity } = await import('@/models/misc');
    expect(await Activity.countDocuments({ enquiryId: enquiry._id, action: 'manual_queue' })).toBe(1);
  });

  it('queues for manual assignment when no agent is available, or auto-assign is off', async () => {
    const c = await makeCustomer();
    await makeAdmin();
    const { enquiry } = await newEnquiry(c);
    expect(enquiry.status).toBe('manual_queue');
    expect(await Notification.countDocuments({ event: 'manual_queue', channel: 'in_app' })).toBe(1);

    await makeAgent(north(ORIGIN, 1));
    await setAssignment({ autoAssign: false });
    const { enquiry: e2 } = await newEnquiry(c);
    expect(e2.status).toBe('manual_queue');
    expect(e2.assignment.note).toMatch(/turned off/);
  });

  it('manual assignment refuses unapproved agents, allows offline ones, and handles reassignment', async () => {
    await setAssignment({ autoAssign: false });
    const admin = await makeAdmin();
    const pending = await makeAgent(north(ORIGIN, 1), { verification: 'pending' });
    const offline = await makeAgent(north(ORIGIN, 1), { availability: 'offline' });
    const good = await makeAgent(north(ORIGIN, 3));
    const good2 = await makeAgent(north(ORIGIN, 4));
    const c = await makeCustomer();
    const { enquiry } = await newEnquiry(c);
    const id = String(enquiry._id);
    await expect(manualAssign(id, pending.agentProfileId, admin)).rejects.toMatchObject({ status: 409 });
    expect((await manualAssign(id, offline.agentProfileId, admin)).status).toBe('accepted');
    const a = await manualAssign(id, good.agentProfileId, admin, 'Customer asked for this agent');
    expect(a.status).toBe('accepted');
    const b = await manualAssign(id, good2.agentProfileId, admin);
    expect(String(b.assignedAgentId)).toBe(good2.agentProfileId);
    expect(b.assignment.excludedAgentIds.map(String)).toContain(good.agentProfileId);
  });

  it('offers the agent chosen at booking first and alone, then falls back to the nearest', async () => {
    const near = await makeAgent(north(ORIGIN, 1));
    const chosen = await makeAgent(north(ORIGIN, 30)); // beyond the automatic radius
    const { enquiry } = await newEnquiry(await makeCustomer(), ORIGIN, { preferredAgentId: chosen.agentProfileId });
    expect(enquiry.assignment.offers.map((o) => String(o.agentId))).toEqual([chosen.agentProfileId]);
    // The chosen agent sees full contact and address before accepting; nobody else does.
    const v = JSON.stringify(await agentView(enquiry, chosen.agentProfileId, 'offered_agent'));
    expect(v).toContain('Sunshine Apartments');
    expect(v).toContain(enquiry.customer.mobile);
    expect(v).not.toContain('documents');
    expect(JSON.stringify(await agentView(enquiry, near.agentProfileId, 'offered_agent'))).not.toContain('Sunshine Apartments');
    const next = await rejectOffer(String(enquiry._id), chosen.agentProfileId, chosen.id, 'Too far');
    expect(next!.assignment.offers.filter((o) => o.response === 'pending').map((o) => String(o.agentId))).toEqual([near.agentProfileId]);
    expect(next!.assignment.requestedAgentId).toBeNull();
    // An agent who declined cannot be chosen again.
    await expect(chooseAgent(next!, chosen.agentProfileId, String(next!.customerId))).rejects.toMatchObject({ status: 409 });
  });

  it('customer can choose an agent later, even from the manual queue, and change their mind', async () => {
    await setAssignment({ autoAssign: false });
    const a = await makeAgent(north(ORIGIN, 1));
    const b = await makeAgent(north(ORIGIN, 2));
    const off = await makeAgent(north(ORIGIN, 2), { availability: 'offline' });
    const pending = await makeAgent(north(ORIGIN, 2), { verification: 'pending' });
    const c = await makeCustomer();
    const { enquiry } = await newEnquiry(c);
    expect(enquiry.status).toBe('manual_queue');
    expect((await choosableAgents(enquiry.property)).map((x) => String(x.agentId))).toEqual([a.agentProfileId, b.agentProfileId, off.agentProfileId]);
    for (const x of [off, pending]) await expect(chooseAgent(enquiry, x.agentProfileId, c.id)).rejects.toMatchObject({ status: 409 });
    const one = await chooseAgent(enquiry, a.agentProfileId, c.id);
    expect(one.status).toBe('offered');
    const two = await chooseAgent(one, b.agentProfileId, c.id);
    expect(two.assignment.offers.map((o) => o.response)).toEqual(['withdrawn', 'pending']);
    await expect(acceptOffer(String(enquiry._id), a.agentProfileId, a.id)).rejects.toMatchObject({ status: 409 });
    const won = await acceptOffer(String(enquiry._id), b.agentProfileId, b.id);
    expect(String(won.assignedAgentId)).toBe(b.agentProfileId);
    await expect(chooseAgent(won, a.agentProfileId, c.id)).rejects.toMatchObject({ status: 409 });
  });

  it('a replacement agent does not inherit the previous visit progress', async () => {
    const a = await makeAgent(north(ORIGIN, 1));
    const b = await makeAgent(north(ORIGIN, 2));
    const admin = await makeAdmin();
    const { enquiry } = await newEnquiry(await makeCustomer());
    const id = String(enquiry._id);
    await acceptOffer(id, a.agentProfileId, a.id);
    await Enquiry.updateOne({ _id: id }, { $set: { status: 'on_the_way', 'timeline.onTheWayAt': new Date() } });
    const after = await manualAssign(id, b.agentProfileId, admin);
    expect(after.status).toBe('accepted');
    expect(after.timeline?.onTheWayAt).toBeUndefined();
    await Enquiry.updateOne({ _id: id }, { $set: { status: 'on_the_way', 'timeline.onTheWayAt': new Date() } });
    await releaseByAgent(id, b.agentProfileId, b.id, 'Vehicle trouble');
    const freed = (await Enquiry.findById(id).lean())!;
    expect(freed.timeline?.onTheWayAt).toBeUndefined();
    expect(freed.timeline?.acceptedAt).toBeUndefined();
  });

  it('agent release re-enters auto-assignment without that agent', async () => {
    await setAssignment({ maxAgentsPerRound: 1 });
    const a1 = await makeAgent(north(ORIGIN, 1));
    const a2 = await makeAgent(north(ORIGIN, 2));
    const c = await makeCustomer();
    const { enquiry } = await newEnquiry(c);
    await acceptOffer(String(enquiry._id), a1.agentProfileId, a1.id);
    const r = await releaseByAgent(String(enquiry._id), a1.agentProfileId, a1.id, 'Vehicle broke down');
    expect(r!.status).toBe('offered');
    const pending = r!.assignment.offers.filter((o) => o.response === 'pending');
    expect(pending.map((o) => String(o.agentId))).toEqual([a2.agentProfileId]);
  });
});
