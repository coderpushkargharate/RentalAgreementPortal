import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, parseJson, notFound } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { listRow } from '@/lib/enquiry/views';
import { User } from '@/models/User';
import { Enquiry } from '@/models/Enquiry';

export const dynamic = 'force-dynamic';

export const GET = route<{ id: string }>(async (req, { id }) => {
  await requireAdmin(req, 'customers.view');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  const u = await User.findOne({ _id: id, role: 'customer' }, { name: 1, mobile: 1, email: 1, address: 1, status: 1, mobileVerified: 1, createdAt: 1, lastLoginAt: 1 }).lean();
  if (!u) throw notFound('Customer not found.');
  const enquiries = await Enquiry.find({ customerId: u._id }).sort({ createdAt: -1 }).limit(100).lean();
  return ok({ ...u, id: String(u._id), _id: undefined, enquiries: enquiries.map(listRow) });
});

const Patch = z.object({ status: z.enum(['active', 'disabled']) });

export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'customers.manage');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  const body = await parseJson(req, Patch);
  const r = await User.updateOne({ _id: id, role: 'customer' }, { $set: { status: body.status }, ...(body.status === 'disabled' ? { $inc: { tokenVersion: 1 } } : {}) });
  if (!r.matchedCount) throw notFound('Customer not found.');
  await audit(actor, `customer_${body.status}`, 'customer', id, undefined, req);
  return ok({ status: body.status });
});
