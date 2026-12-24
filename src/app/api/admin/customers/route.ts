import { z } from 'zod';
import { route, ok, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { escapeRegex, normalizeMobile } from '@/lib/validation';
import { User } from '@/models/User';
import { Enquiry } from '@/models/Enquiry';

export const dynamic = 'force-dynamic';

const Q = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'disabled']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});

export const GET = route(async (req) => {
  await requireAdmin(req, 'customers.view');
  const q = parseQuery(req, Q);
  const filter: Record<string, unknown> = { role: 'customer', deletedAt: null };
  if (q.status) filter.status = q.status;
  if (q.q) {
    const m = normalizeMobile(q.q);
    const rx = new RegExp(escapeRegex(q.q), 'i');
    filter.$or = m ? [{ mobile: m }] : [{ name: rx }, { email: rx }, { mobile: rx }];
  }
  const [users, total] = await Promise.all([
    User.find(filter, { name: 1, mobile: 1, email: 1, status: 1, mobileVerified: 1, createdAt: 1, lastLoginAt: 1 })
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.pageSize)
      .limit(q.pageSize)
      .lean(),
    User.countDocuments(filter),
  ]);
  const counts = await Enquiry.aggregate<{ _id: unknown; n: number; completed: number; last: Date }>([
    { $match: { customerId: { $in: users.map((u) => u._id) } } },
    { $group: { _id: '$customerId', n: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } }, last: { $max: '$createdAt' } } },
  ]);
  return ok({
    total,
    page: q.page,
    pageSize: q.pageSize,
    items: users.map((u) => {
      const c = counts.find((x) => String(x._id) === String(u._id));
      return {
        id: String(u._id),
        name: u.name,
        mobile: u.mobile,
        email: u.email,
        status: u.status,
        mobileVerified: u.mobileVerified,
        createdAt: (u as { createdAt?: Date }).createdAt,
        lastLoginAt: u.lastLoginAt,
        enquiries: c?.n || 0,
        completed: c?.completed || 0,
        lastEnquiryAt: c?.last || null,
      };
    }),
  });
});
