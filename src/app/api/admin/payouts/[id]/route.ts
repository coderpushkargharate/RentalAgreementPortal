import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, parseJson, conflict, notFound } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { inr } from '@/lib/format';
import { notify } from '@/lib/notifications/service';
import { AgentProfile } from '@/models/AgentProfile';
import { Payout } from '@/models/misc';

const Body = z.discriminatedUnion('status', [
  z.object({ status: z.literal('paid'), reference: z.string().trim().min(3, 'Enter the transaction reference').max(120) }),
  z.object({ status: z.literal('rejected'), note: z.string().trim().min(3, 'Enter a reason').max(300) }),
]);

// Record the outcome of a payout that was transferred outside the portal.
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'agents.manage');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  const body = await parseJson(req, Body);
  const p = await Payout.findOneAndUpdate({ _id: id, status: 'requested' }, { $set: { ...body, decidedBy: actor.id, decidedAt: new Date() } }, { new: true }).lean();
  if (!p) throw conflict('This payout has already been processed.');
  await audit(actor, `payout_${body.status}`, 'payout', id, { amount: p.amount, ...body }, req);
  const profile = await AgentProfile.findById(p.agentId, { userId: 1 }).lean();
  if (profile)
    await notify({
      event: 'payout_updated',
      title: body.status === 'paid' ? 'Payout paid' : 'Payout request declined',
      body: body.status === 'paid' ? `${inr(p.amount)} was sent to ${p.upiId}. Ref: ${body.reference}` : `${inr(p.amount)}: ${body.note}`,
      path: '/agent/wallet',
      recipients: [{ userId: profile.userId, channels: [] }],
    });
  return ok({ status: p.status });
});
