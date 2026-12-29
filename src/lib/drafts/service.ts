import { Types } from 'mongoose';
import { Draft, DocumentFile } from '@/models/misc';
import type { Actor } from '../auth/guard';
import { notFound } from '../http';

/** A person's own draft; anything else is "not found". */
export async function ownDraft(id: string, actor: Actor) {
  if (!Types.ObjectId.isValid(id)) throw notFound('Draft not found.');
  const d = await Draft.findOne({ _id: id, userId: actor.id, deletedAt: null }).lean();
  if (!d) throw notFound('Draft not found.');
  return d;
}

type DraftLike = { _id: Types.ObjectId; source: string; fields?: unknown; transcript?: string | null; documentId?: Types.ObjectId | null; enquiryId?: Types.ObjectId | null };

export async function draftView(d: DraftLike) {
  const doc = d.documentId ? await DocumentFile.findOne({ _id: d.documentId, deletedAt: null }, { originalName: 1 }).lean() : null;
  const at = d as unknown as { createdAt: Date; updatedAt: Date };
  return {
    id: String(d._id),
    source: d.source,
    fields: (d.fields || {}) as Record<string, unknown>,
    transcript: d.transcript || undefined,
    document: doc ? { id: String(doc._id), name: doc.originalName } : null,
    enquiryId: d.enquiryId ? String(d.enquiryId) : null,
    createdAt: at.createdAt,
    updatedAt: at.updatedAt,
  };
}
