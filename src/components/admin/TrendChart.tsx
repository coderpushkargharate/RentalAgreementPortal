'use client';

import { useState } from 'react';
import { inr } from '@/lib/format';
import { cx } from '../ui';

export type TrendPoint = { date: string; bookings: number; revenue: number; completed: number };
type Metric = 'bookings' | 'revenue' | 'completed';
const METRICS: { key: Metric; label: string }[] = [
  { key: 'bookings', label: 'Bookings' },
  { key: 'revenue', label: 'Revenue' },
  { key: 'completed', label: 'Completed' },
];
const day = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Round up to a readable axis maximum that splits into 4 whole steps. */
function niceMax(v: number) {
  if (v <= 4) return 4;
  const mag = 10 ** Math.floor(Math.log10(v));
  const step = [1, 2, 4, 6, 8, 10].find((m) => m * mag >= v)! * mag;
  return Math.ceil(step / 4) * 4;
}

/** One metric at a time as a single-series area chart (never two scales on one axis). */
export function TrendChart({ data }: { data: TrendPoint[] }) {
  const [metric, setMetric] = useState<Metric>('bookings');
  const [hover, setHover] = useState<number | null>(null);
  const label = METRICS.find((m) => m.key === metric)!.label;
  const fmt = (v: number) => (metric === 'revenue' ? inr(v) : String(v));
  const values = data.map((d) => d[metric]);
  const max = niceMax(Math.max(0, ...values));
  const W = 640;
  const H = 210;
  const pad = { l: metric === 'revenue' ? 58 : 34, r: 14, t: 12, b: 26 };
  const x = (i: number) => pad.l + ((W - pad.l - pad.r) * i) / Math.max(1, data.length - 1);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const every = Math.ceil(data.length / 7);
  const h = hover != null ? data[hover] : null;

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <div className="inline-flex rounded-full border border-slate-200 p-0.5" role="group" aria-label="Metric">
          {METRICS.map((m) => (
            <button key={m.key} type="button" aria-pressed={metric === m.key} onClick={() => setMetric(m.key)} className={cx('rounded-full px-3.5 py-1 text-xs font-semibold', metric === m.key ? 'bg-brand-600 text-white' : 'text-slate-700 hover:bg-slate-100')}>
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-pan-y"
          role="img"
          aria-label={`${label} per day, last ${data.length} days. Total ${fmt(values.reduce((s, v) => s + v, 0))}.`}
          onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * W;
            const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (data.length - 1));
            setHover(Math.min(data.length - 1, Math.max(0, i)));
          }}
        >
          {[0, 1, 2, 3, 4].map((k) => (
            <g key={k}>
              <line x1={pad.l} x2={W - pad.r} y1={y((max * k) / 4)} y2={y((max * k) / 4)} stroke="#e2e8f0" />
              <text x={pad.l - 8} y={y((max * k) / 4) + 3.5} textAnchor="end" fontSize="11" fill="#475569">{fmt((max * k) / 4)}</text>
            </g>
          ))}
          <path d={`${line}L${x(data.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill="#1259f0" fillOpacity="0.12" />
          <path d={line} fill="none" stroke="#1259f0" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {data.map((d, i) => (data.length - 1 - i) % every === 0 && (
            <text key={d.date} x={x(i)} y={H - 7} textAnchor={i === data.length - 1 ? 'end' : 'middle'} fontSize="11" fill="#475569">{day(d.date)}</text>
          ))}
          {hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={y(0)} stroke="#94a3b8" />
              <circle cx={x(hover)} cy={y(values[hover])} r="5" fill="#1259f0" stroke="#fff" strokeWidth="2" />
            </g>
          )}
        </svg>
        {h && hover != null && (
          <div className="pointer-events-none absolute top-1 rounded-lg bg-navy-900 px-3 py-1.5 text-center text-xs text-white shadow-pop" style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${hover > data.length / 2 ? '-108%' : '8%'})` }}>
            <p className="font-bold">{fmt(h[metric])} {metric !== 'revenue' && label.toLowerCase()}</p>
            <p>{day(h.date)}</p>
          </div>
        )}
      </div>
      <details className="mt-2 text-xs text-slate-600">
        <summary className="cursor-pointer font-medium">View as table</summary>
        <div className="mt-2 max-h-48 overflow-auto">
          <table className="w-full text-left tabular-nums">
            <thead><tr><th className="py-1">Date</th><th>Bookings</th><th>Revenue</th><th>Completed</th></tr></thead>
            <tbody>{data.map((d) => <tr key={d.date} className="border-t border-slate-100"><td className="py-1">{day(d.date)}</td><td>{d.bookings}</td><td>{inr(d.revenue)}</td><td>{d.completed}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
