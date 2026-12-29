import { z } from 'zod';
import { route, ok, badRequest, ApiError } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { rateLimit } from '@/lib/rate-limit';
import { uploadOwnedDocument } from '@/lib/documents/service';
import { cleanFields, DraftFieldsSchema, type DraftFields } from '@/lib/drafts/fields';
import { extractDraft } from '@/lib/drafts/extract';
import { draftView } from '@/lib/drafts/service';
import { env } from '@/lib/env';
import { Draft } from '@/models/misc';

export const dynamic = 'force-dynamic';
export const maxDuration = 120; // reading a scanned agreement can take a while

export const GET = route(async (req) => {
  const actor = await requireUser(req);
  const rows = await Draft.find({ userId: actor.id, deletedAt: null }).sort({ createdAt: -1 }).limit(50).lean();
  return ok(await Promise.all(rows.map(draftView)));
});

const Body = z.object({ source: z.enum(['image', 'voice', 'manual']), fields: DraftFieldsSchema.default({}), transcript: z.string().trim().max(5000).optional(), read: z.boolean().default(false) });

// multipart: `data` JSON + optional `file`. With read=true the file is sent to the
// AI service, which the uploader has been told about on screen.
export const POST = route(async (req) => {
  const actor = await requireUser(req);
  await rateLimit('draft', actor.id, 30, 3600);
  if (Number(req.headers.get('content-length') || 0) > 26 * 1024 * 1024) throw badRequest('File is too large.');
  const form = await req.formData().catch(() => null);
  if (!form) throw badRequest('Send the draft as multipart/form-data.');
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get('data') || '{}'));
  } catch {
    throw badRequest('Invalid form data.');
  }
  const body = Body.parse(raw);
  const file = form.get('file');
  const stored = file instanceof File && file.size > 0 ? await uploadOwnedDocument(actor.id, actor, file, 'other', 'drafts') : null;
  if (body.source === 'image' && !stored) throw badRequest('Attach an image or PDF.');

  let fields = cleanFields(body.fields) as DraftFields;
  let message: string | undefined;
  if (stored && body.read && env.anthropicKey) {
    try {
      fields = { ...(await extractDraft({ kind: 'file', buf: stored.buf, mimeType: stored.mimeType })), ...fields };
    } catch (e) {
      // The paper is saved either way; the person types what could not be read.
      if (!(e instanceof ApiError)) throw e;
      message = e.message;
    }
  }
  const d = await Draft.create({ userId: actor.id, role: actor.role, source: body.source, fields, transcript: body.transcript, documentId: stored?.id });
  return ok({ draft: await draftView(d.toObject()), message }, { status: 201 });
});
