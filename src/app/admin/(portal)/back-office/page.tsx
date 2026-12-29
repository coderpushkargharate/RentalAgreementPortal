'use client';

import { Suspense, useEffect, useState } from 'react';
import { CheckCircle2, ChevronRight, Landmark, Layers, ReceiptIndianRupee, RefreshCw, Search, TriangleAlert } from 'lucide-react';
import { useApi, useDebounced } from '@/lib/client/hooks';
import { BACK_OFFICE_STAGE_LABELS, type BackOfficeStage } from '@/lib/constants';
import { date, inr } from '@/lib/format';
import { BackOfficeFile, STAGE_TONE } from '@/components/admin/BackOfficeFile';
import { useFilters } from '@/components/admin/useFilters';
import { Badge, EmptyState, ErrorState, Pagination, Skeleton, cx } from '@/components/ui';

type Row = { id: string; enquiryId: string; ownerName: string; tenantName: string; customerName: string; rent: number; months: number; stage: BackOfficeStage; executive: string | null; openQuery: boolean; nextFollowUpAt?: string; updatedAt: string };
type Data = { counts: Record<BackOfficeStage | 'all', number>; total: number; page: number; pageSize: number; items: Row[] };
const KEYS = ['stage', 'q', 'due', 'id'] as const;
const CARDS = [
  ['', 'All Work', Layers, 'bg-sky-100 text-brand-700'],
  ['verify', 'To Verify', CheckCircle2, 'bg-emerald-100 text-emerald-800'],
  ['challan', 'Challan', ReceiptIndianRupee, 'bg-accent-100 text-accent-700'],
  ['submitted', 'Submitted to Government', Landmark, 'bg-sky-100 text-brand-700'],
  ['query', 'Query / Objection', TriangleAlert, 'bg-rose-100 text-rose-700'],
  ['follow_up', 'Follow-up / Under Process', RefreshCw, 'bg-violet-100 text-violet-700'],
  ['completed', 'Completed & Sent', CheckCircle2, 'bg-emerald-100 text-emerald-800'],
] as const;

export default function BackOfficePage() {
  return <Suspense><Queue /></Suspense>;
}

function Queue() {
  const { values, page, set } = useFilters(KEYS);
  const [q, setQ] = useState(values.q);
  const dq = useDebounced(q, 400);
  useEffect(() => {
    if (dq !== values.q) set({ q: dq });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);
  const qs = new URLSearchParams({ page: String(page), ...(values.stage && { stage: values.stage }), ...(values.q && { q: values.q }), ...(values.due && { due: values.due }) });
  const { data, error, reload } = useApi<Data>(`/api/admin/back-office?${qs}`, { pollMs: 30_000 });
  const selected = values.id || data?.items[0]?.id;
  if (error && !data) return <ErrorState message={error.message} onRetry={reload} />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Back Office – Registration & Compliance</h1>
      <nav aria-label="Stages" className="grid grid-cols-2 gap-3 md:grid-cols-4 2xl:grid-cols-7">
        {CARDS.map(([k, label, Icon, cls]) => (
          <button key={k} type="button" aria-pressed={values.stage === k} onClick={() => set({ stage: k, id: '', due: '' })} className={cx('flex items-center gap-3 rounded-xl p-3.5 text-left hover:brightness-95', cls, values.stage === k && 'ring-2 ring-brand-600')}>
            <Icon className="size-8 shrink-0" /><span className="min-w-0"><span className="block text-sm leading-tight font-semibold text-slate-900">{label}</span><span className="block font-display text-2xl font-extrabold text-slate-900">{data?.counts[k || 'all'] ?? '–'}</span></span>
          </button>
        ))}
      </nav>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section className="card min-w-0 overflow-hidden" aria-labelledby="q-h">
          <div className="flex flex-wrap items-center gap-3 p-4">
            <h2 id="q-h" className="mr-auto text-lg font-bold">Registration Work Queue ({data?.total ?? '–'})</h2>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-600" checked={values.due === '1'} onChange={(e) => set({ due: e.target.checked ? '1' : '', id: '' })} /> Follow-up due</label>
            <div className="relative"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" /><input className="input w-64 py-2 pl-9 text-sm" placeholder="Request ID, owner, tenant, GRN" aria-label="Search files" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          </div>
          {!data ? <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div> : !data.items.length ? <EmptyState title="No files here" body="Files arrive when an executive taps “Send to Back Office”." /> : (
            <div className="table-wrap"><table className="data-table xl:min-w-0 [&_td]:px-3 [&_th]:px-3">
              <thead><tr><th>Request ID</th><th>Owner</th><th>Tenant</th><th>Rent / Period</th><th>Current Stage</th><th>Updated</th><th><span className="sr-only">Open</span></th></tr></thead>
              <tbody>{data.items.map((r) => (
                <tr key={r.id} onClick={() => set({ id: r.id, page })} className={cx('cursor-pointer', r.id === selected ? 'bg-brand-50' : 'hover:bg-slate-50')}>
                  <td className="font-semibold whitespace-nowrap text-brand-700">{r.enquiryId}</td><td>{r.ownerName || r.customerName}</td><td>{r.tenantName || '—'}</td><td className="whitespace-nowrap">{inr(r.rent)}<span className="block text-xs text-slate-600">{r.months} Months</span></td>
                  <td><Badge tone={STAGE_TONE[r.stage]}>{BACK_OFFICE_STAGE_LABELS[r.stage]}</Badge>{r.nextFollowUpAt && r.stage === 'follow_up' && <span className="mt-1 block text-xs text-slate-600">Next: {date(r.nextFollowUpAt)}</span>}</td>
                  <td className="text-xs">{date(r.updatedAt, true)}</td>
                  <td><button type="button" aria-label={`Open ${r.enquiryId}`} onClick={(e) => { e.stopPropagation(); set({ id: r.id, page }); }} className="rounded p-1 text-brand-700"><ChevronRight className="size-5" /></button></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={(p) => set({ page: p, id: '' })} />}
        </section>
        {selected && <BackOfficeFile key={selected} id={selected} onChange={reload} />}
      </div>
    </div>
  );
}
