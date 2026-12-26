import { route, ok } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { AgentProfile } from '@/models/AgentProfile';
import { Enquiry } from '@/models/Enquiry';

export const dynamic = 'force-dynamic';

// Demand (bookings) against coverage (approved agents) for every PIN code.
export const GET = route(async (req) => {
  await requireAdmin(req, 'agents.view');
  const [demand, agents] = await Promise.all([
    Enquiry.aggregate<{ _id: string; areas: string[]; city: string; total: number; open: number; completed: number }>([
      {
        $group: {
          _id: '$property.pinCode',
          areas: { $addToSet: '$property.area' },
          city: { $first: '$property.city' },
          total: { $sum: 1 },
          open: { $sum: { $cond: [{ $in: ['$status', ['pending_assignment', 'offered', 'manual_queue']] }, 1, 0] } },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        },
      },
    ]),
    AgentProfile.find({ deletedAt: null, verificationStatus: 'approved' }, { pinCodes: 1, city: 1, availability: 1 }).lean(),
  ]);
  const zones = new Map<string, { pinCode: string; areas: string[]; city: string; total: number; open: number; completed: number; agents: number; available: number }>();
  for (const d of demand) zones.set(d._id, { pinCode: d._id, areas: d.areas.filter(Boolean), city: d.city, total: d.total, open: d.open, completed: d.completed, agents: 0, available: 0 });
  for (const a of agents) {
    for (const pin of new Set(a.pinCodes)) {
      const z = zones.get(pin) || { pinCode: pin, areas: [], city: a.city || '', total: 0, open: 0, completed: 0, agents: 0, available: 0 };
      z.agents++;
      if (a.availability === 'available') z.available++;
      zones.set(pin, z);
    }
  }
  return ok({ items: [...zones.values()].sort((a, b) => b.total - a.total || b.agents - a.agents) });
});
