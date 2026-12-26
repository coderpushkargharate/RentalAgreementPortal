'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { VISIT_SLOT_LABELS } from '@/lib/constants';
import { date, inr } from '@/lib/format';
import { ScreenHeader } from '@/components/agent/parts';
import { EmptyState, ErrorState, Pagination, Skeleton, StatusBadge, cx } from '@/components/ui';

type Row = { id: string; enquiryId: string; status: string; customerName: string; city: string; area?: string; visitDate: string; visitSlot: 'morning' | 'afternoon' | 'evening'; total: number };

export default function AgentJobsPage() {
  return <Suspense><FromUrl /></Suspense>;
}

// Keyed by the URL so the bottom "Jobs" tab goes back to active jobs.
function FromUrl() {
  const start = useSearchParams().get('group');
  return <AgentJobs key={start} start={start} />;
}

function AgentJobs({ start }: { start: string | null }) {
  const [group, setGroup] = useState<'active' | 'closed' | ''>(start === 'closed' ? 'closed' : 'active');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<{ items: Row[]; total: number; page: number; pageSize: number }>(`/api/enquiries?page=${page}&pageSize=15${group ? `&statusGroup=${group}` : ''}`);
  return (
    <>
      <ScreenHeader title="My Jobs" />
      <div className="mb-4 flex gap-1" role="tablist">
        {(
          [
            ['active', 'Active'],
            ['closed', 'Completed / cancelled'],
            ['', 'All'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={group === k} onClick={() => { setGroup(k); setPage(1); }} className={cx('rounded-full px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap', group === k ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200')}>
            {l}
          </button>
        ))}
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
        ) : error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data?.items.length ? (
          <EmptyState title="Nothing here yet" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.items.map((e) => (
              <li key={e.id}>
                <Link href={`/agent/enquiries/${e.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {e.enquiryId} <StatusBadge status={e.status} />
                    </p>
                    <p className="mt-0.5 truncate text-sm text-slate-500">
                      {e.customerName} · {[e.area, e.city].filter(Boolean).join(', ')} · {date(e.visitDate)} {VISIT_SLOT_LABELS[e.visitSlot]}
                      {e.total > 0 && ` · ${inr(e.total)}`}
                    </p>
                  </div>
                  <ChevronRight className="size-5 shrink-0 text-slate-300" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </div>
    </>
  );
}
