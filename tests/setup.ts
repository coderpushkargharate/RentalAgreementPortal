import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll } from 'vitest';
import mongoose from 'mongoose';

// Each test file: fresh database, test secrets, temp upload folder, no provider credentials.
process.env.AUTH_SECRET = 'test-secret-'.padEnd(48, 'x');
process.env.MONGODB_URI = process.env.TEST_MONGO_URI;
process.env.MONGODB_DB = `ra_test_${randomUUID().slice(0, 8)}`;
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_DIR = path.join(os.tmpdir(), `ra-test-uploads-${randomUUID().slice(0, 8)}`);
for (const k of ['GOOGLE_MAPS_SERVER_KEY', 'WHATSAPP_ACCESS_TOKEN', 'SMS_PROVIDER', 'SMTP_HOST', 'OTP_CHANNEL']) delete process.env[k];

beforeAll(async () => {
  const { connectDb } = await import('@/lib/db');
  if (process.env.MONGODB_URI) {
    await connectDb();
    await mongoose.connection.db!.dropDatabase();
    // Build indexes (2dsphere, unique) before tests rely on them.
    await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  }
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.db!.dropDatabase();
    const { disconnectDb } = await import('@/lib/db');
    await disconnectDb();
  }
});
