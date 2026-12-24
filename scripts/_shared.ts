// Shared helpers for command-line scripts (run with tsx; see package.json).
import { connectDb, disconnectDb } from '../src/lib/db';

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : '';
}
export const flag = (name: string) => process.argv.includes(`--${name}`);

export async function run(name: string, fn: () => Promise<void>) {
  if (!process.env.MONGODB_URI) {
    console.error(`[${name}] MONGODB_URI is not set. Add it to .env.local (see .env.example) or the environment.`);
    process.exit(1);
  }
  try {
    await connectDb();
    await fn();
    await disconnectDb();
    process.exit(0);
  } catch (e) {
    console.error(`[${name}] failed:`, (e as Error).message);
    await disconnectDb().catch(() => null);
    process.exit(1);
  }
}
