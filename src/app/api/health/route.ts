import mongoose from 'mongoose';
import { connectDb } from '@/lib/db';
import { ok, route } from '@/lib/http';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  let db = 'down';
  try {
    await connectDb();
    await mongoose.connection.db!.admin().ping();
    db = 'up';
  } catch {
    db = 'down';
  }
  return ok({ status: db === 'up' ? 'ok' : 'degraded', db, time: new Date().toISOString() }, { status: db === 'up' ? 200 : 503 });
});
