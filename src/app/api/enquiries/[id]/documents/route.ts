import { z } from 'zod';
import { route, ok, badRequest } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { rateLimit } from '@/lib/rate-limit';
import { uploadEnquiryDocument } from '@/lib/documents/service';
import { DOCUMENT_KINDS } from '@/lib/constants';

const Fields = z.object({ kind: z.enum(DOCUMENT_KINDS), note: z.string().trim().max(300).optional() });

export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req);
  await rateLimit('upload', actor.id, 40, 3600);
  const len = Number(req.headers.get('content-length') || 0);
  if (len > 26 * 1024 * 1024) throw badRequest('File is too large.');
  const form = await req.formData().catch(() => null);
  if (!form) throw badRequest('Send the file as multipart/form-data.');
  const f = Fields.parse({ kind: form.get('kind'), note: form.get('note') || undefined });
  const file = form.get('file');
  if (!(file instanceof File)) throw badRequest('Attach a file.');
  return ok(await uploadEnquiryDocument(id, actor, file, f.kind, f.note), { status: 201 });
});
