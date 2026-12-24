// Local development WITHOUT installing MongoDB: starts a throwaway MongoDB
// (mongodb-memory-server, data persisted in ./.mongodb-data), seeds base data,
// and runs `next dev` against it.
//
//   npm run dev:memory
//
// Optional: set ADMIN_SEED_* in .env.local to auto-create your admin, and
// DEMO_SEED_PASSWORD to auto-create clearly-labelled demo agents/customer.
// For anything beyond local testing use a real MONGODB_URI with `npm run dev`.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { MongoMemoryServer } from 'mongodb-memory-server';

const fileEnv = existsSync('.env.local')
  ? Object.fromEntries(
      readFileSync('.env.local', 'utf8')
        .split(/\r?\n/)
        .filter((l) => /^\s*[A-Z0-9_]+\s*=/.test(l))
        .map((l) => {
          const i = l.indexOf('=');
          return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^['"]|['"]$/g, '')];
        }),
    )
  : {};
const has = (k) => Boolean(process.env[k] || fileEnv[k]);

mkdirSync('.mongodb-data', { recursive: true });
const mongo = await MongoMemoryServer.create({ instance: { dbPath: '.mongodb-data', storageEngine: 'wiredTiger' } });
const uri = mongo.getUri();
const env = { ...process.env, MONGODB_URI: uri };
if (!has('AUTH_SECRET')) {
  env.AUTH_SECRET = randomBytes(32).toString('hex');
  console.log('ℹ AUTH_SECRET not set — using a temporary one for this run (sessions end when you stop the server).');
}
console.log(`✓ In-memory MongoDB at ${uri} (data in ./.mongodb-data)`);

const node = (script, extra = []) =>
  new Promise((resolve) => {
    const p = spawn(process.execPath, ['--env-file-if-exists=.env.local', '--import', 'tsx', script, ...extra], { stdio: 'inherit', env });
    p.on('exit', (code) => resolve(code));
  });

await node('scripts/seed-base.ts');
if (has('ADMIN_SEED_EMAIL') && has('ADMIN_SEED_PASSWORD')) await node('scripts/seed-admin.ts');
else console.log('ℹ No ADMIN_SEED_* values — create your admin with `npm run seed:admin` (see README).');
if (has('DEMO_SEED_PASSWORD')) await node('scripts/seed-demo.ts');

const next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev'], { stdio: 'inherit', env });
const stop = async () => {
  next.kill();
  await mongo.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
next.on('exit', async (code) => {
  await mongo.stop();
  process.exit(code ?? 0);
});
