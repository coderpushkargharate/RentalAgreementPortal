'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { DOCUMENT_KINDS, DOCUMENT_KIND_LABELS, type DocumentKind } from '@/lib/constants';
import { bytes, relative } from '@/lib/format';
import { useFilters } from '@/components/admin/useFilters';
import { EmptyState, ErrorState, PageHeader, Pagination, Skeleton } from '@/components/ui';

type Doc = { id: string; kind: string; name: string; mimeType: string; sizeBytes: number; uploadedByRole?: string; createdAt: string; enquiry: { id: string; enquiryId?: string } | null; url: string; sha256?: string };
const KEYS = ['kind', 'enquiry'] as const;

function DocsInner() {
  const { values, page, set, query } = useFilters(KEYS);
  const { data, error, loading, reload } = useApi<{ items: Doc[]; total: number; pageSize: number }>(`/api/admin/documents?${query}`);
  return (
    <>
      <PageHeader title="Documents" subtitle="All uploaded and generated files. Every download is permission-checked and files are never publicly addressable." />
      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2">
        <select className="input" value={values.kind} onChange={(e) => set({ kind: e.target.value })} aria-label="Document type">
          <option value="">All types</option>
          {DOCUMENT_KINDS.map((k) => <option key={k} value={k}>{DOCUMENT_KIND_LABELS[k]}</option>)}
          <option value="agent_photo">Agent photo</option>
        </select>
        <input className="input" placeholder="Enquiry ID e.g. RA261218-0001" value={values.enquiry} onChange={(e) => set({ enquiry: e.target.value.trim() })} aria-label="Enquiry ID" />
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data?.items.length ? (
          <EmptyState title="No documents" />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Type</th><th>File</th><th>Enquiry</th><th>Uploaded by</th><th>When</th><th /></tr></thead>
              <tbody>
                {data.items.map((d) => (
                  <tr key={d.id}>
                    <td className="font-medium">{DOCUMENT_KIND_LABELS[d.kind as DocumentKind] || 'Agent photo'}</td>
                    <td><span className="block max-w-56 truncate">{d.name}</span><span className="text-xs text-slate-500">{bytes(d.sizeBytes)} · {d.mimeType}</span></td>
                    <td>{d.enquiry ? <Link className="text-brand-700 hover:underline" href={`/admin/enquiries/${d.enquiry.id}`}>{d.enquiry.enquiryId}</Link> : '—'}</td>
                    <td>{d.uploadedByRole || '—'}</td>
                    <td className="text-slate-500">{relative(d.createdAt)}</td>
                    <td className="text-right"><a href={d.url} target="_blank" rel="noreferrer" className="inline-flex rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`Download ${d.name}`}><Download className="size-4" /></a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={(p) => set({ page: p })} />}
      </div>
    </>
  );
}

export default function Documents() {
  return <Suspense><DocsInner /></Suspense>;
}
