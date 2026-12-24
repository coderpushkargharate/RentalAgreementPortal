import 'server-only';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, verifySession, type SessionClaims } from './session';

/** Session claims for server components (signature check only; APIs re-check the DB). */
export async function serverSession(): Promise<SessionClaims | null> {
  const jar = await cookies();
  return verifySession(jar.get(SESSION_COOKIE)?.value);
}
