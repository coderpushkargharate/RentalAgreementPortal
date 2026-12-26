'use client';

import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { Badge, EmptyState, ErrorState, PageHeader, PageSkeleton } from '@/components/ui';

type Zone = { pinCode: string; areas: string[]; city: string; total: number; open: number; completed: number; agents: number; available: number };

export default function AreasPage() {
  const { data, error, reload } = useApi<{ items: Zone[] }>('/api/admin/areas');
  return (
    <>
      <PageHeader title="Service Areas / Zones" subtitle="Bookings and agent coverage for each PIN code. An agent's PIN codes are edited on their profile." />
      {error ? <ErrorState message={error.message} onRetry={reload} /> : !data ? <PageSkeleton /> : (
        <div className="card overflow-hidden">
          {data.items.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>PIN code</th><th>Area</th><th>Bookings</th><th>Awaiting agent</th><th>Completed</th><th>Agents</th><th>Coverage</th></tr></thead>
                <tbody>
                  {data.items.map((z) => (
                    <tr key={z.pinCode}>
                      <td><Link href={`/admin/enquiries?pinCode=${z.pinCode}`} className="font-semibold text-brand-700 hover:underline">{z.pinCode}</Link></td>
                      <td>{[z.areas.join(', '), z.city].filter(Boolean).join(' · ')}</td>
                      <td>{z.total}</td><td>{z.open}</td><td>{z.completed}</td><td>{z.agents}</td>
                      <td>{!z.agents ? <Badge tone="red">No agent</Badge> : z.available ? <Badge tone="green">{z.available} available</Badge> : <Badge tone="amber">None available now</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="No zones yet" body="Zones appear once bookings arrive or agents add PIN codes." icon={<MapPin className="size-6" />} />}
        </div>
      )}
    </>
  );
}
