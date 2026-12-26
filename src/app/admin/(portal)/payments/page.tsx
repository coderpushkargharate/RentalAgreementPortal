'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { Clock, HandCoins, ReceiptText, Wallet } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { date, inr, relative, titleCase } from '@/lib/format';
import { useCan } from '@/components/admin/AdminContext';
import { useFilters } from '@/components/admin/useFilters';
import { Badge, Button, EmptyState, ErrorState, PageHeader, PageSkeleton, Pagination, StatCard, cx, useAction, useUi } from '@/components/ui';

type Row = { id: string; enquiryId: string; customerName: string; agentName: string | null; fee: number; status: string; amount: number | null; method: string | null; reference: string | null; recordedAt: string | null; commission: number | null };
type Total = { count: number; amount: number };
type Data = { totals: Record<'paid' | 'unpaid' | 'waived', Total>; items: Row[]; total: number; page: number; pageSize: number };
type PayoutRow = { id: string; agentId: string; agentName: string; amount: number; upiId: string; status: string; reference?: string; note?: string; createdAt: string; decidedAt?: string };
const KEYS = ['tab', 'status'] as const;

function Payments() {
  const can = useCan();
  const { values, page, set } = useFilters(KEYS);
  const payouts = values.tab === 'payouts' && can('agents.manage');
  const pill = (on: boolean) => cx('rounded-lg px-4 py-2 text-sm font-semibold', on ? 'bg-brand-600 text-white' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50');
  return (
    <>
      <PageHeader title="Payments & Reconciliation" subtitle="Fees collected by agents and commission payouts. Online payments are not integrated; amounts are recorded by staff." />
      {can('agents.manage') && (
        <div className="mb-4 flex gap-2">
          <button className={pill(!payouts)} aria-pressed={!payouts} onClick={() => set({ tab: '', status: '' })}>Customer payments</button>
          <button className={pill(payouts)} aria-pressed={payouts} onClick={() => set({ tab: 'payouts', status: '' })}>Agent payouts</button>
        </div>
      )}
      {payouts ? <Payouts /> : <Collections status={values.status} page={page} set={set} />}
    </>
  );
}

function Collections({ status, page, set }: { status: string; page: number; set: (p: { status?: string; page?: number }) => void }) {
  const { data, error, reload } = useApi<Data>(`/api/admin/payments?page=${page}${status ? `&status=${status}` : ''}`);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const t = data.totals;
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label="Collected" value={inr(t.paid.amount)} hint={`${t.paid.count} bookings`} tone="green" icon={<Wallet className="size-5" />} />
        <StatCard label="Pending" value={inr(t.unpaid.amount)} hint={`${t.unpaid.count} bookings`} tone="amber" icon={<Clock className="size-5" />} />
        <StatCard label="Waived" value={inr(t.waived.amount)} hint={`${t.waived.count} bookings`} tone="slate" icon={<ReceiptText className="size-5" />} />
      </div>
      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 p-3">
          <select className="input w-auto py-2 text-sm" value={status} onChange={(e) => set({ status: e.target.value })} aria-label="Payment status">
            <option value="">All payments</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option><option value="waived">Waived</option>
          </select>
        </div>
        {data.items.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Booking ID</th><th>Customer</th><th>Agent</th><th>Fee</th><th>Received</th><th>Method</th><th>Commission</th><th>Status</th></tr></thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/admin/enquiries/${r.id}`} className="font-semibold text-brand-700 hover:underline">{r.enquiryId}</Link></td>
                    <td>{r.customerName}</td><td>{r.agentName || '—'}</td><td>{inr(r.fee)}</td>
                    <td>{inr(r.amount)}{r.recordedAt && <span className="block text-xs text-slate-500">{date(r.recordedAt)}</span>}</td>
                    <td>{r.method ? titleCase(r.method) : '—'}{r.reference && <span className="block text-xs text-slate-500">{r.reference}</span>}</td>
                    <td>{inr(r.commission)}</td>
                    <td><Badge tone={r.status === 'paid' ? 'green' : r.status === 'unpaid' ? 'amber' : 'slate'}>{titleCase(r.status)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState title="No payments here" />}
        <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={(p) => set({ page: p })} />
      </div>
    </>
  );
}

function Payouts() {
  const { data, error, reload } = useApi<{ items: PayoutRow[] }>('/api/admin/payouts');
  const { confirm } = useUi();
  const { busy, run } = useAction();
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  async function decide(p: PayoutRow, status: 'paid' | 'rejected') {
    const paid = status === 'paid';
    const r = await confirm({
      title: paid ? `Mark ${inr(p.amount)} as paid?` : 'Decline this payout?',
      body: paid ? `Transfer the money to ${p.upiId} first. This only records the payment.` : undefined,
      confirmLabel: paid ? 'Mark paid' : 'Decline',
      danger: !paid,
      reason: { label: paid ? 'UPI / bank transaction reference' : 'Reason', required: true },
    });
    if (!r.ok) return;
    await run(p.id, () => api(`/api/admin/payouts/${p.id}`, { method: 'PATCH', body: paid ? { status, reference: r.reason } : { status, note: r.reason } }), paid ? 'Payout recorded' : 'Payout declined');
    reload();
  }
  return (
    <div className="card overflow-hidden">
      {data.items.length ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Agent</th><th>Amount</th><th>UPI ID</th><th>Requested</th><th>Status</th><th /></tr></thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/admin/agents/${p.agentId}`} className="font-semibold text-brand-700 hover:underline">{p.agentName}</Link></td>
                  <td className="font-semibold">{inr(p.amount)}</td><td>{p.upiId}</td><td className="text-slate-500">{relative(p.createdAt)}</td>
                  <td><Badge tone={p.status === 'paid' ? 'green' : p.status === 'requested' ? 'amber' : 'red'}>{titleCase(p.status)}</Badge>{(p.reference || p.note) && <span className="mt-0.5 block text-xs text-slate-500">{p.reference || p.note}</span>}</td>
                  <td>{p.status === 'requested' && <span className="flex justify-end gap-2"><Button size="sm" loading={busy === p.id} onClick={() => decide(p, 'paid')}>Mark paid</Button><Button size="sm" variant="outline" disabled={busy === p.id} onClick={() => decide(p, 'rejected')}>Decline</Button></span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyState title="No payout requests" body="Requests from agents appear here." icon={<HandCoins className="size-6" />} />}
    </div>
  );
}

export default function PaymentsPage() {
  return <Suspense><Payments /></Suspense>;
}
