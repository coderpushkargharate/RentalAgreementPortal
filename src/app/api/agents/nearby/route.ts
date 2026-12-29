import { z } from 'zod';
import { route, ok, parseQuery, clientIp } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { choosableAgents } from '@/lib/assignment/engine';
import { rateLimit } from '@/lib/rate-limit';
import { latLng } from '@/lib/validation';
import { toPoint } from '@/lib/geo';
import { AgentProfile } from '@/models/AgentProfile';
import { Enquiry } from '@/models/Enquiry';

export const dynamic = 'force-dynamic';

const Q = z.object({ lat: z.coerce.number(), lng: z.coerce.number(), pinCode: z.string().max(6).default(''), area: z.string().max(120).default(''), city: z.string().max(120).default('') });

// Agents a customer (or staff booking for one) can choose from. Public facts only:
// no contact details, no exact position; the distance is rounded to whole kilometres.
export const GET = route(async (req) => {
  const actor = await requireUser(req, ['customer', 'admin']);
  await rateLimit('agents-nearby', `${actor.id}:${clientIp(req)}`, 120, 3600);
  const q = parseQuery(req, Q);
  const at = latLng.parse({ lat: q.lat, lng: q.lng });
  const list = await choosableAgents({ location: toPoint(at), pinCode: q.pinCode, area: q.area, city: q.city });
  const ids = list.map((c) => c.agentId);
  const [profiles, stats, visiting] = await Promise.all([
    AgentProfile.find({ _id: { $in: ids } }, { photoDocId: 1 }).lean(),
    Enquiry.aggregate<{ _id: unknown; completed: number; rating: number | null }>([
      { $match: { assignedAgentId: { $in: ids }, status: 'completed' } },
      { $group: { _id: '$assignedAgentId', completed: { $sum: 1 }, rating: { $avg: { $cond: [{ $eq: ['$feedback.byRole', 'customer'] }, '$feedback.rating', null] } } } },
    ]),
    Enquiry.distinct('assignedAgentId', { assignedAgentId: { $in: ids }, status: { $in: ['on_the_way', 'arrived', 'in_progress'] } }),
  ]);
  return ok(
    list.map((c) => {
      const photo = profiles.find((p) => String(p._id) === String(c.agentId))?.photoDocId;
      const s = stats.find((x) => String(x._id) === String(c.agentId));
      return {
        agentId: String(c.agentId),
        name: c.name,
        photoUrl: photo ? `/api/documents/${photo}` : null,
        available: c.availability === 'available',
        onVisit: visiting.some((v) => String(v) === String(c.agentId)),
        distanceKm: Math.max(1, Math.round(c.distanceKm)),
        completed: s?.completed || 0,
        rating: s?.rating != null ? Math.round(s.rating * 10) / 10 : null,
      };
    }),
  );
});
