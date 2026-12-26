'use client';

import { useState } from 'react';
import { BellRing } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { OfferCard, type Offer } from '@/components/agent/OfferCard';
import { ScreenHeader, Segmented } from '@/components/agent/parts';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui';

type Sort = 'all' | 'near' | 'value';

export default function JobRequests() {
  const { data, error, reload } = useApi<{ offers?: Offer[] } | null>('/api/agent/dashboard', { pollMs: 15_000 });
  const [sort, setSort] = useState<Sort>('all');
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const offers = [...(data.offers || [])];
  if (sort === 'near') offers.sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
  if (sort === 'value') offers.sort((a, b) => b.total - a.total);
  return (
    <>
      <ScreenHeader title={`New Job Requests (${offers.length})`} />
      <Segmented label="Sort jobs" value={sort} onChange={setSort} options={[['all', 'All'], ['near', 'Nearest'], ['value', 'High Value']]} />
      {offers.length ? (
        <div className="space-y-3">{offers.map((o) => <OfferCard key={o.id} offer={o} onChange={reload} />)}</div>
      ) : (
        <div className="card"><EmptyState title="No new job requests" body="Stay online to receive nearby jobs." icon={<BellRing className="size-6" />} /></div>
      )}
    </>
  );
}
