import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, parseJson, parseQuery, clientIp, forbidden } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { hasPermission } from '@/lib/auth/permissions';
import { EnquiryCreateSchema, escapeRegex, normalizeMobile } from '@/lib/validation';
import { agentNames } from '@/lib/agents';
import { rateLimit } from '@/lib/rate-limit';
import { createEnquiry } from '@/lib/enquiry/service';
import { listRow } from '@/lib/enquiry/views';
import { lazySweep } from '@/lib/assignment/engine';
import { BACK_OFFICE_STATUSES, ENQUIRY_STATUSES } from '@/lib/constants';
import { Enquiry } from '@/models/Enquiry';

export const dynamic = 'force-dynamic';

// Customer submits a new enquiry (must be signed in as a customer).
export const POST = route(async (req) => {
  const actor = await requireUser(req, ['customer']);
  await rateLimit('enquiry-user', actor.id, 10, 3600);
  await rateLimit('enquiry-ip', clientIp(req), 30, 3600);
  const input = await parseJson(req, EnquiryCreateSchema);
  const { enquiry, created } = await createEnquiry(actor, input);
  return ok({ id: String(enquiry._id), enquiryId: enquiry.enquiryId, status: enquiry.status, created }, { status: created ? 201 : 200 });
});

const ListQ = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(ENQUIRY_STATUSES).optional(),
  statusGroup: z.enum(['open', 'active', 'closed', 'back_office']).optional(),
  payment: z.enum(['paid', 'pending', 'unpaid', 'waived']).optional(),
  city: z.string().trim().max(100).optional(),
  area: z.string().trim().max(100).optional(),
  pinCode: z.string().regex(/^\d{6}$/).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  agentId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  customerId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
});

const GROUPS = {
  open: ['pending_assignment', 'offered', 'manual_queue'],
  active: ['accepted', 'on_the_way', 'arrived', 'in_progress', 'agreement_prepared', 'signed'],
  closed: ['completed', 'cancelled'],
  back_office: BACK_OFFICE_STATUSES,
};

// Role-aware listing: customers see their own, agents their assigned, admins all (with filters).
export const GET = route(async (req) => {
  const actor = await requireUser(req);
  const q = parseQuery(req, ListQ);
  const filter: Record<string, unknown> = {};
  if (actor.role === 'customer') filter.customerId = new Types.ObjectId(actor.id);
  else if (actor.role === 'agent') filter.assignedAgentId = new Types.ObjectId(actor.agentProfileId);
  else {
    if (!hasPermission(actor.adminRole, 'enquiries.view')) throw forbidden();
    await lazySweep();
    if (q.agentId) filter.assignedAgentId = new Types.ObjectId(q.agentId);
    if (q.customerId) filter.customerId = new Types.ObjectId(q.customerId);
  }
  if (q.status) filter.status = q.status;
  else if (q.statusGroup) filter.status = { $in: GROUPS[q.statusGroup] };
  // Signed / completed work whose challan + registered agreement still has to be sent.
  if (q.statusGroup === 'back_office' && !q.status) filter['delivery.sentAt'] = null;
  if (q.payment === 'pending') Object.assign(filter, { 'payment.status': 'unpaid', 'pricing.sharedAt': { $ne: null } });
  else if (q.payment) filter['payment.status'] = q.payment;
  if (q.city) filter['property.city'] = new RegExp(`^${escapeRegex(q.city)}`, 'i');
  if (q.area) filter['property.area'] = new RegExp(escapeRegex(q.area), 'i');
  if (q.pinCode) filter['property.pinCode'] = q.pinCode;
  if (q.from || q.to) {
    const range: Record<string, Date> = {};
    if (q.from) range.$gte = new Date(`${q.from}T00:00:00+05:30`);
    if (q.to) range.$lt = new Date(new Date(`${q.to}T00:00:00+05:30`).getTime() + 86400_000);
    filter.createdAt = range;
  }
  if (q.q) {
    const m = normalizeMobile(q.q);
    const rx = new RegExp(escapeRegex(q.q), 'i');
    filter.$or = m ? [{ 'customer.mobile': m }] : [{ enquiryId: rx }, { 'customer.name': rx }, { 'customer.mobile': rx }];
  }
  const [items, total] = await Promise.all([
    Enquiry.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).lean(),
    Enquiry.countDocuments(filter),
  ]);
  const names = actor.role === 'admin' ? await agentNames(items.map((e) => e.assignedAgentId)) : null;
  return ok({ items: items.map((e) => (names ? { ...listRow(e), agentName: names.get(String(e.assignedAgentId)) || null } : listRow(e))), total, page: q.page, pageSize: q.pageSize });
});
