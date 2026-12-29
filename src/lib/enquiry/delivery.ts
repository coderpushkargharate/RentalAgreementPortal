import { Enquiry, type EnquiryDoc } from '@/models/Enquiry';
import { AgentProfile } from '@/models/AgentProfile';
import { User } from '@/models/User';
import type { Actor } from '../auth/guard';
import { hasPermission } from '../auth/permissions';
import { backOfficeDocsReady } from '../documents/service';
import { conflict, forbidden } from '../http';
import { adminRecipients, notify, ALL_EXTERNAL } from '../notifications/service';
import { BACK_OFFICE_STATUSES, type DeliveryAction, type EnquiryStatus } from '../constants';
import { logActivity } from './activity';
import { loadForActor } from './service';

// Hand-over of the Government challan + registered agreement:
//   admin sends -> agent acknowledges -> out for delivery -> delivered to customer.
// Each step is written only if the previous one is done and this one is not, so
// double taps and concurrent requests can never repeat or skip a step.

const STEPS = {
  send: { field: 'sentAt', after: null, log: 'delivery_sent' },
  acknowledge: { field: 'acknowledgedAt', after: 'sentAt', log: 'delivery_acknowledged' },
  out_for_delivery: { field: 'outForDeliveryAt', after: 'acknowledgedAt', log: 'delivery_out' },
  delivered: { field: 'deliveredAt', after: 'outForDeliveryAt', log: 'delivery_done' },
} as const;

export async function deliveryAction(id: string, actor: Actor, action: DeliveryAction): Promise<EnquiryDoc> {
  const { enq, relation } = await loadForActor(id, actor);
  if (action === 'send') {
    const office = hasPermission(actor.adminRole, 'enquiries.manage') || hasPermission(actor.adminRole, 'backoffice.manage');
    if (relation !== 'admin' || !office) throw forbidden('Only the back office can send documents to the agent.');
    if (!enq.assignedAgentId) throw conflict('Assign an agent first.');
    if (!BACK_OFFICE_STATUSES.includes(enq.status as EnquiryStatus)) throw conflict('The agreement must be signed first.');
    if (!(await backOfficeDocsReady(enq._id))) throw conflict('Upload both the Government challan and the registered agreement first.');
  } else if (relation !== 'assigned_agent') throw forbidden('Only the assigned agent can update the delivery.');

  const now = new Date();
  const step = STEPS[action];
  const filter: Record<string, unknown> = { _id: enq._id, status: { $in: BACK_OFFICE_STATUSES }, [`delivery.${step.field}`]: null };
  if (step.after) filter[`delivery.${step.after}`] = { $ne: null };
  const updated = await Enquiry.findOneAndUpdate(filter, { $set: { [`delivery.${step.field}`]: now, ...(action === 'send' ? { 'backOffice.stage': 'completed', 'backOffice.completedAt': now, 'backOffice.updatedAt': now } : {}) } }, { new: true }).lean<EnquiryDoc>();
  if (!updated) throw conflict('This delivery step is already done or not available yet. Please refresh.');

  await logActivity({ enquiryId: enq._id, actorId: actor.id, actorRole: actor.role, action: step.log });

  if (action === 'send') {
    const profile = await AgentProfile.findById(enq.assignedAgentId, { userId: 1 }).lean();
    const agent = profile && (await User.findById(profile.userId, { mobile: 1, email: 1 }).lean());
    if (agent)
      await notify({
        event: 'documents_sent',
        enquiryId: enq._id,
        title: `Registered documents ready · ${enq.enquiryId}`,
        body: 'The Government challan and registered agreement are ready. Download them and deliver to the customer.',
        path: `/agent/enquiries/${enq._id}`,
        recipients: [{ userId: agent._id, mobile: agent.mobile, email: agent.email, channels: ALL_EXTERNAL }],
      });
  }
  if (action === 'delivered') {
    const event = 'documents_delivered' as const;
    await notify({
      event,
      enquiryId: enq._id,
      title: `Documents delivered · ${enq.enquiryId}`,
      body: 'Your registered agreement and Government challan have been delivered. Copies are available in your portal.',
      path: `/account/enquiries/${enq._id}`,
      recipients: [{ userId: enq.customerId, mobile: enq.customer.mobile, email: enq.customer.email, channels: ALL_EXTERNAL }],
    });
    await notify({
      event,
      enquiryId: enq._id,
      title: `Delivered to customer · ${enq.enquiryId}`,
      body: `${actor.name} delivered the registered documents.`,
      path: `/admin/enquiries/${enq._id}`,
      recipients: (await adminRecipients()).map((r) => ({ ...r, channels: [] })),
    });
  }
  return updated;
}
