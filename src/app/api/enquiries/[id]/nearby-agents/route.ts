import { z } from 'zod';
import { route, ok, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { loadForActor } from '@/lib/enquiry/service';
import { findCandidates } from '@/lib/assignment/engine';
import { getSettings } from '@/lib/settings';
import { fromPoint, haversineKm, round1 } from '@/lib/geo';
import { AgentProfile } from '@/models/AgentProfile';
import { User } from '@/models/User';

export const dynamic = 'force-dynamic';

const Q = z.object({ radiusKm: z.coerce.number().min(1).max(200).optional(), includeUnavailable: z.enum(['0', '1']).default('1'), all: z.enum(['0', '1']).default('0') });

// Admin view of approved agents near an enquiry, ranked the way the engine ranks them.
// `all=1` adds every other approved or pending agent, however far, so that an admin can
// always find a person by name.
export const GET = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'enquiries.view');
  const q = parseQuery(req, Q);
  const { enq } = await loadForActor(id, actor);
  const settings = await getSettings();
  const near = await findCandidates(enq, settings, {
    includeUnavailable: q.includeUnavailable === '1',
    radiusKm: q.radiusKm ?? Math.max(settings.assignment.radiusKm, 25),
    limit: 30,
  });
  const current = (agentId: unknown) => Boolean(enq.assignedAgentId) && String(enq.assignedAgentId) === String(agentId);
  const items = near.map((c) => ({
    agentId: String(c.agentId),
    name: c.name,
    mobile: c.mobile,
    availability: c.availability,
    verificationStatus: 'approved',
    priority: c.priority,
    areaMatch: c.areaMatch,
    distanceKm: c.distanceKm,
    drivingDistanceKm: c.drivingDistanceKm as number | undefined,
    etaMinutes: c.etaMinutes as number | undefined,
    etaSource: c.etaSource as string | undefined,
    location: c.location,
    current: current(c.agentId),
  }));
  if (q.all === '0') return ok(items);

  const rest = await AgentProfile.find({ _id: { $nin: near.map((c) => c.agentId) }, deletedAt: null, verificationStatus: { $in: ['approved', 'pending'] } }).limit(500).lean();
  const users = await User.find({ _id: { $in: rest.map((p) => p.userId) }, status: 'active', deletedAt: null }, { name: 1, mobile: 1 }).lean();
  const at = fromPoint(enq.property.location);
  const areas = [enq.property.area, enq.property.city].filter(Boolean).map((s) => String(s).toLowerCase().trim());
  const others = rest.flatMap((p) => {
    const u = users.find((x) => String(x._id) === String(p.userId));
    const location = fromPoint(p.baseLocation);
    if (!u || !location) return [];
    return [{
      agentId: String(p._id),
      name: u.name,
      mobile: u.mobile,
      availability: p.availability as string,
      verificationStatus: p.verificationStatus as string,
      priority: p.priority || 0,
      areaMatch: (p.pinCodes || []).includes(enq.property.pinCode) || (p.serviceAreas || []).some((s) => areas.includes(s)),
      distanceKm: at ? round1(haversineKm(at, location)) : 0,
      drivingDistanceKm: undefined,
      etaMinutes: undefined,
      etaSource: undefined,
      location,
      current: current(p._id),
    }];
  });
  others.sort((a, b) => Number(b.verificationStatus === 'approved') - Number(a.verificationStatus === 'approved') || a.distanceKm - b.distanceKm);
  return ok([...items, ...others]);
});
