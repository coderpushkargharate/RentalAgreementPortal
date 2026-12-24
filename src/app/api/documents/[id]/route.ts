import { NextResponse } from 'next/server';
import { route, ok } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { readDocument, softDeleteDocument } from '@/lib/documents/service';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

// Authorised download. Files are never served from /public.
export const GET = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req);
  const { doc, buf } = await readDocument(id, actor);
  const inline = req.nextUrl.searchParams.get('download') !== '1';
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': doc.mimeType,
      'Content-Length': String(buf.length),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${doc.originalName.replace(/"/g, '')}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
});

export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req);
  await softDeleteDocument(id, actor);
  if (actor.role === 'admin') await audit(actor, 'document_deleted', 'document', id, undefined, req);
  return ok({ deleted: true });
});
