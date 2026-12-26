'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, CircleCheck, Download, Wallet } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { date, inr } from '@/lib/format';
import { RowLink, ScreenHeader, Segmented, type AgentStats } from '@/components/agent/parts';
import { Button, Card, EmptyState, ErrorState, PageSkeleton } from '@/components/ui';

type Period = 'today' | 'week' | 'month';
const LABEL: Record<Period, string> = { today: 'Today', week: 'This Week', month: 'This Month' };

export default function Earnings() {
  const { data, error, reload } = useApi<AgentStats>('/api/agent/performance');
  const [period, setPeriod] = useState<Period>('today');
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const e = data.earnings[period];
  const jobs = data.jobs.filter((j) => new Date(j.completedAt) >= new Date(data.since[period]));
  return (
    <>
      <ScreenHeader title="My Earnings" />
      <Segmented label="Period" value={period} onChange={setPeriod} options={[['today', LABEL.today], ['week', LABEL.week], ['month', LABEL.month]]} />
      <div className="space-y-4">
        <p className="hidden text-lg font-bold print:block">Legalwing – Earnings Statement ({LABEL[period]}, from {date(data.since[period])})</p>
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <div><p className="font-display text-3xl font-extrabold text-slate-900">{inr(e.amount)}</p><p className="text-sm text-slate-700">{LABEL[period]}&apos;s earnings</p></div>
          <Wallet className="size-10 text-emerald-700" />
        </div>
        <div className="grid grid-cols-3 gap-2.5 text-center">
          {([[e.completed, 'Completed'], [e.cancelled, 'Cancelled'], [inr(e.average), 'Avg./Job']] as const).map(([v, l]) => <div key={l} className="card p-3"><p className="font-display text-xl font-bold">{v}</p><p className="text-sm text-slate-600">{l}</p></div>)}
        </div>
        <Card title="Completed Jobs" padded={false}>
          {jobs.length ? (
            <ul className="divide-y divide-slate-100">
              {jobs.map((j) => (
                <li key={j.id}>
                  <Link href={`/agent/enquiries/${j.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                    <CircleCheck className="size-5 text-emerald-700" />
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{j.enquiryId}</span><span className="text-sm text-slate-600">{j.locality} · {date(j.completedAt)}</span></span>
                    <strong>{inr(j.amount)}</strong><ChevronRight className="size-4 text-slate-500 print:hidden" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No completed jobs in this period" />}
        </Card>
        <Button size="lg" className="w-full print:hidden" onClick={() => window.print()}><Download className="size-5" /> Earnings Statement (PDF)</Button>
        <div className="print:hidden"><RowLink href="/agent/wallet" icon={<Wallet className="size-5" />} title="Payout & Wallet" sub="Request your earned commission" /></div>
      </div>
    </>
  );
}
