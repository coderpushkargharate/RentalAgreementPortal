// Upload validation by content, not by the client-supplied name or MIME type.

export const ALLOWED_TYPES = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
} as const;
export type AllowedExt = keyof typeof ALLOWED_TYPES;

/** Detect the real file type from its first bytes (magic numbers). */
export function sniffType(buf: Buffer): AllowedExt | null {
  if (buf.length < 12) return null;
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

/** Keep a display name harmless: no paths, control chars or markup. */
export function cleanFileName(name: string, ext: string): string {
  const base = name
    .replace(/^.*[\\/]/, '')
    .replace(/\.[^.]*$/, '')
    .replace(/[^\w\s.()-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${base || 'document'}.${ext}`;
}

export interface ValidatedUpload {
  buf: Buffer;
  ext: AllowedExt;
  mimeType: string;
  name: string;
}

export async function validateUpload(file: File, opts: { maxMb: number; allow?: AllowedExt[] }): Promise<ValidatedUpload> {
  if (!file || typeof file.arrayBuffer !== 'function') throw new UploadError('No file received.');
  if (file.size === 0) throw new UploadError('The file is empty.');
  if (file.size > opts.maxMb * 1024 * 1024) throw new UploadError(`File is too large. Maximum size is ${opts.maxMb} MB.`);
  const buf = Buffer.from(await file.arrayBuffer());
  const ext = sniffType(buf);
  const allow = opts.allow || (Object.keys(ALLOWED_TYPES) as AllowedExt[]);
  if (!ext || !allow.includes(ext)) throw new UploadError(`Unsupported file type. Allowed: ${allow.map((a) => a.toUpperCase()).join(', ')}.`);
  return { buf, ext, mimeType: ALLOWED_TYPES[ext], name: cleanFileName(file.name || 'document', ext) };
}

export class UploadError extends Error {}
