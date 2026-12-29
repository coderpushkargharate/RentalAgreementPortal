'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, Download, MapPin, Phone, Search } from 'lucide-react';
import { useApi, useDebounced } from '@/lib/client/hooks';
import { STATUS_LABELS, type EnquiryStatus } from '@/lib/constants';
import { date, inr } from '@/lib/format';
import { ProgressDots, type Progress } from '../enquiry/customer';
import { EmptyState, ErrorState, LinkButton, Pagination, Skeleton, cx } from '../ui';

type Row = { id: string; enquiryId: string; status: EnquiryStatus; updatedAt: string; customerName: string; customerMobile: string; area?: string; city: string; total: number; paymentStatus: string; paidAmount?: number; amountShared: boolean; progress: Progress };
type List = { items: Row[]; total: number; page: number; pageSize: number };

function lastUpdate(r: Row) {
  const p = r.progress;
  if (r.status === 'cancelled') return 'Booking cancelled';
  if (p.delivered) return 'Agreement completed (delivered)';
  if (p.registered) return 'Registered, delivery in progress';
  if (p.submitted) return 'Government registration in progress';
  if (p.challan) return 'Submitted copy in progress';
  if (r.amountShared && r.paymentStatus === 'unpaid') return 'Awaiting payment to proceed';
  return r.status === 'completed' ? 'Challan & DSC in progress' : STATUS_LABELS[r.status];
}

function PaymentCell({ r }: { r: Row }) {
  const paid = r.paymentStatus === 'paid';
  if (r.paymentStatus === 'waived') return <span className="text-sm text-slate-600">No charge</span>;
  if (!paid && !r.amountShared) return <span className="text-sm text-slate-600">Not due yet{r.total > 0 && <span className="block">Estimate {inr(r.total)}</span>}</span>;
  return (
    <span className={cx('inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold', paid ? 'bg-emerald-50 text-emerald-800' : 'bg-accent-50 text-accent-600')}>
      {paid ? <CheckCircle2 className="size-4" /> : <Clock className="size-4" />}
      <span>{paid ? 'Paid' : 'Payment Pending'}<span className="block">{inr(paid ? r.paidAmount : r.total)}</span></span>
    </span>
  );
}

export function AgreementsTable() {
  const [text, setText] = useState('');
  const [group, setGroup] = useState('');
  const [payment, setPayment] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(text.trim());
  const qs = new URLSearchParams({ page: String(page), pageSize: '10', ...(q ? { q } : {}), ...(group ? { statusGroup: group } : {}), ...(payment ? { payment } : {}) });
  const { data, error, loading, reload } = useApi<List>(`/api/enquiries?${qs}`, { pollMs: 30_000 });
  const reset = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const action = (r: Row) => (
    <span className="flex items-center gap-2">
      {r.amountShared && r.paymentStatus === 'unpaid' && r.status !== 'cancelled' ? <LinkButton size="sm" href={`/account/enquiries/${r.id}#payment`}>Pay Now</LinkButton> : <LinkButton size="sm" variant="outline" href={`/account/enquiries/${r.id}`}>View</LinkButton>}
      {r.progress.registered && <Link href={`/account/enquiries/${r.id}#documents`} className="rounded-lg p-2 text-brand-700 hover:bg-brand-50" aria-label={`Documents of ${r.enquiryId}`}><Download className="size-5" /></Link>}
    </span>
  );

  return (
    <section aria-labelledby="agreements-h">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 id="agreements-h" className="mr-auto text-2xl font-bold">My Agreements {data && `(${data.total})`}</h2>
        <div className="relative w-full sm:w-80"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" /><input className="input pl-9" placeholder="Search by Booking ID, Name or Mobile" aria-label="Search agreements" value={text} onChange={(e) => reset(() => setText(e.target.value))} /></div>
        <select className="input w-auto" aria-label="Status" value={group} onChange={(e) => reset(() => setGroup(e.target.value))}><option value="">All Status</option><option value="open">Finding executive</option><option value="active">In process</option><option value="closed">Completed / cancelled</option></select>
        <select className="input w-auto" aria-label="Payment" value={payment} onChange={(e) => reset(() => setPayment(e.target.value))}><option value="">All Payments</option><option value="paid">Paid</option><option value="pending">Payment pending</option></select>
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
        ) : error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data?.items.length ? (
          <EmptyState title={q || group || payment ? 'Nothing matches' : 'No agreements yet'} body={q || group || payment ? 'Try a different search or filter.' : 'Book an appointment and an executive near you will prepare your agreement.'} action={!q && !group && !payment && <LinkButton href="/enquiry/new">Book New Agreement</LinkButton>} />
        ) : (
          <>
            <div className="hidden overflow-x-auto xl:block">
              <table className="data-table [&_td]:px-3 [&_th]:px-3">
                <thead><tr><th>#</th><th>Booking ID</th><th>Client Name</th><th>Area</th><th>Agreement Progress</th><th>Payment</th><th>Last Update</th><th>Action</th></tr></thead>
                <tbody>
                  {data.items.map((r, i) => (
                    <tr key={r.id}>
                      <td className="font-semibold">{(data.page - 1) * data.pageSize + i + 1}</td>
                      <td><Link href={`/account/enquiries/${r.id}`} className="font-bold whitespace-nowrap text-brand-700 hover:underline">{r.enquiryId}</Link></td>
                      <td><p className="font-semibold text-slate-900">{r.customerName}</p><p className="flex items-center gap-1 whitespace-nowrap text-slate-600"><Phone className="size-3.5" /> {r.customerMobile}</p></td>
                      <td><p className="flex gap-1"><MapPin className="mt-0.5 size-4 shrink-0 text-brand-600" /><span>{r.area}<span className="block text-slate-600">{r.city}</span></span></p></td>
                      <td><ProgressDots progress={r.progress} /></td>
                      <td><PaymentCell r={r} /></td>
                      <td><p className="whitespace-nowrap">{date(r.updatedAt, true)}</p><p className={r.progress.delivered ? 'font-semibold text-emerald-700' : 'text-slate-600'}>{lastUpdate(r)}</p></td>
                      <td>{action(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-slate-100 xl:hidden">
              {data.items.map((r) => (
                <li key={r.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2"><div><Link href={`/account/enquiries/${r.id}`} className="font-bold text-brand-700">{r.enquiryId}</Link><p className="text-sm text-slate-700">{r.customerName} · {[r.area, r.city].filter(Boolean).join(', ')}</p></div><PaymentCell r={r} /></div>
                  <div className="overflow-x-auto"><ProgressDots progress={r.progress} /></div>
                  <div className="flex items-center justify-between gap-2 text-sm text-slate-600"><span>{lastUpdate(r)}<span className="block text-xs">{date(r.updatedAt, true)}</span></span>{action(r)}</div>
                </li>
              ))}
            </ul>
          </>
        )}
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </div>
    </section>
  );
}
