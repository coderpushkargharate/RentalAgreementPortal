import { z } from 'zod';
import { route, ok, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { DOCUMENT_KINDS } from '@/lib/constants';
import { DocumentFile } from '@/models/misc';
import { Enquiry } from '@/models/Enquiry';

export const dynamic = 'force-dynamic';

const Q = z.object({
  kind: z.enum([...DOCUMENT_KINDS, 'agent_photo']).optional(),
  enquiry: z.string().trim().max(30).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});

export const GET = route(async (req) => {
  await requireAdmin(req, 'documents.view');
  const q = parseQuery(req, Q);
  const filter: Record<string, unknown> = { deletedAt: null };
  if (q.kind) filter.kind = q.kind;
  if (q.enquiry) {
    const e = await Enquiry.findOne({ enquiryId: q.enquiry.toUpperCase() }, { _id: 1 }).lean();
    filter.enquiryId = e?._id ?? null;
  }
  const [docs, total] = await Promise.all([
    DocumentFile.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).lean(),
    DocumentFile.countDocuments(filter),
  ]);
  const enqIds = docs.map((d) => d.enquiryId).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const enqs = await Enquiry.find({ _id: { $in: enqIds } }, { enquiryId: 1 }).lean();
  return ok({
    total,
    page: q.page,
    pageSize: q.pageSize,
    items: docs.map((d) => ({
      id: String(d._id),
      kind: d.kind,
      name: d.originalName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      uploadedByRole: d.uploadedByRole,
      createdAt: (d as { createdAt?: Date }).createdAt,
      enquiry: d.enquiryId ? { id: String(d.enquiryId), enquiryId: enqs.find((e) => String(e._id) === String(d.enquiryId))?.enquiryId } : null,
      url: `/api/documents/${d._id}`,
      sha256: d.sha256,
    })),
  });
});
