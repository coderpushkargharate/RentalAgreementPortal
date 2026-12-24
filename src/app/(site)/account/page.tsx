'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CalendarDays, ChevronRight, MapPin, Plus } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { PROPERTY_TYPE_LABELS, VISIT_SLOT_LABELS, type PropertyType } from '@/lib/constants';
import { date, inr } from '@/lib/format';
import { EmptyState, ErrorState, LinkButton, PageHeader, Pagination, Skeleton, StatusBadge, cx } from '@/components/ui';

type Row = { id: string; enquiryId: string; status: string; createdAt: string; city: string; area?: string; pinCode: string; propertyType: string; visitDate: string; visitSlot: 'morning' | 'afternoon' | 'evening'; total: number };
type List = { items: Row[]; total: number; page: number; pageSize: number };

const TABS = [
  { key: '', label: 'All' },
  { key: 'open', label: 'Finding agent' },
  { key: 'active', label: 'In progress' },
  { key: 'closed', label: 'Completed / cancelled' },
];

export default function MyEnquiries() {
  const [tab, setTab] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<List>(`/api/enquiries?page=${page}&pageSize=10${tab ? `&statusGroup=${tab}` : ''}`, { pollMs: 30_000 });

  return (
    <>
      <PageHeader
        title="My enquiries"
        subtitle="Track agent visits, download agreements and see your history."
        actions={
          <LinkButton href="/enquiry/new">
            <Plus className="size-4" /> New enquiry
          </LinkButton>
        }
      />
      <div className="mb-4 flex gap-1 overflow-x-auto pb-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => {
              setTab(t.key);
              setPage(1);
            }}
            className={cx('rounded-full px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap transition', tab === t.key ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50')}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-20" />
            ))}
          </div>
        ) : error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data?.items.length ? (
          <EmptyState title="No enquiries here yet" body="Book a visit and a verified agent near you will prepare your agreement." action={<LinkButton href="/enquiry/new">Book a visit</LinkButton>} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.items.map((e) => (
              <li key={e.id}>
                <Link href={`/account/enquiries/${e.id}`} className="flex items-center gap-4 p-4 transition hover:bg-slate-50 sm:p-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-bold text-slate-900">{e.enquiryId}</span>
                      <StatusBadge status={e.status} />
                    </div>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3.5" /> {PROPERTY_TYPE_LABELS[e.propertyType as PropertyType]} · {[e.area, e.city].filter(Boolean).join(', ')}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="size-3.5" /> {date(e.visitDate)} · {VISIT_SLOT_LABELS[e.visitSlot]}
                      </span>
                      {e.total > 0 && <span>{inr(e.total)}</span>}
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
