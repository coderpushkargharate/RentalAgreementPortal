'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Search, Star } from 'lucide-react';
import { useApi, useDebounced } from '@/lib/client/hooks';
import { relative } from '@/lib/format';
import { useCan } from '@/components/admin/AdminContext';
import { useFilters } from '@/components/admin/useFilters';
import { Badge, EmptyState, ErrorState, LinkButton, PageHeader, Pagination, Skeleton, type Tone } from '@/components/ui';

type Row = {
  id: string;
  name?: string;
  mobile?: string;
  email?: string;
  userStatus?: string;
  city?: string;
  pinCodes: string[];
  serviceAreas: string[];
  availability: string;
  verificationStatus: string;
  priority: number;
  commissionRatePercent?: number;
  deleted: boolean;
  createdAt: string;
  performance: { total: number; completed: number; cancelled: number; rating: number | null };
};

const VERIFY_TONE: Record<string, Tone> = { pending: 'amber', approved: 'green', rejected: 'red', suspended: 'red' };
const AVAIL_TONE: Record<string, Tone> = { available: 'green', busy: 'amber', offline: 'slate' };
const KEYS = ['q', 'status', 'availability', 'city', 'includeDeleted'] as const;

function AgentsInner() {
  const can = useCan();
  const { values, page, set, query } = useFilters(KEYS);
  const [q, setQ] = useState(values.q);
  const dq = useDebounced(q, 400);
  useEffect(() => {
    if (dq !== values.q) set({ q: dq });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);
  const { data, error, loading, reload } = useApi<{ items: Row[]; total: number; page: number; pageSize: number }>(`/api/admin/agents?${query}`);

  return (
    <>
      <PageHeader
        title="Agents"
        subtitle="Verify, manage and monitor field agents."
        actions={can('agents.manage') && <LinkButton href="/admin/agents/new"><Plus className="size-4" /> Add agent</LinkButton>}
      />
      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Name, mobile or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search agents" />
        </div>
        <select className="input" value={values.status} onChange={(e) => set({ status: e.target.value })} aria-label="Verification">
          <option value="">All verification</option>
          {['pending', 'approved', 'rejected', 'suspended'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="input" value={values.availability} onChange={(e) => set({ availability: e.target.value })} aria-label="Availability">
          <option value="">Any availability</option>
          {['available', 'busy', 'offline'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" className="accent-brand-600" checked={values.includeDeleted === '1'} onChange={(e) => set({ includeDeleted: e.target.checked ? '1' : '' })} /> Show deleted
        </label>
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data?.items.length ? (
          <EmptyState title="No agents found" />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Agent</th><th>City / PINs</th><th>Verification</th><th>Availability</th><th>Jobs</th><th>Rating</th><th>Joined</th></tr></thead>
              <tbody>
                {data.items.map((a) => (
                  <tr key={a.id} className={a.deleted ? 'opacity-50' : ''}>
                    <td>
                      <Link href={`/admin/agents/${a.id}`} className="font-semibold text-brand-700 hover:underline">{a.name || '—'}</Link>
                      <span className="block text-xs text-slate-500">{a.mobile}</span>
                    </td>
                    <td>{a.city}<span className="block max-w-48 truncate text-xs text-slate-500">{a.pinCodes.join(', ') || '—'}</span></td>
                    <td>
                      <Badge tone={VERIFY_TONE[a.verificationStatus]}>{a.verificationStatus}</Badge>
                      {a.deleted && <Badge tone="slate" className="ml-1">deleted</Badge>}
                      {a.userStatus === 'disabled' && <Badge tone="red" className="ml-1">disabled</Badge>}
                    </td>
                    <td><Badge tone={AVAIL_TONE[a.availability]}>{a.availability}</Badge></td>
                    <td className="whitespace-nowrap">{a.performance.completed}/{a.performance.total}<span className="block text-xs text-slate-500">{a.performance.cancelled} cancelled</span></td>
                    <td>{a.performance.rating != null ? <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-accent-400 text-accent-400" />{a.performance.rating}</span> : '—'}</td>
                    <td className="text-slate-500">{relative(a.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={(p) => set({ page: p })} />}
      </div>
    </>
  );
}

export default function AdminAgents() {
  return (
    <Suspense>
      <AgentsInner />
    </Suspense>
  );
}
