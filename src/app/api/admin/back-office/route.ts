import { z } from 'zod';
import { route, ok, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { agentNames } from '@/lib/agents';
import { BACK_OFFICE_STAGES } from '@/lib/constants';
import { QUEUE_FILTER, stageFilter, stageOf } from '@/lib/enquiry/back-office';
import { escapeRegex, normalizeMobile } from '@/lib/validation';
import { Enquiry } from '@/models/Enquiry';

export const dynamic = 'force-dynamic';

const Q = z.object({
  stage: z.enum(BACK_OFFICE_STAGES).optional(),
  q: z.string().trim().max(100).optional(),
  due: z.enum(['1']).optional(), // follow-ups due today or earlier
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
});

export const GET = route(async (req) => {
  await requireAdmin(req, 'backoffice.manage');
  const q = parseQuery(req, Q);
  const and: Record<string, unknown>[] = [QUEUE_FILTER];
  if (q.stage) and.push(stageFilter(q.stage));
  if (q.due) and.push({ 'delivery.sentAt': null, 'backOffice.nextFollowUpAt': { $ne: null, $lte: new Date() } });
  if (q.q) {
    const m = normalizeMobile(q.q);
    const rx = new RegExp(escapeRegex(q.q), 'i');
    and.push({ $or: m ? [{ 'customer.mobile': m }] : [{ enquiryId: rx }, { 'customer.name': rx }, { 'owner.name': rx }, { 'tenant.name': rx }, { 'backOffice.grn': rx }] });
  }
  const filter = { $and: and };
  const [items, total, counts] = await Promise.all([
    Enquiry.find(filter).sort({ 'backOffice.updatedAt': -1, _id: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).lean(),
    Enquiry.countDocuments(filter),
    Promise.all(BACK_OFFICE_STAGES.map((s) => Enquiry.countDocuments({ $and: [QUEUE_FILTER, stageFilter(s)] }))),
  ]);
  const names = await agentNames(items.map((e) => e.assignedAgentId));
  return ok({
    counts: { all: counts.reduce((a, b) => a + b, 0), ...Object.fromEntries(BACK_OFFICE_STAGES.map((s, i) => [s, counts[i]])) },
    total,
    page: q.page,
    pageSize: q.pageSize,
    items: items.map((e) => ({
      id: String(e._id),
      enquiryId: e.enquiryId,
      ownerName: e.owner?.name || '',
      tenantName: e.tenant?.name || '',
      customerName: e.customer.name,
      rent: e.terms.monthlyRent,
      months: e.terms.durationMonths,
      stage: stageOf(e),
      executive: names.get(String(e.assignedAgentId)) || null,
      openQuery: Boolean(e.backOffice?.queries?.some((x) => !x.resolvedAt)),
      nextFollowUpAt: e.backOffice?.nextFollowUpAt || null,
      updatedAt: e.backOffice?.updatedAt || e.updatedAt,
    })),
  });
});
