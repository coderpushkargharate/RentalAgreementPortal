import mongoose from 'mongoose';
import { env } from './env';

// One pooled Mongoose connection per server process (survives Next.js hot reload).
declare global {
  var __raMongoose: { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null } | undefined;
}

const cache = global.__raMongoose || (global.__raMongoose = { conn: null, promise: null });

mongoose.set('strictQuery', true);

export async function connectDb(): Promise<typeof mongoose> {
  if (cache.conn && mongoose.connection.readyState === 1) return cache.conn;
  const uri = env.mongoUri;
  if (!uri) throw new Error('MONGODB_URI is not set. See docs/ENV-SETUP-GUIDE.md.');
  if (!cache.promise) {
    cache.promise = mongoose
      .connect(uri, {
        dbName: env.mongoDb,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 8000,
        autoIndex: true,
      })
      .catch((e) => {
        cache.promise = null;
        throw e;
      });
  }
  cache.conn = await cache.promise;
  return cache.conn;
}

export async function disconnectDb() {
  if (cache.conn) await mongoose.disconnect();
  cache.conn = null;
  cache.promise = null;
}
