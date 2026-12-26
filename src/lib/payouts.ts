import { Types } from 'mongoose';
import { Enquiry } from '@/models/Enquiry';
import { Payout } from '@/models/misc';

/** Commission earned on completed jobs, minus payouts already paid or requested. */
export async function payoutBalance(agentProfileId: string) {
  const agentId = new Types.ObjectId(agentProfileId);
  const [earned, out] = await Promise.all([
    Enquiry.aggregate<{ total: number }>([{ $match: { assignedAgentId: agentId, status: 'completed' } }, { $group: { _id: null, total: { $sum: { $ifNull: ['$commission.amount', 0] } } } }]),
    Payout.aggregate<{ _id: string; total: number }>([{ $match: { agentId, status: { $in: ['paid', 'requested'] } } }, { $group: { _id: '$status', total: { $sum: '$amount' } } }]),
  ]);
  const of = (s: string) => out.find((o) => o._id === s)?.total || 0;
  const total = earned[0]?.total || 0;
  return { earned: total, paid: of('paid'), requested: of('requested'), available: Math.max(0, total - of('paid') - of('requested')) };
}
