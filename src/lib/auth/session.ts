import { SignJWT, jwtVerify } from 'jose';
import type { NextRequest, NextResponse } from 'next/server';
import type { AdminRole, Role } from '../constants';

// Stateless signed session (HS256 JWT) in an httpOnly, SameSite=Lax cookie.
// The token carries the user's tokenVersion; requireUser() compares it with the
// database on every API call, so disabling a user or changing a password ends
// their existing sessions immediately.

export const SESSION_COOKIE = 'ra_session';
const MAX_AGE: Record<Role, number> = {
  customer: 60 * 60 * 24 * 30,
  agent: 60 * 60 * 24 * 14,
  admin: 60 * 60 * 12,
};

export interface SessionClaims {
  sub: string;
  role: Role;
  adminRole?: AdminRole;
  name: string;
  tv: number;
}

function key(): Uint8Array {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error('AUTH_SECRET must be set to a random string of at least 32 characters.');
  return new TextEncoder().encode(s);
}

export async function signSession(c: SessionClaims): Promise<{ token: string; maxAge: number }> {
  const maxAge = MAX_AGE[c.role];
  const token = await new SignJWT({ role: c.role, adminRole: c.adminRole, name: c.name, tv: c.tv })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(c.sub)
    .setIssuedAt()
    .setExpirationTime(`${maxAge}s`)
    .sign(key());
  return { token, maxAge };
}

export async function verifySession(token: string | undefined | null): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] });
    if (!payload.sub || !['customer', 'agent', 'admin'].includes(String(payload.role))) return null;
    return {
      sub: String(payload.sub),
      role: payload.role as Role,
      adminRole: (payload.adminRole as AdminRole) || undefined,
      name: String(payload.name || ''),
      tv: Number(payload.tv || 0),
    };
  } catch {
    return null;
  }
}

function secureCookie(): boolean {
  const o = process.env.COOKIE_SECURE;
  if (o) return o === 'true';
  const app = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '';
  return process.env.NODE_ENV === 'production' && app.startsWith('https://');
}

export function setSessionCookie(res: NextResponse, token: string, maxAge: number) {
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: secureCookie(), sameSite: 'lax', path: '/', maxAge });
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, '', { httpOnly: true, secure: secureCookie(), sameSite: 'lax', path: '/', maxAge: 0 });
}

export function sessionTokenFrom(req: NextRequest): string | undefined {
  return req.cookies.get(SESSION_COOKIE)?.value;
}
