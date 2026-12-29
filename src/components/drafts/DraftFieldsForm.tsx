'use client';

import { DRAFT_FIELD_LABELS, DRAFT_NUMERIC, type DraftFields } from '@/lib/drafts/fields';
import { Input } from '../ui';

const GROUPS: [string, (keyof DraftFields)[]][] = [
  ['Owner', ['ownerName', 'ownerMobile', 'ownerAddress']],
  ['Tenant', ['tenantName', 'tenantMobile', 'tenantAddress']],
  ['Property', ['propertyAddress', 'area', 'city', 'pinCode']],
  ['Rent & terms', ['monthlyRent', 'securityDeposit', 'maintenanceAmount', 'durationMonths', 'lockInMonths', 'noticePeriodDays', 'startDate']],
];
const WIDE: (keyof DraftFields)[] = ['ownerAddress', 'tenantAddress', 'propertyAddress'];

export type DraftForm = Partial<Record<keyof DraftFields, string>>;
export const toForm = (f: DraftFields): DraftForm => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v == null ? '' : String(v)]));
export const fromForm = (f: DraftForm) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v.trim() !== '').map(([k, v]) => [k, DRAFT_NUMERIC.includes(k as keyof DraftFields) ? Number(v) : v!.trim()]));

export function DraftFieldsForm({ value, onChange, errors }: { value: DraftForm; onChange: (v: DraftForm) => void; errors: Record<string, string> }) {
  return (
    <div className="space-y-6">
      {GROUPS.map(([title, keys]) => (
        <fieldset key={title}>
          <legend className="mb-3 font-bold text-slate-900">{title}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {keys.map((k) => (
              <Input key={k} className={WIDE.includes(k) ? 'sm:col-span-2' : ''} label={DRAFT_FIELD_LABELS[k]} type={DRAFT_NUMERIC.includes(k) ? 'number' : k === 'startDate' ? 'date' : k.endsWith('Mobile') ? 'tel' : 'text'} min={DRAFT_NUMERIC.includes(k) ? 0 : undefined} value={value[k] || ''} onChange={(e) => onChange({ ...value, [k]: e.target.value })} error={errors[k]} />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
