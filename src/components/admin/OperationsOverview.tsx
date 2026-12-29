'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, ChartColumn, FilePlus2, FileText, FolderUp, Landmark, Layers, ReceiptText, RefreshCw, Route, UserPlus } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { BACK_OFFICE_STAGE_LABELS, VISIT_TYPE_LABELS, type BackOfficeStage, type VisitType } from '@/lib/constants';
import { date, inr } from '@/lib/format';
import { useCan } from './AdminContext';
import { STAGE_TONE } from './BackOfficeFile';
import { Avatar, Badge, Card, EmptyState, ErrorState, PageSkeleton, cx } from '../ui';

type Metric = { value: number; change: number | null };
type Data = {
  cards: { drafts: Metric; savedDrafts: number | null; bookings: Metric; visits: Metric; received: Metric };
  visitTypes: { type: VisitType; bookings: number; visits: number }[];
  pipeline: Record<'total' | 'accepted' | 'visited' | 'ready' | 'received' | 'delivered', number>;
  team: { id: string; name: string; completed: number; visits: number; earnings: number }[];
  recent: { id: string; enquiryId: string; client: string; property: string; executive: string | null; visitType: VisitType; stage: BackOfficeStage; receivedAt?: string }[];
  filters: { cities: string[]; agents: { id: string; name: string }[] };
};
const PERIODS = { today: 'Today', week: 'This Week', month: 'This Month', last_month: 'Last Month' };
const PIPE = [['total', 'Total Requests / Leads'], ['accepted', 'Accepted by Executive'], ['visited', 'Visit Completed'], ['ready', 'Draft Ready'], ['received', 'Back Office Received'], ['delivered', 'Completed (Delivered)']] as const;
const more = 'inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline';

function Tile({ icon, tone, label, m, note }: { icon: ReactNode; tone: string; label: string; m: Metric; note?: string }) {
  return <div className={cx('flex items-center gap-4 rounded-2xl p-4', tone)}>{icon}<div><p className="text-sm font-semibold text-slate-900">{label}</p><p className="flex items-baseline gap-2"><span className="font-display text-3xl font-extrabold text-slate-900">{m.value}</span>{m.change != null && <span className={cx('text-sm font-semibold', m.change >= 0 ? 'text-emerald-800' : 'text-rose-700')} title="Compared with the previous period">{m.change >= 0 ? '↑ +' : '↓ '}{m.change}%</span>}</p>{note && <p className="text-xs text-slate-700">{note}</p>}</div></div>;
}

export function OperationsOverview() {
  const can = useCan();
  const [f, setF] = useState({ period: 'month' as keyof typeof PERIODS, city: '', agentId: '' });
  const [hour] = useState(() => new Date(Date.now() + 5.5 * 3600_000).getUTCHours());
  const { data: d, error, reload } = useApi<Data>(`/api/admin/overview?period=${f.period}${f.city ? `&city=${encodeURIComponent(f.city)}` : ''}${f.agentId ? `&agentId=${f.agentId}` : ''}`, { pollMs: 60_000 });
  const actions = [
    { href: '/admin/enquiries?statusGroup=open', label: 'Assign Leads', icon: UserPlus, show: can('enquiries.manage') },
    { href: '/admin/drafts', label: 'Create Draft', icon: FilePlus2, show: true },
    { href: '/admin/back-office', label: 'Upload Documents', icon: FolderUp, show: can('backoffice.manage') },
    { href: '/admin/payments', label: 'Payment Reconciliation', icon: Landmark, show: can('reports.view') },
    { href: '/admin/expenses', label: 'Expense Entry', icon: ReceiptText, show: can('expenses.manage') },
    { href: '/admin/reports', label: 'Reports', icon: ChartColumn, show: can('reports.view') },
  ].filter((a) => a.show);
  const sel = 'input w-auto py-2 text-sm';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto"><h1 className="text-2xl font-extrabold sm:text-3xl">{hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening'}, Admin ☀️</h1><p className="text-sm text-slate-600">Operations overview for Legalwing.</p></div>
        <select className={sel} aria-label="Period" value={f.period} onChange={(e) => setF({ ...f, period: e.target.value as typeof f.period })}>{Object.entries(PERIODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select className={sel} aria-label="Branch (city)" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}><option value="">All Branches</option>{d?.filters.cities.map((c) => <option key={c}>{c}</option>)}</select>
        <select className={sel} aria-label="Executive" value={f.agentId} onChange={(e) => setF({ ...f, agentId: e.target.value })}><option value="">All Executives</option>{d?.filters.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <button type="button" onClick={() => void reload()} className="rounded-xl border border-slate-300 bg-white p-2.5 text-brand-700 hover:bg-brand-50" aria-label="Refresh"><RefreshCw className="size-5" /></button>
      </div>
      {error && !d ? <ErrorState message={error.message} onRetry={reload} /> : !d ? <PageSkeleton /> : (
        <>
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-[1fr_2fr_1fr_1fr]">
            <Tile tone="bg-sky-100" icon={<FileText className="size-11 shrink-0 text-brand-600" />} label="Draft Added Count" m={d.cards.drafts} note={d.cards.savedDrafts != null ? `+ ${d.cards.savedDrafts} saved before booking` : undefined} />
            <div className="rounded-2xl bg-violet-100 p-4"><p className="text-sm font-semibold text-slate-900">Visit Bookings (By Type) · {d.cards.bookings.value}</p><div className="mt-2 grid grid-cols-4 divide-x divide-violet-300 text-center">{d.visitTypes.map((v) => <div key={v.type} className="px-1"><p className="text-xs text-slate-800 sm:text-sm">{VISIT_TYPE_LABELS[v.type]}</p><p className="font-display text-2xl font-extrabold text-slate-900">{v.bookings}</p></div>)}</div></div>
            <Tile tone="bg-emerald-100" icon={<Route className="size-11 shrink-0 text-emerald-700" />} label="Total Visits (All Types)" m={d.cards.visits} />
            <Tile tone="bg-accent-100" icon={<Layers className="size-11 shrink-0 text-accent-600" />} label="Back Office Received" m={d.cards.received} />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title={`Request Pipeline (${PERIODS[f.period]})`}>
              <ul className="space-y-3">{PIPE.map(([k, l]) => {
                const n = d.pipeline[k];
                const pct = d.pipeline.total ? Math.round((n / d.pipeline.total) * 100) : 0;
                return <li key={k} className="grid grid-cols-[130px_1fr_90px] items-center gap-3 text-sm sm:grid-cols-[180px_1fr_100px]"><span>{l}</span><span className="h-3 overflow-hidden rounded-full bg-slate-100" aria-hidden><span className={cx('block h-full rounded-full', k === 'delivered' ? 'bg-emerald-600' : k === 'total' ? 'bg-slate-400' : 'bg-brand-500')} style={{ width: `${pct}%` }} /></span><span className="text-right"><strong>{n}</strong> <span className="text-slate-600">({pct}%)</span></span></li>;
              })}</ul>
              <p className="mt-4 text-xs text-slate-600">Of the requests booked in this period, how many have reached each step so far.</p>
            </Card>
            <Card title={`Executives Performance (${PERIODS[f.period]})`} padded={false} action={can('agents.view') ? <Link href="/admin/agents" className={more}>View All <ArrowRight className="size-4" /></Link> : undefined}>
              {d.team.length ? <div className="table-wrap"><table className="data-table xl:min-w-0 [&_td]:px-3 [&_th]:px-3"><thead><tr><th>#</th><th>Executive</th><th>Completed</th><th>Visits</th><th>Earnings</th></tr></thead><tbody>{d.team.map((t, i) => <tr key={t.id}><td>{i + 1}</td><td><span className="flex items-center gap-2"><Avatar name={t.name} className="size-7 text-[10px]" />{can('agents.view') ? <Link className="font-medium hover:underline" href={`/admin/agents/${t.id}`}>{t.name}</Link> : t.name}</span></td><td>{t.completed}</td><td>{t.visits}</td><td className="font-semibold">{inr(t.earnings)}</td></tr>)}</tbody></table></div> : <EmptyState title="No visits in this period" />}
            </Card>
          </div>
          <Card title="Recent Back Office Leads" padded={false} action={can('backoffice.manage') ? <Link href="/admin/back-office" className={more}>View All <ArrowRight className="size-4" /></Link> : undefined}>
            {d.recent.length ? <div className="table-wrap"><table className="data-table xl:min-w-0 [&_td]:px-3 [&_th]:px-3"><thead><tr><th>Request ID</th><th>Client / Property</th><th>Executive</th><th>Visit Type</th><th>Stage</th><th>Received At</th></tr></thead><tbody>{d.recent.map((r) => <tr key={r.id}><td><Link className="font-semibold text-brand-700 hover:underline" href={can('backoffice.manage') ? `/admin/back-office?id=${r.id}` : `/admin/enquiries/${r.id}`}>{r.enquiryId}</Link></td><td>{r.client}<span className="block text-xs text-slate-600">{r.property}</span></td><td>{r.executive || '—'}</td><td><Badge tone="blue">{VISIT_TYPE_LABELS[r.visitType]}</Badge></td><td><Badge tone={STAGE_TONE[r.stage]}>{BACK_OFFICE_STAGE_LABELS[r.stage]}</Badge></td><td className="whitespace-nowrap">{date(r.receivedAt, true)}</td></tr>)}</tbody></table></div> : <EmptyState title="Nothing received yet" body="Files sent by executives appear here." />}
          </Card>
          <section className="card flex flex-wrap items-center gap-3 p-4" aria-label="Quick actions"><h2 className="mr-2 text-lg font-bold">Quick Actions</h2>{actions.map((a) => <Link key={a.href} href={a.href} className="flex min-w-36 flex-1 flex-col items-center gap-1.5 rounded-xl border border-brand-200 bg-white p-3 text-center text-sm font-semibold text-slate-900 hover:bg-brand-50"><a.icon className="size-6 text-brand-600" /> {a.label}</Link>)}</section>
        </>
      )}
    </div>
  );
}
