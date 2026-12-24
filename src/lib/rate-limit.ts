import { createHash } from 'node:crypto';
import { connectDb } from './db';
import { tooMany } from './http';
import { RateLimit } from '@/models/misc';

// Fixed-window rate limiter. The count lives in MongoDB (atomic $inc + TTL), so
// limits hold across serverless instances and restarts; an in-memory window is
// checked first (free) and is the fallback if the database is unreachable.

type Win = { count: number; resetAt: number };
const g = globalThis as unknown as { __raLimits?: Map<string, Win> };
const mem: Map<string, Win> = g.__raLimits || (g.__raLimits = new Map());

function memHit(key: string, max: number, windowSec: number): number {
  const now = Date.now();
  if (mem.size > 20_000) for (const [k, w] of mem) if (w.resetAt <= now) mem.delete(k);
  let w = mem.get(key);
  if (!w || w.resetAt <= now) {
    w = { count: 0, resetAt: now + windowSec * 1000 };
    mem.set(key, w);
  }
  w.count += 1;
  return w.count > max ? Math.ceil((w.resetAt - now) / 1000) : 0;
}

/**
 * Count one hit for `bucket:identity`. Throws a 429 ApiError when over the limit.
 * `identity` is hashed so raw phone numbers / IPs are not stored.
 */
export async function rateLimit(bucket: string, identity: string, max: number, windowSec: number): Promise<void> {
  const id = createHash('sha256').update(identity).digest('hex').slice(0, 32);
  const key = `${bucket}:${id}`;
  const memWait = memHit(key, max * 2, windowSec); // generous local brake
  if (memWait) throw tooMany(memWait);
  try {
    await connectDb();
    const now = new Date();
    const windowStart = Math.floor(now.getTime() / (windowSec * 1000));
    const docKey = `${key}:${windowStart}`;
    const expiresAt = new Date((windowStart + 1) * windowSec * 1000);
    const doc = await RateLimit.findOneAndUpdate(
      { key: docKey },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, new: true },
    ).lean();
    if (doc && doc.count > max) throw tooMany(Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000)));
  } catch (e) {
    if ((e as { code?: string })?.code === 'rate_limited') throw e;
    // database problem: the in-memory window above already applied
  }
}

export function resetMemoryLimits() {
  mem.clear();
}
