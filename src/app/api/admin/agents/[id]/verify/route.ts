import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, parseJson, notFound } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { notify, ALL_EXTERNAL } from '@/lib/notifications/service';
import { AgentProfile } from '@/models/AgentProfile';
import { User } from '@/models/User';
import { Enquiry } from '@/models/Enquiry';

const Body = z.object({ action: z.enum(['approve', 'reject', 'suspend']), note: z.string().trim().max(500).optional() });

// Approve / reject a registration, or suspend an approved agent.
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'agents.manage');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  const body = await parseJson(req, Body);
  const status = body.action === 'approve' ? 'approved' : body.action === 'reject' ? 'rejected' : 'suspended';
  const p = await AgentProfile.findOneAndUpdate(
    { _id: id, deletedAt: null },
    { $set: { verificationStatus: status, verificationNote: body.note, verifiedAt: new Date(), verifiedBy: actor.id, ...(status !== 'approved' ? { availability: 'offline' } : {}) } },
    { new: true },
  ).lean();
  if (!p) throw notFound('Agent not found.');
  if (status !== 'approved') {
    // A suspended / rejected agent must not keep any open offers.
    await Enquiry.updateMany(
      { status: 'offered', 'assignment.offers': { $elemMatch: { agentId: p._id, response: 'pending' } } },
      { $set: { 'assignment.offers.$[o].response': 'withdrawn' }, $inc: { 'assignment.rev': 1 } },
      { arrayFilters: [{ 'o.agentId': p._id, 'o.response': 'pending' }] },
    );
  }
  const u = await User.findById(p.userId, { mobile: 1, email: 1, name: 1 }).lean();
  await audit(actor, `agent_${body.action}`, 'agent', id, { note: body.note }, req);
  if (u) {
    await notify({
      event: status === 'approved' ? 'agent_approved' : 'agent_rejected_registration',
      title: status === 'approved' ? 'Your agent account is approved' : status === 'rejected' ? 'Agent registration not approved' : 'Your agent account is suspended',
      body:
        status === 'approved'
          ? 'You can now set yourself Available and start receiving rent agreement enquiries near you.'
          : `${body.note ? `Reason: ${body.note}. ` : ''}Please contact support for details.`,
      path: '/agent',
      recipients: [{ userId: u._id, mobile: u.mobile, email: u.email, channels: ALL_EXTERNAL }],
    });
  }
  return ok({ verificationStatus: status });
});
