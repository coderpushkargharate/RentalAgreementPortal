'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { cx } from '../ui';

export function ScreenHeader({ title, back = '/agent', action }: { title: string; back?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2 print:hidden">
      <Link href={back} className="-ml-2 justify-self-start rounded-lg p-2 text-slate-800 hover:bg-white" aria-label="Back"><ArrowLeft className="size-5" /></Link>
      <h1 className="text-center text-lg font-bold">{title}</h1>
      <div className="justify-self-end">{action}</div>
    </div>
  );
}

export function Segmented<K extends string>({ options, value, onChange, label }: { options: readonly (readonly [K, string])[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <div className="mb-4 flex rounded-xl border border-slate-200 bg-white p-1 print:hidden" role="group" aria-label={label}>
      {options.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={cx('flex-1 rounded-lg px-2 py-2 text-sm font-semibold', value === k ? 'bg-brand-600 text-white' : 'text-slate-700 hover:bg-slate-50')}>{l}</button>
      ))}
    </div>
  );
}

export function RowLink({ href, icon, title, sub, external }: { href: string; icon: ReactNode; title: ReactNode; sub?: ReactNode; external?: boolean }) {
  const cls = 'card flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50';
  const body = (
    <>
      <span className="grid size-9 shrink-0 place-items-center text-brand-700">{icon}</span>
      <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">{title}</span>{sub && <span className="block truncate text-sm text-slate-600">{sub}</span>}</span>
      <ChevronRight className="size-5 shrink-0 text-slate-500" />
    </>
  );
  return external ? <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className={cls}>{body}</a> : <Link href={href} className={cls}>{body}</Link>;
}

export type PeriodEarnings = { amount: number; completed: number; cancelled: number; average: number };
export type Quality = { total: number; completed: number; cancelled: number; acceptanceRate: number | null; cancellationRate: number | null; rating: number | null; ratingCount: number };
export type AgentStats = {
  earnings: Record<'today' | 'week' | 'month', PeriodEarnings>;
  performance: Record<'month' | 'all', Quality>;
  since: Record<'today' | 'week' | 'month', string>;
  jobs: { id: string; enquiryId: string; amount: number; completedAt: string; customerName: string; locality: string }[];
};
