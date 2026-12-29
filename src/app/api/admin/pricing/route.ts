import { z } from 'zod';
import { route, ok, parseJson, conflict } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { ServicePricing } from '@/models/misc';

export const dynamic = 'force-dynamic';

const PricingInput = z.object({
  code: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{2,40}$/, 'Use 2–40 lowercase letters, digits or _'),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().default(''),
  price: z.coerce.number().min(0).max(1_000_000),
  mrp: z.coerce.number().min(0).max(1_000_000).optional(),
  priceNote: z.string().trim().max(200).optional().default(''),
  active: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});

export const GET = route(async (req) => {
  await requireAdmin(req, 'pricing.manage');
  const items = await ServicePricing.find({}).sort({ sortOrder: 1, createdAt: 1 }).lean();
  return ok(items.map((p) => ({ ...p, id: String(p._id), _id: undefined })));
});

export const POST = route(async (req) => {
  const actor = await requireAdmin(req, 'pricing.manage');
  const body = await parseJson(req, PricingInput);
  if (await ServicePricing.exists({ code: body.code })) throw conflict('A service with this code already exists.');
  const p = await ServicePricing.create(body);
  await audit(actor, 'pricing_created', 'pricing', String(p._id), body, req);
  return ok({ id: String(p._id) }, { status: 201 });
});
