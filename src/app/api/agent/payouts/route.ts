import { z } from 'zod';
import { route, ok, parseJson, badRequest, conflict } from '@/lib/http';
import { requireApprovedAgent, requireUser } from '@/lib/auth/guard';
import { payoutBalance } from '@/lib/payouts';
import { inr } from '@/lib/format';
import { adminRecipients, notify } from '@/lib/notifications/service';
import { Payout } from '@/models/misc';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  const actor = await requireUser(req, ['agent']);
  const [balance, rows] = await Promise.all([payoutBalance(actor.agentProfileId!), Payout.find({ agentId: actor.agentProfileId }).sort({ createdAt: -1 }).limit(50).lean()]);
  return ok({
    balance,
    items: rows.map((p) => ({ id: String(p._id), amount: p.amount, status: p.status, upiId: p.upiId, reference: p.reference, note: p.note, createdAt: (p as { createdAt?: Date }).createdAt, decidedAt: p.decidedAt })),
  });
});

const Body = z.object({ upiId: z.string().trim().regex(/^[\w.-]{2,60}@[A-Za-z][\w.-]{1,30}$/, 'Enter a valid UPI ID, e.g. name@bank') });

// Ask for the whole available balance. The unique index allows one open request.
export const POST = route(async (req) => {
  const actor = await requireApprovedAgent(req);
  const { upiId } = await parseJson(req, Body);
  if (await Payout.exists({ agentId: actor.agentProfileId, status: 'requested' })) throw conflict('You already have a payout request in progress.');
  const { available } = await payoutBalance(actor.agentProfileId);
  if (available < 1) throw badRequest('There is no balance available for payout yet.');
  const p = await Payout.create({ agentId: actor.agentProfileId, amount: available, upiId });
  await notify({
    event: 'payout_requested',
    title: 'Payout requested',
    body: `${actor.name} requested ${inr(available)}.`,
    path: '/admin/payments?tab=payouts',
    recipients: (await adminRecipients()).map((r) => ({ ...r, channels: [] })),
  });
  return ok({ id: String(p._id), amount: available }, { status: 201 });
});
