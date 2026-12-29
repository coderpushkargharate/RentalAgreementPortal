'use client';

import { useState, type ReactNode } from 'react';
import { CheckCircle2, Clock, FileText, IndianRupee, Plus, RefreshCw } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { inr } from '@/lib/format';
import { LinkButton, cx } from '../ui';
import { AgreementsTable } from './AgreementsTable';

type Data = { total: number; completed: number; inProcess: number; paymentPending: number; received: number; pendingAmount: number; amount: number };

function Stat({ icon, tone, value, label }: { icon: ReactNode; tone: string; value: ReactNode; label: string }) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span className={cx('grid size-12 shrink-0 place-items-center rounded-full', tone)}>{icon}</span>
      <div><p className="font-display text-2xl font-extrabold text-slate-900">{value}</p><p className="text-sm text-slate-600">{label}</p></div>
    </div>
  );
}

export function Overview({ name }: { name: string }) {
  const [period, setPeriod] = useState('all');
  const { data: d } = useApi<Data>(`/api/account/overview?period=${period}`, { pollMs: 60_000 });
  const n = (v?: number) => v ?? '–';
  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-3xl font-extrabold">Hello, {name.split(' ')[0]} 👋</h1><p className="text-slate-600">Here&apos;s your rent agreement overview.</p></div>
        <div className="flex flex-wrap gap-2">
          <select className="input w-auto" aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value)}><option value="all">All time</option><option value="month">This Month</option><option value="year">This Year</option></select>
          <LinkButton href="/enquiry/new"><Plus className="size-4" /> Book New Agreement</LinkButton>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[repeat(4,1fr)_2fr]">
        <Stat icon={<FileText className="size-6" />} tone="bg-brand-100 text-brand-600" value={n(d?.total)} label="Total Agreements" />
        <Stat icon={<CheckCircle2 className="size-6" />} tone="bg-emerald-100 text-emerald-700" value={n(d?.completed)} label="Completed" />
        <Stat icon={<RefreshCw className="size-6" />} tone="bg-violet-100 text-violet-700" value={n(d?.inProcess)} label="In Process" />
        <Stat icon={<Clock className="size-6" />} tone="bg-accent-100 text-accent-600" value={n(d?.paymentPending)} label="Payment Pending" />
        <div className="card flex flex-wrap items-center gap-x-6 gap-y-3 p-4 sm:col-span-2 xl:col-span-1">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-600"><IndianRupee className="size-6" /></span>
          {([['Total Amount', d?.amount, 'text-slate-900'], ['Received', d?.received, 'text-emerald-700'], ['Pending', d?.pendingAmount, 'text-rose-600']] as const).map(([l, v, c]) => (
            <div key={l}><p className={cx('font-display text-xl font-extrabold', c)}>{v == null ? '–' : inr(v)}</p><p className="text-sm text-slate-600">{l}</p></div>
          ))}
        </div>
      </div>
      <AgreementsTable />
    </div>
  );
}
