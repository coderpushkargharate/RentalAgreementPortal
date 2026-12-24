'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useApi, useDebounced } from '@/lib/client/hooks';
import { relative } from '@/lib/format';
import { useFilters } from '@/components/admin/useFilters';
import { Badge, EmptyState, ErrorState, PageHeader, Pagination, Skeleton } from '@/components/ui';

type Row = { id: string; name: string; mobile: string; email?: string; status: string; mobileVerified?: boolean; createdAt: string; lastLoginAt?: string; enquiries: number; completed: number; lastEnquiryAt: string | null };
const KEYS = ['q', 'status'] as const;

function CustomersInner() {
  const { values, page, set, query } = useFilters(KEYS);
  const [q, setQ] = useState(values.q);
  const dq = useDebounced(q, 400);
  useEffect(() => {
    if (dq !== values.q) set({ q: dq });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);
  const { data, error, loading, reload } = useApi<{ items: Row[]; total: number; page: number; pageSize: number }>(`/api/admin/customers?${query}`);
  return (
    <>
      <PageHeader title="Customers" />
      <div className="card mb-4 flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Name, mobile or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
        </div>
        <select className="input sm:w-48" value={values.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status">
          <option value="">All</option>
          <option value="active">Active</option>
          <option value="disabled">Disabled</option>
        </select>
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data?.items.length ? (
          <EmptyState title="No customers found" />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Customer</th><th>Contact</th><th>Enquiries</th><th>Status</th><th>Joined</th><th>Last enquiry</th></tr></thead>
              <tbody>
                {data.items.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/admin/customers/${c.id}`} className="font-semibold text-brand-700 hover:underline">{c.name}</Link></td>
                    <td>{c.mobile}{c.mobileVerified && <Badge tone="green" className="ml-1.5">verified</Badge>}<span className="block text-xs text-slate-500">{c.email}</span></td>
                    <td>{c.completed}/{c.enquiries}</td>
                    <td><Badge tone={c.status === 'active' ? 'green' : 'red'}>{c.status}</Badge></td>
                    <td className="text-slate-500">{relative(c.createdAt)}</td>
                    <td className="text-slate-500">{c.lastEnquiryAt ? relative(c.lastEnquiryAt) : '—'}</td>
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

export default function Customers() {
  return (
    <Suspense>
      <CustomersInner />
    </Suspense>
  );
}
