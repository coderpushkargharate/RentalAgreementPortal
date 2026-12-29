import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, badRequest, notFound } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { EXECUTIVE_DOC_KINDS } from '@/lib/constants';
import { uploadOwnedDocument } from '@/lib/documents/service';
import { AgentProfile } from '@/models/AgentProfile';
import { DocumentFile } from '@/models/misc';

// Personnel documents; a new upload replaces the earlier one of the same kind.
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'agents.manage');
  const p = Types.ObjectId.isValid(id) ? await AgentProfile.findById(id, { userId: 1 }).lean() : null;
  if (!p) throw notFound('Executive not found.');
  if (Number(req.headers.get('content-length') || 0) > 26 * 1024 * 1024) throw badRequest('File is too large.');
  const form = await req.formData().catch(() => null);
  const kind = z.enum(EXECUTIVE_DOC_KINDS).parse(form?.get('kind'));
  const file = form?.get('file');
  if (!(file instanceof File)) throw badRequest('Attach a file.');
  const doc = await uploadOwnedDocument(String(p.userId), actor, file, kind, 'personnel');
  await DocumentFile.updateMany({ ownerUserId: p.userId, kind, _id: { $ne: doc.id }, deletedAt: null }, { $set: { deletedAt: new Date() } });
  await audit(actor, 'agent_document_uploaded', 'agent', id, { kind }, req);
  return ok({ id: String(doc.id) }, { status: 201 });
});
