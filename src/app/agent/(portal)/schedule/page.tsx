'use client';

import Link from 'next/link';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { VISIT_SLOTS, VISIT_SLOT_LABELS } from '@/lib/constants';
import { date } from '@/lib/format';
import { ScreenHeader } from '@/components/agent/parts';
import { Card, EmptyState, ErrorState, PageSkeleton, StatusBadge } from '@/components/ui';

type Job = { id: string; enquiryId: string; status: string; customerName: string; area?: string; city: string; visitDate: string; visitSlot: (typeof VISIT_SLOTS)[number] };

export default function Schedule() {
  const { data, error, reload } = useApi<{ assigned?: Job[] } | null>('/api/agent/dashboard', { pollMs: 60_000 });
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const jobs = (data.assigned || [])
    .filter((j) => ['accepted', 'on_the_way', 'arrived', 'in_progress'].includes(j.status))
    .sort((a, b) => a.visitDate.localeCompare(b.visitDate) || VISIT_SLOTS.indexOf(a.visitSlot) - VISIT_SLOTS.indexOf(b.visitSlot));
  const days = [...new Set(jobs.map((j) => j.visitDate))];
  return (
    <>
      <ScreenHeader title="Schedule" />
      {days.length ? (
        <div className="space-y-4">
          {days.map((d) => (
            <Card key={d} title={date(d)} padded={false}>
              <ul className="divide-y divide-slate-100">
                {jobs.filter((j) => j.visitDate === d).map((j) => (
                  <li key={j.id}>
                    <Link href={`/agent/enquiries/${j.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-brand-700">{VISIT_SLOT_LABELS[j.visitSlot]}</span>
                        <span className="my-1 flex flex-wrap items-center gap-2 font-semibold">{j.enquiryId} <StatusBadge status={j.status} /></span>
                        <span className="block text-sm text-slate-600">{j.customerName} · {j.area || j.city}</span>
                      </span>
                      <ChevronRight className="size-5 text-slate-500" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      ) : <div className="card"><EmptyState title="No upcoming visits" icon={<CalendarDays className="size-6" />} /></div>}
    </>
  );
}
