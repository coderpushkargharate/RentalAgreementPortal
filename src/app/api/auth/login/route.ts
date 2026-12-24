import { NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDb } from '@/lib/db';
import { route, parseJson, ApiError, clientIp } from '@/lib/http';
import { normalizeMobile } from '@/lib/validation';
import { rateLimit } from '@/lib/rate-limit';
import { randomUUID } from 'node:crypto';
import { checkPassword, hashPassword } from '@/lib/auth/guard';
import { signSession, setSessionCookie } from '@/lib/auth/session';
import { audit } from '@/lib/audit';
import { User } from '@/models/User';
import type { AdminRole } from '@/lib/constants';

const Body = z.object({
  portal: z.enum(['customer', 'agent', 'admin']),
  identifier: z.string().trim().min(3).max(200),
  password: z.string().min(1).max(128),
});

// A real bcrypt hash is compared when the account does not exist, so response
// time does not reveal which mobiles / emails are registered.
let dummyHash: string | null = null;
const dummy = async () => (dummyHash ||= await hashPassword(randomUUID()));

export const POST = route(async (req) => {
  const body = await parseJson(req, Body);
  const ident = body.identifier.includes('@') ? body.identifier.toLowerCase() : normalizeMobile(body.identifier) || body.identifier;
  await rateLimit('login-id', `${body.portal}:${ident}`, 8, 15 * 60);
  await rateLimit('login-ip', clientIp(req), 40, 15 * 60);
  await connectDb();
  const query = ident.includes('@') ? { role: body.portal, email: ident } : { role: body.portal, mobile: ident };
  const user = await User.findOne({ ...query, deletedAt: null }).select('+passwordHash');
  const valid = await checkPassword(body.password, user?.passwordHash || (await dummy()));
  if (!user || !valid) {
    if (body.portal !== 'customer') await audit(null, 'login_failed', 'user', undefined, { portal: body.portal }, req);
    throw new ApiError(401, 'invalid_credentials', 'Incorrect mobile/email or password.');
  }
  if (user.status !== 'active') throw new ApiError(403, 'disabled', 'This account is disabled. Please contact support.');
  user.lastLoginAt = new Date();
  await user.save();
  const { token, maxAge } = await signSession({
    sub: String(user._id),
    role: user.role as 'customer' | 'agent' | 'admin',
    adminRole: (user.adminRole as AdminRole) || undefined,
    name: user.name,
    tv: user.tokenVersion || 0,
  });
  if (user.role !== 'customer') await audit({ id: String(user._id), role: user.role, name: user.name }, 'login', 'user', String(user._id), undefined, req);
  const res = NextResponse.json({ ok: true, data: { id: String(user._id), name: user.name, role: user.role } });
  setSessionCookie(res, token, maxAge);
  return res;
});
