'use client';

import Link from 'next/link';
import { AlertTriangle, CalendarPlus, CheckCircle2, ClipboardList, Hourglass, IndianRupee, ShieldCheck, Truck, UserCheck, Users, XCircle } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { date, inr, relative } from '@/lib/format';
import { TrendChart } from '@/components/admin/TrendChart';
import { Card, EmptyState, ErrorState, PageHeader, PageSkeleton, StatCard, StatusBadge } from '@/components/ui';

type Row = { id: string; enquiryId: string; status: string; createdAt: string; customerName: string; city: string; area?: string; visitDate: string };
type Dash = {
  stats: Record<'total' | 'today' | 'pending' | 'manualQueue' | 'assigned' | 'accepted' | 'onTheWay' | 'completed' | 'cancelled' | 'totalAgents' | 'activeAgents' | 'pendingAgents' | 'revenue' | 'commission', number>;
  trend: { date: string; enquiries: number; completed: number }[];
  recent: Row[];
  manualQueue: Row[];
};

export default function AdminDashboard() {
  const { data, error, loading, reload } = useApi<Dash>('/api/admin/dashboard', { pollMs: 30_000 });
  if (loading && !data) return <PageSkeleton />;
  if (error || !data) return <ErrorState message={error?.message} onRetry={reload} />;
  const s = data.stats;
  return (
    <>
      <PageHeader title="Dashboard" subtitle="Live overview of enquiries, agents and revenue." />
      {s.manualQueue > 0 && (
        <Link href="/admin/enquiries?status=manual_queue" className="mb-5 flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-900 hover:bg-rose-100">
          <AlertTriangle className="size-5 shrink-0" />
          <span className="text-sm font-semibold">{s.manualQueue} enquir{s.manualQueue === 1 ? 'y needs' : 'ies need'} manual assignment — no agent accepted automatically.</span>
        </Link>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total enquiries" value={s.total} icon={<ClipboardList className="size-5" />} />
        <StatCard label="Today" value={s.today} icon={<CalendarPlus className="size-5" />} tone="blue" />
        <StatCard label="Awaiting agent" value={s.pending} icon={<Hourglass className="size-5" />} tone="amber" />
        <StatCard label="Assigned / active" value={s.assigned} icon={<UserCheck className="size-5" />} tone="violet" hint={`${s.accepted} accepted · ${s.onTheWay} on the way`} />
        <StatCard label="Completed" value={s.completed} icon={<CheckCircle2 className="size-5" />} tone="green" />
        <StatCard label="Cancelled" value={s.cancelled} icon={<XCircle className="size-5" />} tone="slate" />
        <StatCard label="Agents" value={s.totalAgents} icon={<Users className="size-5" />} tone="brand" hint={`${s.activeAgents} available now · ${s.pendingAgents} pending verification`} />
        <StatCard label="Revenue collected" value={inr(s.revenue)} icon={<IndianRupee className="size-5" />} tone="green" hint={`Agent commission ${inr(s.commission)}`} />
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card title="Enquiries — last 14 days">
          <TrendChart data={data.trend} />
        </Card>
        <Card title="Manual assignment queue" action={<Link href="/admin/enquiries?status=manual_queue" className="text-sm font-semibold text-brand-700 hover:underline">Open queue</Link>} padded={false}>
          {data.manualQueue.length ? (
            <ul className="divide-y divide-slate-100">
              {data.manualQueue.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/enquiries/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50">
                    <span className="min-w-0">
                      <span className="block font-semibold">{r.enquiryId}</span>
                      <span className="block truncate text-xs text-slate-500">{r.customerName} · {[r.area, r.city].filter(Boolean).join(', ')}</span>
                    </span>
                    <span className="text-xs whitespace-nowrap text-slate-500">{relative(r.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Queue is clear" body="Every enquiry is with an agent or being offered." icon={<ShieldCheck className="size-6" />} />
          )}
        </Card>
      </div>
      <Card className="mt-5" title="Recent enquiries" action={<Link href="/admin/enquiries" className="text-sm font-semibold text-brand-700 hover:underline">View all</Link>} padded={false}>
        {data.recent.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Enquiry</th><th>Customer</th><th>Locality</th><th>Visit</th><th>Status</th><th>Created</th></tr>
              </thead>
              <tbody>
                {data.recent.map((r) => (
                  <tr key={r.id}>
                    <td><Link className="font-semibold text-brand-700 hover:underline" href={`/admin/enquiries/${r.id}`}>{r.enquiryId}</Link></td>
                    <td>{r.customerName}</td>
                    <td>{[r.area, r.city].filter(Boolean).join(', ')}</td>
                    <td>{date(r.visitDate)}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td className="text-slate-500">{relative(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No enquiries yet" icon={<Truck className="size-6" />} />
        )}
      </Card>
    </>
  );
}
