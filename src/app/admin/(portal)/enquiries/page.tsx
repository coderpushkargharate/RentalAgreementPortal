'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, Plus, Search, X } from 'lucide-react';
import { useApi, useDebounced } from '@/lib/client/hooks';
import { ENQUIRY_STATUSES, PROPERTY_TYPE_LABELS, STATUS_LABELS, VISIT_SLOT_LABELS, type PropertyType } from '@/lib/constants';
import { date, inr, relative } from '@/lib/format';
import { useFilters } from '@/components/admin/useFilters';
import { useCan } from '@/components/admin/AdminContext';
import { Button, LinkButton, EmptyState, ErrorState, PageHeader, Pagination, Skeleton, StatusBadge } from '@/components/ui';

type Row = { id: string; enquiryId: string; status: string; createdAt: string; customerName: string; customerMobile: string; city: string; area?: string; pinCode: string; propertyType: string; visitDate: string; visitSlot: 'morning' | 'afternoon' | 'evening'; total: number; assignedAgentId: string | null; agentName: string | null };
const KEYS = ['q', 'status', 'statusGroup', 'city', 'pinCode', 'from', 'to', 'agentId', 'customerId'] as const;

function EnquiriesInner() {
  const can = useCan();
  const { values, page, set, query } = useFilters(KEYS);
  const [q, setQ] = useState(values.q);
  const dq = useDebounced(q, 400);
  // Follow searches made from the top bar while this page is already open.
  const [seen, setSeen] = useState(values.q);
  if (values.q !== seen) {
    setSeen(values.q);
    if (values.q !== dq) setQ(values.q);
  }
  useEffect(() => {
    if (dq !== values.q) set({ q: dq });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);
  const { data, error, loading, reload } = useApi<{ items: Row[]; total: number; page: number; pageSize: number }>(`/api/enquiries?pageSize=25&${query}`, { pollMs: 30_000 });
  const anyFilter = KEYS.some((k) => values[k]);

  return (
    <>
      <PageHeader
        title="Bookings"
        subtitle="Search, filter and manage every booking."
        actions={
          <>
          {can('enquiries.manage') && <LinkButton href="/admin/enquiries/new"><Plus className="size-4" /> Create Booking</LinkButton>}
          {can('reports.view') && <a href={`/api/admin/reports?format=csv${values.from ? `&from=${values.from}` : ''}${values.to ? `&to=${values.to}` : ''}`}>
            <Button variant="outline" type="button">
              <Download className="size-4" /> Export CSV
            </Button>
          </a>}
          </>
        }
      />
      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Booking ID, name or mobile" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
        </div>
        <select className="input" value={values.status || (values.statusGroup ? `g:${values.statusGroup}` : '')} onChange={(e) => (e.target.value.startsWith('g:') ? set({ statusGroup: e.target.value.slice(2), status: '' }) : set({ status: e.target.value, statusGroup: '' }))} aria-label="Status">
          <option value="">All statuses</option>
          <option value="g:open">— Awaiting agent</option>
          <option value="g:active">— Active</option>
          <option value="g:back_office">— Challan / registration pending</option>
          <option value="g:closed">— Closed</option>
          {ENQUIRY_STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_LABELS[s]}</option>
          ))}
        </select>
        <input className="input" placeholder="City" value={values.city} onChange={(e) => set({ city: e.target.value })} aria-label="City" />
        <input className="input" placeholder="PIN" inputMode="numeric" maxLength={6} value={values.pinCode} onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); if (!v || v.length === 6) set({ pinCode: v }); }} aria-label="PIN code" />
        <div className="flex gap-2">
          <input className="input" type="date" value={values.from} onChange={(e) => set({ from: e.target.value })} aria-label="From date" />
          <input className="input" type="date" value={values.to} onChange={(e) => set({ to: e.target.value })} aria-label="To date" />
        </div>
        {anyFilter && (
          <button onClick={() => { setQ(''); set(Object.fromEntries(KEYS.map((k) => [k, '']))); }} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-800 lg:col-span-6">
            <X className="size-4" /> Clear filters
          </button>
        )}
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="space-y-2 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data?.items.length ? (
          <EmptyState title="No bookings match" body={anyFilter ? 'Try clearing some filters.' : undefined} />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Booking ID</th><th>Customer</th><th>Property</th><th>Agent</th><th>Visit</th><th>Fee</th><th>Status</th><th>Created</th></tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id}>
                    <td><Link className="font-semibold text-brand-700 hover:underline" href={`/admin/enquiries/${r.id}`}>{r.enquiryId}</Link></td>
                    <td><span className="block">{r.customerName}</span><span className="text-xs text-slate-500">{r.customerMobile}</span></td>
                    <td><span className="block">{PROPERTY_TYPE_LABELS[r.propertyType as PropertyType]}</span><span className="text-xs text-slate-500">{[r.area, r.city].filter(Boolean).join(', ')} {r.pinCode}</span></td>
                    <td>{r.agentName ? <Link className="font-medium hover:underline" href={`/admin/agents/${r.assignedAgentId}`}>{r.agentName}</Link> : can('enquiries.manage') && ['pending_assignment', 'offered', 'manual_queue'].includes(r.status) ? <LinkButton size="sm" href={`/admin/enquiries/${r.id}`}>Assign agent</LinkButton> : '—'}</td>
                    <td className="whitespace-nowrap">{date(r.visitDate)}<span className="block text-xs text-slate-500">{VISIT_SLOT_LABELS[r.visitSlot]}</span></td>
                    <td>{r.total ? inr(r.total) : '—'}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td className="whitespace-nowrap text-slate-500">{relative(r.createdAt)}</td>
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

export default function AdminEnquiries() {
  return (
    <Suspense>
      <EnquiriesInner />
    </Suspense>
  );
}
