import { timingSafeEqual } from 'node:crypto';
import { connectDb } from '@/lib/db';
import { route, ok, unauthorized } from '@/lib/http';
import { env } from '@/lib/env';
import { sweepAssignments } from '@/lib/assignment/engine';

export const dynamic = 'force-dynamic';

// Call every minute from a scheduler (Vercel Cron, Render cron, GitHub Actions, crontab):
//   Authorization: Bearer <CRON_SECRET>
async function handler(req: Request) {
  const secret = env.cronSecret;
  const got = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!secret || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) throw unauthorized('Invalid cron secret.');
  await connectDb();
  const processed = await sweepAssignments(50);
  return ok({ processed });
}
export const GET = route(handler);
export const POST = route(handler);
