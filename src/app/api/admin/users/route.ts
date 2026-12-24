import { z } from 'zod';
import { route, ok, parseJson, conflict } from '@/lib/http';
import { requireAdmin, hashPassword } from '@/lib/auth/guard';
import { email, mobile, name, password } from '@/lib/validation';
import { ADMIN_ROLES } from '@/lib/constants';
import { permissionsFor, PERMISSIONS } from '@/lib/auth/permissions';
import { audit } from '@/lib/audit';
import { User } from '@/models/User';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireAdmin(req, 'users.manage');
  const users = await User.find({ role: 'admin', deletedAt: null }, { name: 1, email: 1, mobile: 1, adminRole: 1, status: 1, lastLoginAt: 1, createdAt: 1 }).sort({ createdAt: 1 }).lean();
  return ok({
    items: users.map((u) => ({ ...u, id: String(u._id), _id: undefined })),
    roles: ADMIN_ROLES.map((r) => ({ role: r, permissions: permissionsFor(r) })),
    allPermissions: PERMISSIONS,
  });
});

const Create = z.object({ name, email, mobile, password, adminRole: z.enum(ADMIN_ROLES) });

export const POST = route(async (req) => {
  const actor = await requireAdmin(req, 'users.manage');
  const body = await parseJson(req, Create);
  if (await User.exists({ role: 'admin', $or: [{ email: body.email }, { mobile: body.mobile }] })) throw conflict('An admin with this email or mobile already exists.');
  const u = await User.create({ role: 'admin', adminRole: body.adminRole, name: body.name, email: body.email, mobile: body.mobile, passwordHash: await hashPassword(body.password) });
  await audit(actor, 'admin_created', 'admin', String(u._id), { email: body.email, adminRole: body.adminRole }, req);
  return ok({ id: String(u._id) }, { status: 201 });
});
