import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, parseJson, notFound, conflict } from '@/lib/http';
import { requireAdmin, hashPassword } from '@/lib/auth/guard';
import { password } from '@/lib/validation';
import { ADMIN_ROLES } from '@/lib/constants';
import { audit } from '@/lib/audit';
import { User } from '@/models/User';

const Patch = z.object({
  adminRole: z.enum(ADMIN_ROLES).optional(),
  status: z.enum(['active', 'disabled']).optional(),
  newPassword: password.optional(),
});

export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'users.manage');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  const body = await parseJson(req, Patch);
  const u = await User.findOne({ _id: id, role: 'admin', deletedAt: null });
  if (!u) throw notFound('Admin user not found.');
  if (id === actor.id && (body.status === 'disabled' || (body.adminRole && body.adminRole !== 'super_admin'))) throw conflict('You cannot disable or demote your own account.');
  // Never remove the last active super admin.
  if ((body.status === 'disabled' || (body.adminRole && body.adminRole !== 'super_admin')) && u.adminRole === 'super_admin') {
    const others = await User.countDocuments({ role: 'admin', adminRole: 'super_admin', status: 'active', deletedAt: null, _id: { $ne: u._id } });
    if (!others) throw conflict('At least one active super admin is required.');
  }
  if (body.adminRole) u.adminRole = body.adminRole;
  if (body.status) u.status = body.status;
  if (body.newPassword) u.passwordHash = await hashPassword(body.newPassword);
  if (body.status === 'disabled' || body.newPassword || body.adminRole) u.tokenVersion = (u.tokenVersion || 0) + 1; // end their sessions
  await u.save();
  await audit(actor, 'admin_updated', 'admin', id, { adminRole: body.adminRole, status: body.status, passwordReset: Boolean(body.newPassword) }, req);
  return ok({ updated: true });
});
