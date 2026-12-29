'use client';

import { useState } from 'react';
import { useApi } from '@/lib/client/hooks';
import { Badge, EmptyState, ErrorState, Input, PageSkeleton, StatCard } from '../ui';

export type Attendance = { month: string; workingDays: number; leaveDays: number; minutes: number; days: { day: string; status: 'present' | 'leave'; firstInAt?: string; lastOutAt?: string | null; online: boolean; minutes: number; note?: string }[] };

export const hours = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;
const time = (d?: string | null) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—');
const thisMonth = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 7);

/** Month view of working time; `base` is the executive's own or the admin's endpoint. */
export function AttendanceView({ base, reloadKey = 0 }: { base: string; reloadKey?: number }) {
  const [now] = useState(thisMonth);
  const [month, setMonth] = useState(now);
  const { data, error, reload } = useApi<Attendance>(`${base}?month=${month}${reloadKey ? `&r=${reloadKey}` : ''}`, { pollMs: 60_000 });
  return (
    <div className="space-y-4">
      <Input type="month" label="Month" className="max-w-52" max={now} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      {error ? <ErrorState message={error.message} onRetry={reload} /> : !data ? <PageSkeleton /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-3"><StatCard label="Working Days" value={data.workingDays} tone="green" /><StatCard label="Total Hours" value={hours(data.minutes)} tone="blue" /><StatCard label="Leave Days" value={data.leaveDays} tone="amber" /></div>
          <div className="card overflow-hidden">
            {data.days.length ? (
              <div className="table-wrap"><table className="data-table"><thead><tr><th>Date</th><th>Status</th><th>First online</th><th>Last offline</th><th>Hours</th></tr></thead>
                <tbody>{[...data.days].reverse().map((d) => <tr key={d.day}><td className="font-semibold">{new Date(`${d.day}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', weekday: 'short', timeZone: 'UTC' })}</td><td><Badge tone={d.status === 'leave' ? 'amber' : d.online ? 'blue' : 'green'}>{d.status === 'leave' ? `Leave${d.note ? `: ${d.note}` : ''}` : d.online ? 'Online now' : 'Present'}</Badge></td><td>{time(d.firstInAt)}</td><td>{d.online ? '—' : time(d.lastOutAt)}</td><td>{d.status === 'leave' ? '—' : hours(d.minutes)}</td></tr>)}</tbody>
              </table></div>
            ) : <EmptyState title="No attendance this month" body="A working day starts when the executive goes online." />}
          </div>
        </>
      )}
    </div>
  );
}
