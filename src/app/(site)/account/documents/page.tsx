'use client';

import Link from 'next/link';
import { Download, FileText } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { DOCUMENT_KIND_LABELS, type DocumentKind } from '@/lib/constants';
import { bytes, date } from '@/lib/format';
import { EmptyState, ErrorState, PageHeader, PageSkeleton } from '@/components/ui';

type Doc = { id: string; kind: DocumentKind; name: string; sizeBytes: number; createdAt: string; url: string; bookingId: string; enquiryId: string };

export default function DocumentsPage() {
  const { data, error, reload } = useApi<Doc[]>('/api/account/documents');
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  return (
    <>
      <PageHeader title="Documents" subtitle="Agreements and papers from all your bookings." />
      <div className="card">
        {data.length ? (
          <ul className="divide-y divide-slate-100">
            {data.map((d) => (
              <li key={d.id} className="flex items-center gap-3 p-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><FileText className="size-5" /></span>
                <div className="min-w-0 flex-1"><p className="truncate font-semibold text-slate-900">{DOCUMENT_KIND_LABELS[d.kind] || d.kind}</p><p className="truncate text-sm text-slate-600"><Link href={`/account/enquiries/${d.bookingId}`} className="font-semibold text-brand-700 hover:underline">{d.enquiryId}</Link> · {date(d.createdAt)} · {bytes(d.sizeBytes)}</p></div>
                <a href={d.url} target="_blank" rel="noreferrer" className="rounded-lg p-2.5 text-brand-700 hover:bg-brand-50" aria-label={`Open ${d.name}`}><Download className="size-5" /></a>
              </li>
            ))}
          </ul>
        ) : <EmptyState title="No documents yet" body="Papers you upload and your agreements appear here." />}
      </div>
    </>
  );
}
