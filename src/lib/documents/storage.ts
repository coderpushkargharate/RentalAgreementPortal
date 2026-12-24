import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { env } from '../env';

// File storage abstraction. `local` writes outside /public (files are only ever
// served through the authorised /api/documents/[id] route). `s3` works with any
// S3-compatible bucket (AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO).

export interface StoredFile {
  driver: 'local' | 's3';
  key: string;
}

// Runtime-only paths: excluded from build tracing so uploaded files are never
// bundled into a deployment.
function localRoot() {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.storage.localDir);
}

/** Resolve a storage key inside the root; refuses anything that escapes it. */
function localPath(key: string) {
  const root = localRoot();
  const full = path.join(/*turbopackIgnore: true*/ root, safeKey(key));
  if (!full.startsWith(root + path.sep)) throw new Error('Invalid path');
  return full;
}

function safeKey(key: string) {
  if (!/^[a-z0-9/_-]+\.[a-z0-9]{2,5}$/i.test(key) || key.includes('..')) throw new Error('Invalid storage key');
  return key;
}

let s3: import('@aws-sdk/client-s3').S3Client | null = null;
async function s3Client() {
  if (s3) return s3;
  const { S3Client } = await import('@aws-sdk/client-s3');
  const st = env.storage;
  if (!st.s3Bucket || !st.s3AccessKeyId || !st.s3SecretAccessKey) throw new Error('S3 storage is selected but S3_BUCKET / S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY are not set');
  s3 = new S3Client({
    region: st.s3Region,
    endpoint: st.s3Endpoint,
    forcePathStyle: Boolean(st.s3Endpoint),
    credentials: { accessKeyId: st.s3AccessKeyId, secretAccessKey: st.s3SecretAccessKey },
  });
  return s3;
}

export async function putFile(buf: Buffer, ext: string, mimeType: string, folder: string): Promise<StoredFile> {
  const now = new Date();
  const key = safeKey(`${folder}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}.${ext}`);
  if (env.storage.driver === 's3') {
    const { PutObjectCommand } = await import('@aws-sdk/client-s3');
    await (await s3Client()).send(new PutObjectCommand({ Bucket: env.storage.s3Bucket, Key: key, Body: buf, ContentType: mimeType, ServerSideEncryption: env.storage.s3Endpoint ? undefined : 'AES256' }));
    return { driver: 's3', key };
  }
  const full = localPath(key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, buf, { flag: 'wx' });
  return { driver: 'local', key };
}

export async function getFile(f: StoredFile): Promise<Buffer> {
  safeKey(f.key);
  if (f.driver === 's3') {
    const { GetObjectCommand } = await import('@aws-sdk/client-s3');
    const out = await (await s3Client()).send(new GetObjectCommand({ Bucket: env.storage.s3Bucket, Key: f.key }));
    return Buffer.from(await out.Body!.transformToByteArray());
  }
  return fs.readFile(localPath(f.key));
}
