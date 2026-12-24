import { NextResponse } from 'next/server';
import { z } from 'zod';
import { route, parseJson, ApiError } from '@/lib/http';
import { requireUser, checkPassword, hashPassword } from '@/lib/auth/guard';
import { password } from '@/lib/validation';
import { rateLimit } from '@/lib/rate-limit';
import { signSession, setSessionCookie } from '@/lib/auth/session';
import { audit } from '@/lib/audit';
import { User } from '@/models/User';

const Body = z.object({ currentPassword: z.string().min(1), newPassword: password });

// Change password: bumps tokenVersion (signs out other sessions) and re-issues this one.
export const POST = route(async (req) => {
  const actor = await requireUser(req);
  await rateLimit('pwd', actor.id, 5, 3600);
  const body = await parseJson(req, Body);
  const user = await User.findById(actor.id).select('+passwordHash');
  if (!user || !(await checkPassword(body.currentPassword, user.passwordHash))) throw new ApiError(400, 'invalid_password', 'Current password is incorrect.');
  user.passwordHash = await hashPassword(body.newPassword);
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  await audit(actor, 'password_changed', 'user', actor.id, undefined, req);
  const { token, maxAge } = await signSession({ sub: actor.id, role: actor.role, adminRole: actor.adminRole, name: actor.name, tv: user.tokenVersion });
  const res = NextResponse.json({ ok: true, data: { changed: true } });
  setSessionCookie(res, token, maxAge);
  return res;
});
