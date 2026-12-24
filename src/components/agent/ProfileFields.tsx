'use client';

import type { LatLng } from '@/lib/geo';
import { LocationPicker } from '../maps/LocationPicker';
import { Field, Input, Textarea, cx } from '../ui';

export interface AgentProfileForm {
  address: string;
  city: string;
  serviceAreas: string;
  pinCodes: string;
  base: LatLng | null;
  workingHours: { start: string; end: string; days: number[] };
}

export const emptyAgentProfile = (): AgentProfileForm => ({
  address: '',
  city: '',
  serviceAreas: '',
  pinCodes: '',
  base: null,
  workingHours: { start: '09:00', end: '19:00', days: [1, 2, 3, 4, 5, 6] },
});

export function profilePayload(f: AgentProfileForm) {
  return {
    address: f.address,
    city: f.city,
    serviceAreas: f.serviceAreas,
    pinCodes: f.pinCodes,
    baseLat: f.base?.lat,
    baseLng: f.base?.lng,
    workingHours: f.workingHours,
  };
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function AgentProfileFields({ value, onChange, errors = {} }: { value: AgentProfileForm; onChange: (v: AgentProfileForm) => void; errors?: Record<string, string> }) {
  const set = (p: Partial<AgentProfileForm>) => onChange({ ...value, ...p });
  return (
    <div className="space-y-4">
      <Textarea label="Your address" required rows={2} value={value.address} onChange={(e) => set({ address: e.target.value })} error={errors.address} />
      <Input label="City" required value={value.city} onChange={(e) => set({ city: e.target.value })} error={errors.city} />
      <Field label="Base location" required hint="Where you usually start from. Used to find enquiries near you." error={errors.baseLat}>
        <LocationPicker value={value.base} onChange={(p) => set({ base: { lat: p.lat, lng: p.lng } })} onResolved={(a) => onChange({ ...value, city: value.city || a.city || '' })} heightClass="h-56" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Service areas" placeholder="Kothrud, Karve Nagar, Warje" hint="Comma separated localities you cover" value={value.serviceAreas} onChange={(e) => set({ serviceAreas: e.target.value })} error={errors.serviceAreas} />
        <Input label="PIN codes" placeholder="411038, 411052" hint="Comma separated" value={value.pinCodes} onChange={(e) => set({ pinCodes: e.target.value })} error={errors.pinCodes} />
      </div>
      <Field label="Working hours">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <input type="time" className="input w-auto" value={value.workingHours.start} onChange={(e) => set({ workingHours: { ...value.workingHours, start: e.target.value } })} aria-label="Start time" />
            <span className="text-sm text-slate-500">to</span>
            <input type="time" className="input w-auto" value={value.workingHours.end} onChange={(e) => set({ workingHours: { ...value.workingHours, end: e.target.value } })} aria-label="End time" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((d, i) => {
              const on = value.workingHours.days.includes(i);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ workingHours: { ...value.workingHours, days: on ? value.workingHours.days.filter((x) => x !== i) : [...value.workingHours.days, i].sort() } })}
                  className={cx('rounded-lg px-3 py-1.5 text-sm font-semibold ring-1 transition', on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-600 ring-slate-300')}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>
      </Field>
    </div>
  );
}
