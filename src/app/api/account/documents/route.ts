import { route, ok } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { isBackOfficeKind } from '@/lib/constants';
import { Enquiry } from '@/models/Enquiry';
import { DocumentFile } from '@/models/misc';

export const dynamic = 'force-dynamic';

// Every document across the customer's bookings. Registered papers appear only
// after the back office has sent them, as on the booking page.
export const GET = route(async (req) => {
  const actor = await requireUser(req, ['customer']);
  const mine = await Enquiry.find({ customerId: actor.id }, { enquiryId: 1, 'delivery.sentAt': 1 }).sort({ createdAt: -1 }).limit(200).lean();
  const docs = await DocumentFile.find({ enquiryId: { $in: mine.map((e) => e._id) }, deletedAt: null }).sort({ createdAt: -1 }).limit(500).lean();
  return ok(
    docs.flatMap((d) => {
      const e = mine.find((x) => String(x._id) === String(d.enquiryId))!;
      if (isBackOfficeKind(d.kind) && !e.delivery?.sentAt) return [];
      return [{ id: String(d._id), kind: d.kind, name: d.originalName, mimeType: d.mimeType, sizeBytes: d.sizeBytes, createdAt: (d as unknown as { createdAt: Date }).createdAt, url: `/api/documents/${d._id}`, bookingId: String(e._id), enquiryId: e.enquiryId }];
    }),
  );
});
