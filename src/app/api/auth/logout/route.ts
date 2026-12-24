import { NextResponse } from 'next/server';
import { route } from '@/lib/http';
import { clearSessionCookie } from '@/lib/auth/session';

export const POST = route(async () => {
  const res = NextResponse.json({ ok: true, data: null });
  clearSessionCookie(res);
  return res;
});
