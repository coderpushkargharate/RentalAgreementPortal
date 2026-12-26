'use client';

import { useState } from 'react';

type Counts = { completed: number; active: number; drafts: number; open: number; cancelled: number };
const PARTS: { key: keyof Counts; label: string; color: string }[] = [
  { key: 'completed', label: 'Completed', color: '#15a34a' },
  { key: 'active', label: 'In progress', color: '#2563eb' },
  { key: 'open', label: 'Awaiting agent', color: '#f08c00' },
  { key: 'drafts', label: 'Draft ready', color: '#7c5cff' },
  { key: 'cancelled', label: 'Cancelled', color: '#e5383b' },
];

/** Part-to-whole of the period's bookings; every slice is also listed with its value. */
export function StatusDonut({ counts }: { counts: Counts }) {
  const [hover, setHover] = useState<keyof Counts | null>(null);
  const total = PARTS.reduce((s, p) => s + counts[p.key], 0);
  const R = 60;
  const C = 2 * Math.PI * R;
  const slices = PARTS.map((p, i) => ({ ...p, len: total ? (counts[p.key] / total) * C : 0, start: total ? (PARTS.slice(0, i).reduce((s, q) => s + counts[q.key], 0) / total) * C : 0 }));
  const many = slices.filter((s) => s.len > 0).length > 1;
  const shown = PARTS.find((p) => p.key === hover);
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <svg viewBox="0 0 160 160" className="size-40 shrink-0" role="img" aria-label={`Booking status, ${total} total`}>
        <circle cx="80" cy="80" r={R} fill="none" stroke="#e2e8f0" strokeWidth="22" />
        <g transform="rotate(-90 80 80)">
          {slices.map((s) => s.len > 0 && (
            <circle key={s.key} cx="80" cy="80" r={R} fill="none" stroke={s.color} strokeWidth={hover === s.key ? 26 : 22} strokeDasharray={`${Math.max(1, s.len - (many ? 2 : 0))} ${C}`} strokeDashoffset={-s.start} onPointerEnter={() => setHover(s.key)} onPointerLeave={() => setHover(null)} />
          ))}
        </g>
        <text x="80" y="82" textAnchor="middle" fontSize="26" fontWeight="800" fill="#0f172a">{shown ? counts[shown.key] : total}</text>
        <text x="80" y="99" textAnchor="middle" fontSize="11" fill="#475569">{shown?.label || 'Total'}</text>
      </svg>
      <ul className="w-full min-w-0 space-y-2.5 text-sm">
        {PARTS.map((p) => (
          <li key={p.key} className="flex items-center gap-2" onPointerEnter={() => setHover(p.key)} onPointerLeave={() => setHover(null)}>
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
            <span className="min-w-0 flex-1 text-slate-700">{p.label}</span>
            <span className="font-semibold whitespace-nowrap text-slate-900 tabular-nums">{counts[p.key]} <span className="font-normal text-slate-500">({total ? Math.round((counts[p.key] / total) * 100) : 0}%)</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
