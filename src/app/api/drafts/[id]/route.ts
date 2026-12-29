import { z } from 'zod';
import { route, ok, parseJson, conflict } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { cleanFields, DraftFieldsSchema } from '@/lib/drafts/fields';
import { draftView, ownDraft } from '@/lib/drafts/service';
import { Draft, DocumentFile } from '@/models/misc';

export const dynamic = 'force-dynamic';

export const GET = route<{ id: string }>(async (req, { id }) => ok(await draftView(await ownDraft(id, await requireUser(req)))));

export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req);
  const { fields } = await parseJson(req, z.object({ fields: DraftFieldsSchema }));
  const d = await ownDraft(id, actor);
  // Once booked, the agreement itself is edited, not the draft.
  const u = await Draft.findOneAndUpdate({ _id: d._id, enquiryId: null, deletedAt: null }, { $set: { fields: cleanFields(fields) } }, { new: true }).lean();
  if (!u) throw conflict('This draft is already part of a booking.');
  return ok(await draftView(u));
});

export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req);
  const d = await ownDraft(id, actor);
  const r = await Draft.updateOne({ _id: d._id, enquiryId: null }, { $set: { deletedAt: new Date() } });
  if (!r.matchedCount) throw conflict('This draft is already part of a booking.');
  if (d.documentId) await DocumentFile.updateOne({ _id: d.documentId, enquiryId: null }, { $set: { deletedAt: new Date() } });
  return ok({ deleted: true });
});
