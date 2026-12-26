'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, Bell, CalendarDays, ChartColumn, ChevronRight, CircleCheck, CircleX, Clock, FileCheck2, FilePen, FileText, HandCoins, IndianRupee, Plus, ReceiptText, Target, UserPlus, Wallet } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { inr } from '@/lib/format';
import type { LatLng } from '@/lib/geo';
import { useCan } from '@/components/admin/AdminContext';
import { StatusDonut } from '@/components/admin/StatusDonut';
import { TrendChart, type TrendPoint } from '@/components/admin/TrendChart';
import { MapLegend, MapView } from '@/components/maps/MapView';
import { Avatar, Card, EmptyState, ErrorState, LinkButton, PageSkeleton, StatusBadge, cx } from '@/components/ui';

type Row = { id: string; enquiryId: string; status: string; customerName: string; city: string; area?: string; requiredServices: string[]; agentName: string | null };
type ExecState = 'online' | 'on_job' | 'in_transit' | 'busy' | 'offline';
type Dash = {
  days: number;
  stats: { total: number; completed: number; inProgress: number; cancelled: number; revenue: number; manualQueue: number; awaitingBackOffice: number };
  change: Record<'total' | 'completed' | 'cancelled' | 'revenue', number | null>;
  byStatus: { completed: number; active: number; drafts: number; open: number; cancelled: number };
  trend: TrendPoint[];
  recent: Row[];
  executives: { id: string; name: string; state: ExecState; live: boolean; location: LatLng | null }[];
  payments: { collected: number; pending: number; waived: number; commission: number };
  renewals: { in30: number; in15: number; in7: number; expired: number };
  operations: { turnaroundHours: number | null; acceptanceRate: number | null; rating: number | null; completionRate: number | null };
};

const TONE = {
  blue: ['border-blue-200 bg-blue-50/60', 'bg-blue-100 text-blue-700'],
  green: ['border-emerald-200 bg-emerald-50/60', 'bg-emerald-100 text-emerald-700'],
  amber: ['border-amber-200 bg-amber-50/60', 'bg-amber-100 text-amber-700'],
  red: ['border-rose-200 bg-rose-50/60', 'bg-rose-100 text-rose-700'],
  violet: ['border-violet-200 bg-violet-50/60', 'bg-violet-100 text-violet-700'],
} as const;

const EXEC: { key: ExecState; label: string; dot: string }[] = [
  { key: 'online', label: 'Online', dot: 'bg-emerald-600' },
  { key: 'on_job', label: 'On job', dot: 'bg-blue-600' },
  { key: 'in_transit', label: 'In transit', dot: 'bg-orange-500' },
  { key: 'busy', label: 'Busy', dot: 'bg-violet-600' },
  { key: 'offline', label: 'Offline', dot: 'bg-slate-500' },
];

function Kpi({ label, value, icon, tone, change, goodWhenDown, note }: { label: string; value: ReactNode; icon: ReactNode; tone: keyof typeof TONE; change?: number | null; goodWhenDown?: boolean; note?: string }) {
  const good = change != null && (goodWhenDown ? change <= 0 : change >= 0);
  return (
    <div className={cx('flex min-w-0 items-center gap-3 rounded-xl border p-4', TONE[tone][0])}>
      <span className={cx('grid size-12 shrink-0 place-items-center rounded-full', TONE[tone][1])}>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="font-display text-2xl font-extrabold text-slate-900">{value}</p>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-sm text-slate-700">{label}</p>
          {change != null && (
            <span className={cx('rounded-full px-2 py-0.5 text-xs font-semibold', good ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800')} title="Compared with the previous period">
              {change >= 0 ? '▲ +' : '▼ '}{change}%
            </span>
          )}
          {note && <span className="text-xs text-slate-500">{note}</span>}
        </div>
      </div>
    </div>
  );
}

const more = 'inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline';

export default function AdminDashboard() {
  const can = useCan();
  const [days, setDays] = useState('30');
  const { data, error, loading, reload } = useApi<Dash>(`/api/admin/dashboard?days=${days}`, { pollMs: 30_000 });

  const actions = [
    { href: '/admin/enquiries?statusGroup=open', label: 'Assign Jobs', icon: UserPlus, show: can('enquiries.view') },
    { href: '/admin/enquiries?status=in_progress', label: 'Create Draft', icon: FilePen, show: can('enquiries.manage') },
    { href: '/admin/reports', label: 'Generate Report', icon: ChartColumn, show: can('reports.view') },
    { href: '/admin/renewals', label: 'Send Reminder', icon: Bell, show: can('enquiries.manage') },
  ].filter((a) => a.show);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">Hello, Admin! 👋</h1>
          <p className="mt-0.5 text-sm text-slate-600">Legalwing Rent Agreement Operations Overview</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative">
            <CalendarDays className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-600" />
            <select className="input w-auto py-2 pr-8 pl-9 text-sm" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Period">
              <option value="7">Last 7 Days</option>
              <option value="30">Last 30 Days</option>
              <option value="90">Last 90 Days</option>
            </select>
          </label>
          {can('enquiries.manage') && <LinkButton href="/admin/enquiries/new"><Plus className="size-4" /> Create Booking</LinkButton>}
        </div>
      </div>
      {loading ? <PageSkeleton /> : error || !data ? <ErrorState message={error?.message} onRetry={reload} /> : <Overview data={data} actions={actions} money={can('reports.view')} />}
    </div>
  );
}

function Overview({ data, actions, money }: { data: Dash; actions: { href: string; label: string; icon: typeof Bell }[]; money: boolean }) {
  const s = data.stats;
  const located = data.executives.filter((x) => x.location);
  const ops = data.operations;
  return (
    <>
      {(s.manualQueue > 0 || s.awaitingBackOffice > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {s.manualQueue > 0 && (
            <Link href="/admin/enquiries?status=manual_queue" className="flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-900 hover:bg-rose-100">
              <AlertTriangle className="size-5 shrink-0" /> {s.manualQueue} booking{s.manualQueue === 1 ? '' : 's'} need an agent assigned manually
            </Link>
          )}
          {s.awaitingBackOffice > 0 && (
            <Link href="/admin/enquiries?statusGroup=back_office" className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-900 hover:bg-blue-100">
              <FileCheck2 className="size-5 shrink-0" /> {s.awaitingBackOffice} signed agreement{s.awaitingBackOffice === 1 ? '' : 's'} waiting for challan & registration
            </Link>
          )}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        <Kpi label="Total Bookings" value={s.total} icon={<FileText className="size-6" />} tone="blue" change={data.change.total} />
        <Kpi label="Completed" value={s.completed} icon={<CircleCheck className="size-6" />} tone="green" change={data.change.completed} />
        <Kpi label="In Progress" value={s.inProgress} icon={<Clock className="size-6" />} tone="amber" />
        <Kpi label="Cancelled" value={s.cancelled} icon={<CircleX className="size-6" />} tone="red" change={data.change.cancelled} goodWhenDown />
        <Kpi label="Total Revenue" value={inr(s.revenue)} icon={<IndianRupee className="size-6" />} tone="violet" change={data.change.revenue} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-[1.6fr_1fr_.75fr]">
        <Card title="Bookings Trend" className="lg:col-span-2 2xl:col-span-1"><TrendChart data={data.trend} /></Card>
        <Card title="Booking Status"><StatusDonut counts={data.byStatus} /></Card>
        <Card title="Quick Actions">
          <div className="grid grid-cols-2 gap-3">
            {actions.map((a) => (
              <Link key={a.href} href={a.href} className="flex flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 p-4 text-center text-sm font-medium text-slate-800 transition hover:border-brand-300 hover:bg-brand-50">
                <a.icon className="size-6 text-brand-600" /> {a.label}
              </Link>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 2xl:grid-cols-2">
        <Card title="Live Bookings (Latest)" action={<Link href="/admin/enquiries" className={more}>View All <ArrowRight className="size-4" /></Link>} padded={false}>
          {data.recent.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Booking ID</th><th>Customer</th><th>Area</th><th>Assigned Agent</th><th>Status</th></tr></thead>
                <tbody>
                  {data.recent.map((r) => (
                    <tr key={r.id}>
                      <td><Link className="font-semibold whitespace-nowrap text-brand-700 hover:underline" href={`/admin/enquiries/${r.id}`}>{r.enquiryId}</Link></td>
                      <td>{r.customerName}</td>
                      <td>{r.area || r.city}</td>
                      <td>{r.agentName ? <span className="flex items-center gap-2"><Avatar name={r.agentName} className="size-7 text-[10px]" />{r.agentName}</span> : <span className="text-slate-500">Not assigned</span>}</td>
                      <td><StatusBadge status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No bookings yet" body="New customer bookings appear here." />
          )}
        </Card>
        <Card title="Field Executives (Live)" action={<Link href="/admin/agents" className={more}>View Agents <ArrowRight className="size-4" /></Link>}>
          <div className="grid gap-4 md:grid-cols-[1fr_170px]">
            <div>
              {located.length ? (
                <>
                  <MapView className="h-56" zoom={11} markers={located.map((x) => ({ id: x.id, position: x.location!, kind: x.live ? 'agent-live' : x.state === 'offline' ? 'candidate' : 'agent', title: `${x.name} · ${EXEC.find((e) => e.key === x.state)!.label}${x.live ? ' (live)' : ' (base location)'}` }))} />
                  <MapLegend items={[{ kind: 'agent-live', label: 'Live location' }, { kind: 'agent', label: 'Base location' }, { kind: 'candidate', label: 'Offline' }]} />
                </>
              ) : (
                <div className="grid h-56 place-items-center rounded-xl bg-slate-50 px-4 text-center text-sm text-slate-500">No agent locations to show.</div>
              )}
            </div>
            <ul className="space-y-3 rounded-xl border border-slate-200 p-4 text-sm">
              {EXEC.map((x) => (
                <li key={x.key} className="flex items-center gap-2">
                  <span className={cx('size-2.5 rounded-full', x.dot)} /> <span className="flex-1">{x.label}</span>
                  <span className="font-semibold tabular-nums">{data.executives.filter((e) => e.state === x.key).length}</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-[1.5fr_1fr_1fr]">
        <Card title="Revenue & Payments" className="lg:col-span-2 2xl:col-span-1" action={money ? <Link href="/admin/payments" className={more}>View All <ArrowRight className="size-4" /></Link> : undefined}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { label: 'Collected', value: data.payments.collected, icon: Wallet, cls: 'bg-emerald-50 text-emerald-700' },
              { label: 'Pending', value: data.payments.pending, icon: Clock, cls: 'bg-amber-50 text-amber-700' },
              { label: 'Agent commission', value: data.payments.commission, icon: HandCoins, cls: 'bg-blue-50 text-blue-700' },
              { label: 'Waived', value: data.payments.waived, icon: ReceiptText, cls: 'bg-rose-50 text-rose-700' },
            ].map((p) => (
              <div key={p.label} className="rounded-xl border border-slate-200 p-3 text-center">
                <span className={cx('mx-auto grid size-11 place-items-center rounded-full', p.cls)}><p.icon className="size-5" /></span>
                <p className="mt-2 font-display text-lg font-bold text-slate-900">{inr(p.value)}</p>
                <p className="text-xs text-slate-600">{p.label}</p>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Renewal & Reminders" action={<Link href="/admin/renewals" className={more}>View All <ArrowRight className="size-4" /></Link>} padded={false}>
          <ul className="divide-y divide-slate-100">
            {([['30', data.renewals.in30, 'expiring in 30 days'], ['15', data.renewals.in15, 'expiring in 15 days'], ['7', data.renewals.in7, 'expiring in 7 days'], ['expired', data.renewals.expired, 'expired in the last 30 days']] as const).map(([w, n, label]) => (
              <li key={w}>
                <Link href={`/admin/renewals?window=${w}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                  <Bell className="size-4 text-orange-600" /> <strong className="min-w-6 tabular-nums">{n}</strong> <span className="flex-1">Agreements {label}</span> <ChevronRight className="size-4 text-slate-500" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={<span className="flex items-center gap-2"><Target className="size-5 text-brand-600" /> Operations Summary</span>} padded={false}>
          <dl className="divide-y divide-slate-100 text-sm">
            {([
              ['Avg. turnaround time', ops.turnaroundHours == null ? '—' : ops.turnaroundHours < 48 ? `${ops.turnaroundHours} h` : `${Math.round(ops.turnaroundHours / 24)} days`],
              ['Agent acceptance rate', ops.acceptanceRate == null ? '—' : `${ops.acceptanceRate}%`],
              ['Customer rating', ops.rating == null ? '—' : `${ops.rating} / 5`],
              ['Completion rate', ops.completionRate == null ? '—' : `${ops.completionRate}%`],
            ] as const).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between px-5 py-3"><dt>{k}</dt><dd className="rounded-md bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">{v}</dd></div>
            ))}
          </dl>
        </Card>
      </div>
    </>
  );
}
