import { z } from 'zod';
import { route, ok, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { findRenewals, renewalCounts } from '@/lib/enquiry/renewals';

export const dynamic = 'force-dynamic';

const Q = z.object({ window: z.enum(['7', '15', '30', '90', 'expired']).default('30') });

export const GET = route(async (req) => {
  await requireAdmin(req, 'enquiries.view');
  const { window } = parseQuery(req, Q);
  const [items, counts] = await Promise.all([window === 'expired' ? findRenewals(-30, -1) : findRenewals(0, Number(window)), renewalCounts()]);
  return ok({
    counts,
    items: items.map((e) => ({
      id: String(e._id),
      enquiryId: e.enquiryId,
      customerName: e.customer.name,
      customerMobile: e.customer.mobile,
      locality: [e.property.area, e.property.city].filter(Boolean).join(', '),
      monthlyRent: e.terms.monthlyRent,
      startDate: e.terms.startDate,
      endDate: e.endDate,
      remindedAt: e.renewalReminderAt || null,
    })),
  });
});
