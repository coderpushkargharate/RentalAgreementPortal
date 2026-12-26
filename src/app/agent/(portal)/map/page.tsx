'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MapPin, Navigation } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { directionsUrl, type LatLng } from '@/lib/geo';
import { date } from '@/lib/format';
import { ScreenHeader } from '@/components/agent/parts';
import { MapView } from '@/components/maps/MapView';
import { EmptyState, ErrorState, PageSkeleton, StatusBadge, cx } from '@/components/ui';

type Job = { id: string; enquiryId: string; status: string; customerName: string; address: string; area?: string; city: string; visitDate: string; location: LatLng | null };

export default function AgentMap() {
  const { data, error, reload } = useApi<{ assigned?: Job[] } | null>('/api/agent/dashboard', { pollMs: 60_000 });
  const [picked, setPicked] = useState<string | null>(null);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const jobs = (data.assigned || []).filter((j) => j.location && !['completed', 'cancelled'].includes(j.status));
  const job = jobs.find((j) => j.id === picked) || jobs[0];
  return (
    <>
      <ScreenHeader title="Navigate to Customer" />
      {!job ? <div className="card"><EmptyState title="No customer visits" body="Accepted jobs appear on the map." icon={<MapPin className="size-6" />} /></div> : (
        <div className="space-y-4">
          <MapView className="h-96" markers={jobs.map((j) => ({ id: j.id, position: j.location!, kind: j.id === job.id ? 'property' : 'candidate', title: j.enquiryId, onClick: () => setPicked(j.id) }))} />
          <div className="card p-4">
            <p className="flex gap-3">
              <MapPin className="size-6 shrink-0 text-brand-600" />
              <span><strong className="block">{job.customerName}</strong><span className="text-sm text-slate-600">{job.address}, {[job.area, job.city].filter(Boolean).join(', ')}</span></span>
            </p>
            <a href={directionsUrl(job.location!)} target="_blank" rel="noreferrer" className="mt-4 flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-600 font-semibold text-white hover:bg-brand-700"><Navigation className="size-5" /> Navigate in Maps</a>
          </div>
          <ul className="space-y-2">
            {jobs.map((j) => (
              <li key={j.id} className={cx('card flex items-center gap-3 p-3', j.id === job.id && 'border-brand-500')}>
                <button onClick={() => setPicked(j.id)} aria-pressed={j.id === job.id} className="min-w-0 flex-1 text-left"><span className="flex flex-wrap items-center gap-2 font-semibold">{j.enquiryId} <StatusBadge status={j.status} /></span><span className="text-sm text-slate-600">{j.area || j.city} · {date(j.visitDate)}</span></button>
                <Link href={`/agent/enquiries/${j.id}`} className="text-sm font-semibold text-brand-700 hover:underline">Open</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
