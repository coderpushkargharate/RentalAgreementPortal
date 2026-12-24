import { NextResponse, type NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

// Runs before every page / API request:
//  1. CSRF: state-changing /api requests from a browser must come from our own origin.
//     (Session cookies are also SameSite=Lax.) Cron uses a bearer secret, not cookies.
//  2. Page gating: /account, /agent and /admin pages need a session of the right role.
//     This is a fast first gate only — every API call re-checks the user in the
//     database (status, role, token version) in lib/auth/guard.ts.

const SESSION_COOKIE = 'ra_session';
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

async function roleOf(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const secret = process.env.AUTH_SECRET;
  if (!token || !secret) return null;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ['HS256'] });
    return String(payload.role || '');
  } catch {
    return null;
  }
}

function allowedOrigins(req: NextRequest): Set<string> {
  const set = new Set<string>([req.nextUrl.origin]);
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '');
  if (host) set.add(`${proto}://${host}`);
  for (const v of [process.env.APP_URL, process.env.NEXT_PUBLIC_APP_URL]) {
    if (v) {
      try {
        set.add(new URL(v).origin);
      } catch {
        /* ignore malformed */
      }
    }
  }
  return set;
}

function redirectToLogin(req: NextRequest, loginPath: string) {
  const url = req.nextUrl.clone();
  url.pathname = loginPath;
  url.search = `?next=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith('/api/')) {
    if (MUTATING.has(req.method) && !pathname.startsWith('/api/cron/')) {
      const origin = req.headers.get('origin');
      const site = req.headers.get('sec-fetch-site');
      if (origin ? !allowedOrigins(req).has(origin) : site === 'cross-site') {
        return NextResponse.json({ ok: false, error: { code: 'csrf', message: 'Cross-site request blocked.' } }, { status: 403 });
      }
    }
    return NextResponse.next();
  }

  if (pathname.startsWith('/admin') && pathname !== '/admin/login') {
    if ((await roleOf(req)) !== 'admin') return redirectToLogin(req, '/admin/login');
  } else if (pathname.startsWith('/agent') && !['/agent/login', '/agent/register'].includes(pathname)) {
    if ((await roleOf(req)) !== 'agent') return redirectToLogin(req, '/agent/login');
  } else if (pathname.startsWith('/account')) {
    if ((await roleOf(req)) !== 'customer') return redirectToLogin(req, '/login');
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/api/:path*', '/admin/:path*', '/agent/:path*', '/account/:path*'],
};
