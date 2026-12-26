'use client';

import { useState } from 'react';
import { BriefcaseBusiness, CircleCheck, CircleX, Percent, ThumbsUp } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { ScreenHeader, Segmented, type AgentStats } from '@/components/agent/parts';
import { ErrorState, PageSkeleton } from '@/components/ui';

export default function Performance() {
  const { data, error, reload } = useApi<AgentStats>('/api/agent/performance');
  const [period, setPeriod] = useState<'month' | 'all'>('month');
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const p = data.performance[period];
  const C = 2 * Math.PI * 66;
  const pct = (v: number | null) => (v == null ? '—' : `${v}%`);
  const tiles = [
    { label: 'Total Jobs', value: p.total, icon: BriefcaseBusiness, cls: 'text-violet-700' },
    { label: 'Completed', value: p.completed, icon: CircleCheck, cls: 'text-emerald-700' },
    { label: 'Acceptance', value: pct(p.acceptanceRate), icon: ThumbsUp, cls: 'text-brand-700' },
    { label: 'Cancelled', value: p.cancelled, icon: CircleX, cls: 'text-rose-700' },
    { label: 'Cancellation', value: pct(p.cancellationRate), icon: Percent, cls: 'text-orange-700' },
  ];
  return (
    <>
      <ScreenHeader title="My Performance" />
      <Segmented label="Period" value={period} onChange={setPeriod} options={[['month', 'This Month'], ['all', 'All Time']]} />
      <div className="my-6 flex justify-center">
        <svg viewBox="0 0 160 160" className="size-48" role="img" aria-label={p.rating == null ? 'No ratings yet' : `Rating ${p.rating} out of 5`}>
          <circle cx="80" cy="80" r="66" fill="none" stroke="#dcefe3" strokeWidth="14" />
          {p.rating != null && <circle cx="80" cy="80" r="66" fill="none" stroke="#15a34a" strokeWidth="14" strokeDasharray={`${(p.rating / 5) * C} ${C}`} transform="rotate(-90 80 80)" />}
          <text x="80" y="82" textAnchor="middle" fontSize="28" fontWeight="800" fill="#0f172a">{p.rating ?? '—'}{p.rating != null && <tspan fontSize="15">/5</tspan>}</text>
          <text x="80" y="102" textAnchor="middle" fontSize="12" fill="#475569">{p.ratingCount ? `${p.ratingCount} rating${p.ratingCount === 1 ? '' : 's'}` : 'No ratings yet'}</text>
        </svg>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {tiles.map((t) => <div key={t.label} className="card p-4 text-center"><t.icon className={`mx-auto size-6 ${t.cls}`} /><p className="mt-1.5 font-display text-xl font-bold">{t.value}</p><p className="text-sm text-slate-600">{t.label}</p></div>)}
      </div>
    </>
  );
}
