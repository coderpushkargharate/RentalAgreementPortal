'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, Plus, Search, Star, Users } from 'lucide-react';
import { useApi, useDebounced } from '@/lib/client/hooks';
import { EXECUTIVE_ROLES } from '@/lib/constants';
import { date, titleCase } from '@/lib/format';
import { useCan } from '@/components/admin/AdminContext';
import { useFilters } from '@/components/admin/useFilters';
import { Avatar, Badge, EmptyState, ErrorState, LinkButton, PageHeader, Pagination, Skeleton, StatCard, type Tone } from '@/components/ui';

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
  employeeId?: string;
  role?: string;
  branch?: string;
  joiningDate?: string;
  onLeave: boolean;
  photoUrl: string | null;
  verificationStatus: string;
  priority: number;
  commissionRatePercent?: number;
  deleted: boolean;
  createdAt: string;
  performance: { total: number; completed: number; cancelled: number; rating: number | null };
};

const VERIFY_TONE: Record<string, Tone> = { pending: 'amber', approved: 'green', rejected: 'red', suspended: 'red' };
const AVAIL_TONE: Record<string, Tone> = { available: 'green', busy: 'amber', offline: 'slate' };
const KEYS = ['q', 'status', 'availability', 'city', 'branch', 'role', 'account', 'includeDeleted'] as const;

function AgentsInner() {
  const can = useCan();
  const { values, page, set, query } = useFilters(KEYS);
  const [q, setQ] = useState(values.q);
  const dq = useDebounced(q, 400);
  useEffect(() => {
    if (dq !== values.q) set({ q: dq });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);
  const { data, error, loading, reload } = useApi<{ items: Row[]; counts: Record<'total' | 'active' | 'pending' | 'onLeave' | 'inactive', number>; branches: string[]; total: number; page: number; pageSize: number }>(`/api/admin/agents?${query}`);

  return (
    <>
      <PageHeader
        title="Executive Management"
        subtitle="Profiles, KYC, bank details, assets, attendance and performance of the field team."
        actions={<><a href={`/api/admin/agents?${query}&format=csv`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-brand-300 bg-white px-4 font-semibold text-brand-700 hover:bg-brand-50"><Download className="size-4" /> Export</a>{can('agents.manage') && <LinkButton href="/admin/agents/new"><Plus className="size-4" /> Add Executive</LinkButton>}</>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {([['total', 'Total Executives', 'blue', {}], ['active', 'Active Executives', 'green', { account: 'active' }], ['pending', 'Pending Verification', 'amber', { status: 'pending' }], ['onLeave', 'On Leave', 'violet', { account: 'on_leave' }], ['inactive', 'Inactive Executives', 'red', { account: 'inactive' }]] as const).map(([k, l, tone, f]) => (
          <button key={k} type="button" className="text-left" onClick={() => set({ status: '', account: '', ...f })}><StatCard label={l} tone={tone} value={data?.counts[k] ?? '–'} icon={<Users className="size-5" />} /></button>
        ))}
      </div>
      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Employee ID, name, mobile or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search agents" />
        </div>
        <select className="input" value={values.status} onChange={(e) => set({ status: e.target.value })} aria-label="Verification">
          <option value="">All verification</option>
          {['pending', 'approved', 'rejected', 'suspended'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="input" value={values.availability} onChange={(e) => set({ availability: e.target.value })} aria-label="Availability">
          <option value="">Any availability</option>
          {['available', 'busy', 'offline'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="input" value={values.branch} onChange={(e) => set({ branch: e.target.value })} aria-label="Branch"><option value="">All branches</option>{data?.branches.map((b) => <option key={b}>{b}</option>)}</select>
        <select className="input" value={values.role} onChange={(e) => set({ role: e.target.value })} aria-label="Role"><option value="">All roles</option>{EXECUTIVE_ROLES.map((r) => <option key={r} value={r}>{titleCase(r)}</option>)}</select>
        <select className="input" value={values.account} onChange={(e) => set({ account: e.target.value })} aria-label="Status"><option value="">All status</option><option value="active">Active</option><option value="on_leave">On leave</option><option value="inactive">Inactive</option></select>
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
          <EmptyState title="No executives found" />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Employee ID</th><th>Executive</th><th>Area / Taluka</th><th>Role</th><th>Joining Date</th><th>Verification</th><th>Status</th><th>Jobs</th><th>Rating</th></tr></thead>
              <tbody>
                {data.items.map((a) => (
                  <tr key={a.id} className={a.deleted ? 'opacity-50' : ''}>
                    <td><Link href={`/admin/agents/${a.id}`} className="font-semibold whitespace-nowrap text-brand-700 hover:underline">{a.employeeId}</Link></td>
                    <td><span className="flex items-center gap-2"><Avatar name={a.name || '?'} src={a.photoUrl} className="size-8 text-xs" /><span><Link href={`/admin/agents/${a.id}`} className="font-semibold text-slate-900 hover:underline">{a.name || '—'}</Link><span className="block text-xs text-slate-500">{a.mobile}</span></span></span></td>
                    <td>{a.city}<span className="block max-w-48 truncate text-xs text-slate-500">{a.serviceAreas.join(', ') || a.pinCodes.join(', ') || '—'}</span></td>
                    <td>{titleCase(a.role || 'field_executive')}{a.branch && <span className="block text-xs text-slate-500">{a.branch}</span>}</td>
                    <td className="whitespace-nowrap">{date(a.joiningDate || a.createdAt)}</td>
                    <td>
                      <Badge tone={VERIFY_TONE[a.verificationStatus]}>{a.verificationStatus}</Badge>
                      {a.deleted && <Badge tone="slate" className="ml-1">deleted</Badge>}
                      {a.userStatus === 'disabled' && <Badge tone="red" className="ml-1">disabled</Badge>}
                    </td>
                    <td>{a.onLeave ? <Badge tone="amber">On leave</Badge> : <Badge tone={AVAIL_TONE[a.availability]}>{a.availability}</Badge>}</td>
                    <td className="whitespace-nowrap">{a.performance.completed}/{a.performance.total}<span className="block text-xs text-slate-500">{a.performance.cancelled} cancelled</span></td>
                    <td>{a.performance.rating != null ? <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-accent-400 text-accent-400" />{a.performance.rating}</span> : '—'}</td>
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
