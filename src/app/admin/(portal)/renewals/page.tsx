'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { date, inr, relative } from '@/lib/format';
import { useCan } from '@/components/admin/AdminContext';
import { useFilters } from '@/components/admin/useFilters';
import { Button, EmptyState, ErrorState, PageHeader, PageSkeleton, cx, useAction } from '@/components/ui';

type Row = { id: string; enquiryId: string; customerName: string; customerMobile: string; locality: string; monthlyRent: number; startDate: string; endDate: string; remindedAt: string | null };
type Data = { counts: { in30: number; in15: number; in7: number; expired: number }; items: Row[] };
const KEYS = ['window'] as const;

function Renewals() {
  const can = useCan();
  const { values, set } = useFilters(KEYS);
  const window = ['7', '15', '30', '90', 'expired'].includes(values.window) ? values.window : '30';
  const { data, error, reload } = useApi<Data>(`/api/admin/renewals?window=${window}`);
  const { busy, run } = useAction();
  const tabs = [['7', '7 days', data?.counts.in7], ['15', '15 days', data?.counts.in15], ['30', '30 days', data?.counts.in30], ['90', '90 days', undefined], ['expired', 'Expired', data?.counts.expired]] as const;
  return (
    <>
      <PageHeader title="Renewals & Reminders" subtitle="Signed agreements whose term is ending. Reminders go out on every notification channel you have configured." />
      <div className="mb-4 flex flex-wrap gap-2">
        {tabs.map(([k, label, n]) => (
          <button key={k} aria-pressed={window === k} onClick={() => set({ window: k })} className={cx('rounded-lg px-4 py-2 text-sm font-semibold', window === k ? 'bg-brand-600 text-white' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50')}>
            {label}{n != null && ` (${n})`}
          </button>
        ))}
      </div>
      {error ? <ErrorState message={error.message} onRetry={reload} /> : !data ? <PageSkeleton /> : (
        <div className="card overflow-hidden">
          {data.items.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Booking ID</th><th>Customer</th><th>Area</th><th>Rent</th><th>Ends on</th><th>Last reminder</th><th /></tr></thead>
                <tbody>
                  {data.items.map((r) => (
                    <tr key={r.id}>
                      <td><Link href={`/admin/enquiries/${r.id}`} className="font-semibold text-brand-700 hover:underline">{r.enquiryId}</Link></td>
                      <td>{r.customerName}<span className="block text-xs text-slate-500">{r.customerMobile}</span></td>
                      <td>{r.locality}</td>
                      <td>{inr(r.monthlyRent)}</td>
                      <td className="font-medium whitespace-nowrap">{date(r.endDate)}</td>
                      <td className="text-slate-500">{r.remindedAt ? relative(r.remindedAt) : 'Never'}</td>
                      <td className="text-right">
                        {can('enquiries.manage') && <Button size="sm" loading={busy === r.id} onClick={() => run(r.id, () => api(`/api/admin/renewals/${r.id}/remind`, { method: 'POST' }), 'Reminder recorded').then(reload)}><Bell className="size-3.5" /> Send reminder</Button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="No agreements in this window" icon={<Bell className="size-6" />} />}
        </div>
      )}
    </>
  );
}

export default function RenewalsPage() {
  return <Suspense><Renewals /></Suspense>;
}
