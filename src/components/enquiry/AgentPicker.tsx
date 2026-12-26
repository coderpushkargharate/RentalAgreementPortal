'use client';

import { CheckCircle2, Star, Zap } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { Avatar, Notice, Skeleton, cx } from '../ui';

export type ChoosableAgent = { agentId: string; name: string; photoUrl: string | null; available: boolean; distanceKm: number; completed: number; rating: number | null };
type Place = { lat: number; lng: number; pinCode?: string; area?: string; city?: string };

/** Pick one agent near the property, or (with `allowAuto`) leave it to the nearest available one. */
export function AgentPicker({ place, value, onChange, allowAuto }: { place: Place; value: string | null; onChange: (id: string | null, name?: string) => void; allowAuto?: boolean }) {
  const q = new URLSearchParams({ lat: String(place.lat), lng: String(place.lng), pinCode: place.pinCode || '', area: place.area || '', city: place.city || '' });
  const { data, error, loading } = useApi<ChoosableAgent[]>(`/api/agents/nearby?${q}`);
  const row = (on: boolean, disabled = false) => cx('flex w-full items-center gap-3 rounded-xl border p-3 text-left', on ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'border-slate-200 bg-white', disabled ? 'cursor-not-allowed opacity-60' : 'hover:border-brand-400');
  return (
    <div className="space-y-2" role="radiogroup" aria-label="Choose your agent">
      {allowAuto && (
        <button type="button" role="radio" aria-checked={!value} onClick={() => onChange(null)} className={row(!value)}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-700"><Zap className="size-5" /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">Any nearby agent (fastest)</span><span className="block text-sm text-slate-600">The nearest available agent is found for you.</span></span>
          {!value && <CheckCircle2 className="size-5 shrink-0 text-brand-600" />}
        </button>
      )}
      {loading && !data && <Skeleton className="h-16" />}
      {error && <Notice tone="amber">{error.message}</Notice>}
      {data?.length === 0 && <p className="px-1 text-sm text-slate-600">No agents are listed near this property yet. Our team will assign one for you.</p>}
      {data?.map((a) => {
        const on = value === a.agentId;
        return (
          <button key={a.agentId} type="button" role="radio" aria-checked={on} disabled={!a.available} onClick={() => onChange(a.agentId, a.name)} className={row(on, !a.available)}>
            <Avatar name={a.name} src={a.photoUrl} className="size-10" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-slate-900">{a.name}</span>
              <span className="flex flex-wrap items-center gap-x-2 text-sm text-slate-600">
                <span>~{a.distanceKm} km</span>
                {a.rating != null && <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-accent-400 text-accent-400" /> {a.rating}</span>}
                <span>{a.completed} job{a.completed === 1 ? '' : 's'} done</span>
              </span>
            </span>
            {on ? <CheckCircle2 className="size-5 shrink-0 text-brand-600" /> : <span className={cx('text-xs font-semibold', a.available ? 'text-emerald-700' : 'text-slate-500')}>{a.available ? 'Available' : 'Offline'}</span>}
          </button>
        );
      })}
    </div>
  );
}
