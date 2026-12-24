import { z } from 'zod';
import { route, ok, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { loadForActor } from '@/lib/enquiry/service';
import { findCandidates } from '@/lib/assignment/engine';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

const Q = z.object({ radiusKm: z.coerce.number().min(1).max(200).optional(), includeUnavailable: z.enum(['0', '1']).default('1') });

// Admin view of approved agents near an enquiry, ranked the way the engine ranks them.
export const GET = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'enquiries.view');
  const q = parseQuery(req, Q);
  const { enq } = await loadForActor(id, actor);
  const settings = await getSettings();
  const list = await findCandidates(enq, settings, {
    includeUnavailable: q.includeUnavailable === '1',
    radiusKm: q.radiusKm ?? Math.max(settings.assignment.radiusKm, 25),
    limit: 30,
  });
  return ok(
    list.map((c) => ({
      agentId: String(c.agentId),
      name: c.name,
      mobile: c.mobile,
      availability: c.availability,
      priority: c.priority,
      areaMatch: c.areaMatch,
      distanceKm: c.distanceKm,
      drivingDistanceKm: c.drivingDistanceKm,
      etaMinutes: c.etaMinutes,
      etaSource: c.etaSource,
      location: c.location,
      current: enq.assignedAgentId ? String(enq.assignedAgentId) === String(c.agentId) : false,
    })),
  );
});
