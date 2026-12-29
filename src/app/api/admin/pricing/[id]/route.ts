import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, parseJson, notFound } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { ServicePricing } from '@/models/misc';

const Patch = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  price: z.coerce.number().min(0).max(1_000_000).optional(),
  mrp: z.coerce.number().min(0).max(1_000_000).optional(),
  priceNote: z.string().trim().max(200).optional(),
  active: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(1000).optional(),
});

// Price changes apply to new enquiries only: each enquiry stores its own price snapshot.
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'pricing.manage');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  const body = await parseJson(req, Patch);
  const r = await ServicePricing.updateOne({ _id: id }, { $set: body });
  if (!r.matchedCount) throw notFound();
  await audit(actor, 'pricing_updated', 'pricing', id, body, req);
  return ok({ updated: true });
});

// Services are deactivated, never hard-deleted (old enquiries reference their codes).
export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'pricing.manage');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  await ServicePricing.updateOne({ _id: id }, { $set: { active: false } });
  await audit(actor, 'pricing_deactivated', 'pricing', id, undefined, req);
  return ok({ deactivated: true });
});
