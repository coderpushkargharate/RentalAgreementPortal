import { route, ok } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { agentNames } from '@/lib/agents';
import { Payout } from '@/models/misc';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireAdmin(req, 'agents.manage');
  const rows = await Payout.find({}).sort({ createdAt: -1 }).limit(200).lean();
  const names = await agentNames(rows.map((r) => r.agentId));
  return ok({
    items: rows.map((p) => ({ id: String(p._id), agentId: String(p.agentId), agentName: names.get(String(p.agentId)) || 'Agent', amount: p.amount, upiId: p.upiId, status: p.status, reference: p.reference, note: p.note, createdAt: (p as { createdAt?: Date }).createdAt, decidedAt: p.decidedAt })),
  });
});
