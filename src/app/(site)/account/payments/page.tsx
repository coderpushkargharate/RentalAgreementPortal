'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useApi } from '@/lib/client/hooks';
import { date, inr } from '@/lib/format';
import { Badge, EmptyState, ErrorState, LinkButton, PageHeader, PageSkeleton, Pagination, StatCard } from '@/components/ui';

type Row = { id: string; enquiryId: string; updatedAt: string; status: string; total: number; paymentStatus: string; paidAmount?: number; amountShared: boolean };
type List = { items: Row[]; total: number; page: number; pageSize: number };

export default function PaymentsPage() {
  const [tab, setTab] = useState<'pending' | 'paid'>('pending');
  const [page, setPage] = useState(1);
  const sum = useApi<{ received: number; pendingAmount: number }>('/api/account/overview?period=all');
  const { data, error, reload } = useApi<List>(`/api/enquiries?payment=${tab}&page=${page}&pageSize=10`, { pollMs: 30_000 });
  return (
    <>
      <PageHeader title="Payments" subtitle="Amounts to pay and what you have already paid." />
      <div className="mb-5 grid gap-4 sm:grid-cols-2"><StatCard label="To pay" value={sum.data ? inr(sum.data.pendingAmount) : '–'} tone="amber" /><StatCard label="Paid" value={sum.data ? inr(sum.data.received) : '–'} tone="green" /></div>
      <div className="mb-4 flex gap-2">{(['pending', 'paid'] as const).map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => { setTab(t); setPage(1); }} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === t ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200'}`}>{t === 'pending' ? 'To pay' : 'Paid'}</button>)}</div>
      {error ? <ErrorState message={error.message} onRetry={reload} /> : !data ? <PageSkeleton /> : (
        <div className="card overflow-hidden">
          {data.items.length ? (
            <ul className="divide-y divide-slate-100">
              {data.items.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 p-4">
                  <div className="min-w-0 flex-1"><Link href={`/account/enquiries/${r.id}`} className="font-bold text-brand-700 hover:underline">{r.enquiryId}</Link><p className="text-sm text-slate-600">{date(r.updatedAt, true)}</p></div>
                  <p className="font-display text-xl font-bold text-slate-900">{inr(tab === 'paid' ? r.paidAmount : r.total)}</p>
                  {tab === 'paid' ? <Badge tone="green">Paid</Badge> : r.status !== 'cancelled' && <LinkButton size="sm" href={`/account/enquiries/${r.id}#payment`}>Pay Now</LinkButton>}
                </li>
              ))}
            </ul>
          ) : <EmptyState title={tab === 'paid' ? 'No payments yet' : 'Nothing to pay'} body={tab === 'paid' ? 'Your payments appear here.' : 'The amount appears here once the executive shares it after the visit.'} />}
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </div>
      )}
    </>
  );
}
