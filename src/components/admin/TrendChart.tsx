'use client';

import { useState } from 'react';

type Point = { date: string; enquiries: number; completed: number };

/** Lightweight SVG column chart: enquiries per day with completed overlay. */
export function TrendChart({ data }: { data: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.enquiries));
  const nice = Math.max(4, Math.ceil(max / 4) * 4);
  const W = 640;
  const H = 200;
  const pad = { l: 28, r: 8, t: 12, b: 24 };
  const cw = (W - pad.l - pad.r) / data.length;
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / nice);
  const total = data.reduce((s, d) => s + d.enquiries, 0);
  if (!total) return <p className="py-10 text-center text-sm text-slate-500">No enquiries in the last 14 days.</p>;
  const h = hover != null ? data[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Enquiries over the last ${data.length} days: ${total} total`}>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={y(nice * f)} y2={y(nice * f)} stroke="#e2e8f0" strokeDasharray={f ? '3 3' : undefined} />
            <text x={pad.l - 6} y={y(nice * f) + 3} textAnchor="end" fontSize="10" fill="#94a3b8">
              {Math.round(nice * f)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + i * cw + cw * 0.18;
          const w = cw * 0.64;
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={pad.l + i * cw} y={pad.t} width={cw} height={H - pad.t - pad.b} fill={hover === i ? '#f1f5f9' : 'transparent'} />
              <rect x={x} y={y(d.enquiries)} width={w} height={y(0) - y(d.enquiries)} rx={3} fill="#7ccdc0" />
              <rect x={x} y={y(d.completed)} width={w} height={y(0) - y(d.completed)} rx={3} fill="#1d766d" />
              {(i % 2 === 0 || data.length <= 7) && (
                <text x={pad.l + i * cw + cw / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="#64748b">
                  {new Date(d.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-brand-300" /> Enquiries</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-brand-600" /> Completed</span>
        {h && <span className="ml-auto font-medium text-slate-800">{new Date(h.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}: {h.enquiries} enquiries · {h.completed} completed</span>}
      </div>
    </div>
  );
}
