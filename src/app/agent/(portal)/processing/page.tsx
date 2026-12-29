'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { date } from '@/lib/format';
import { EmptyState, ErrorState, PageHeader, PageSkeleton, StatusBadge } from '@/components/ui';

type Row = { id: string; enquiryId: string; status: string; customerName: string; area?: string; city: string; updatedAt: string; amountShared: boolean };
const ON_SITE = ['arrived', 'in_progress', 'agreement_prepared', 'signed'];

export default function Processing() {
  const { data, error, reload } = useApi<{ items: Row[] }>('/api/enquiries?statusGroup=active&pageSize=100', { pollMs: 30_000 });
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const rows = data.items.filter((r) => ON_SITE.includes(r.status));
  return (
    <>
      <PageHeader title="Agreement Processing" subtitle="Jobs where you have reached the client and the agreement is not yet with the back office." />
      <div className="card">
        {rows.length ? (
          <ul className="divide-y divide-slate-100">{rows.map((r) => (
            <li key={r.id}><Link href={`/agent/enquiries/${r.id}`} className="flex flex-wrap items-center gap-3 p-4 hover:bg-slate-50">
              <div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-2 font-bold text-slate-900">{r.enquiryId} <StatusBadge status={r.status} /></p><p className="text-sm text-slate-600">{r.customerName} · {[r.area, r.city].filter(Boolean).join(', ')} · updated {date(r.updatedAt, true)}</p></div>
              <span className="flex items-center gap-1 text-sm font-semibold text-brand-700">{r.status === 'signed' ? (r.amountShared ? 'Send to back office' : 'Add amount') : r.status === 'agreement_prepared' ? 'Portal & biometric' : 'Prepare draft'} <ArrowRight className="size-4" /></span>
            </Link></li>
          ))}</ul>
        ) : <EmptyState title="Nothing in process" body="A job appears here once you mark the client's location as reached." />}
      </div>
    </>
  );
}
