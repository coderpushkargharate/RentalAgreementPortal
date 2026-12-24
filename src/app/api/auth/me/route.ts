import { z } from 'zod';
import { route, ok, parseJson } from '@/lib/http';
import { getActor, requireUser } from '@/lib/auth/guard';
import { permissionsFor } from '@/lib/auth/permissions';
import { optionalEmail } from '@/lib/validation';
import { User } from '@/models/User';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  const actor = await getActor(req);
  if (!actor) return ok(null);
  const user = await User.findById(actor.id, { name: 1, mobile: 1, email: 1, address: 1, mobileVerified: 1, createdAt: 1 }).lean();
  return ok({ ...actor, ...user, _id: undefined, id: actor.id, permissions: permissionsFor(actor.adminRole) });
});

const Patch = z.object({ name: z.string().trim().min(2).max(120).optional(), email: optionalEmail, address: z.string().trim().max(500).optional() });

// Signed-in users update their own basic contact details.
export const PATCH = route(async (req) => {
  const actor = await requireUser(req);
  const body = await parseJson(req, Patch);
  const set: Record<string, unknown> = {};
  if (body.name) set.name = body.name;
  if (body.email !== undefined) set.email = body.email;
  if (body.address !== undefined) set.address = body.address;
  await User.updateOne({ _id: actor.id }, { $set: set });
  return ok({ updated: true });
});
