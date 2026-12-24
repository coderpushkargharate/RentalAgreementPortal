'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { inr } from '@/lib/format';
import { Button, Card, EmptyState, ErrorState, PageHeader, PageSkeleton, StatCard } from '@/components/ui';

type Report = {
  range: { from: string; to: string };
  byStatus: { status: string; label: string; count: number }[];
  byCity: { city: string; count: number; completed: number }[];
  byDay: { date: string; count: number }[];
  agents: { agentId: string; name: string; city?: string; assigned: number; completed: number; cancelled: number; completionRate: number; rating: number | null; commission: number; revenue: number }[];
  timing: { avgMinutesToAccept: number | null; avgHoursToComplete: number | null };
  money: { revenue: number; commission: number; quoted: number };
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

export default function Reports() {
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 29 * 86400_000)));
  const [to, setTo] = useState(() => iso(new Date()));
  const { data, error, loading, reload } = useApi<Report>(`/api/admin/reports?from=${from}&to=${to}`);
  const totalEnq = data?.byStatus.reduce((s, x) => s + x.count, 0) || 0;
  const maxCity = Math.max(1, ...(data?.byCity.map((c) => c.count) || [1]));

  return (
    <>
      <PageHeader
        title="Reports"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" className="input w-auto" value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
            <input type="date" className="input w-auto" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="To" />
            <a href={`/api/admin/reports?format=csv&from=${from}&to=${to}`}><Button variant="outline" type="button"><Download className="size-4" /> CSV</Button></a>
          </div>
        }
      />
      {loading && !data ? (
        <PageSkeleton />
      ) : error || !data ? (
        <ErrorState message={error?.message} onRetry={reload} />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Enquiries" value={totalEnq} />
            <StatCard label="Revenue collected" value={inr(data.money.revenue)} tone="green" hint={`Quoted ${inr(data.money.quoted)}`} />
            <StatCard label="Agent commission" value={inr(data.money.commission)} tone="amber" />
            <StatCard label="Avg time to accept" value={data.timing.avgMinutesToAccept != null ? `${data.timing.avgMinutesToAccept} min` : '—'} tone="blue" hint={data.timing.avgHoursToComplete != null ? `${data.timing.avgHoursToComplete} h to complete` : undefined} />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="By status">
              {data.byStatus.length ? (
                <ul className="space-y-2.5">
                  {data.byStatus.map((s) => (
                    <li key={s.status} className="grid grid-cols-[140px_1fr_40px] items-center gap-3 text-sm">
                      <span className="truncate text-slate-600">{s.label}</span>
                      <span className="h-2.5 rounded-full bg-slate-100"><span className="block h-full rounded-full bg-brand-500" style={{ width: `${(s.count / totalEnq) * 100}%` }} /></span>
                      <span className="text-right font-semibold tabular-nums">{s.count}</span>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState title="No data in range" />}
            </Card>
            <Card title="By city">
              {data.byCity.length ? (
                <ul className="space-y-2.5">
                  {data.byCity.slice(0, 12).map((c) => (
                    <li key={c.city} className="grid grid-cols-[140px_1fr_70px] items-center gap-3 text-sm">
                      <span className="truncate text-slate-600">{c.city}</span>
                      <span className="h-2.5 rounded-full bg-slate-100"><span className="block h-full rounded-full bg-brand-500" style={{ width: `${(c.count / maxCity) * 100}%` }} /></span>
                      <span className="text-right tabular-nums"><span className="font-semibold">{c.count}</span> <span className="text-xs text-slate-500">({c.completed} done)</span></span>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState title="No data in range" />}
            </Card>
          </div>
          <Card title="Agent performance" padded={false}>
            {data.agents.length ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Agent</th><th>Assigned</th><th>Completed</th><th>Completion</th><th>Cancelled</th><th>Rating</th><th>Revenue</th><th>Commission</th></tr></thead>
                  <tbody>
                    {data.agents.map((a) => (
                      <tr key={a.agentId}>
                        <td className="font-medium">{a.name}<span className="block text-xs text-slate-500">{a.city}</span></td>
                        <td>{a.assigned}</td>
                        <td>{a.completed}</td>
                        <td>{a.completionRate}%</td>
                        <td>{a.cancelled}</td>
                        <td>{a.rating ?? '—'}</td>
                        <td>{inr(a.revenue)}</td>
                        <td>{inr(a.commission)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState title="No assigned enquiries in range" />}
          </Card>
        </div>
      )}
    </>
  );
}
