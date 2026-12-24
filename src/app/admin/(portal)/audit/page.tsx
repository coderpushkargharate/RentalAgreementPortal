'use client';

import { Suspense, useState } from 'react';
import { useApi } from '@/lib/client/hooks';
import { date } from '@/lib/format';
import { useFilters } from '@/components/admin/useFilters';
import { Badge, EmptyState, ErrorState, Modal, PageHeader, Pagination, Skeleton } from '@/components/ui';

type Row = { id: string; action: string; entity: string; entityId?: string; actorName?: string; actorRole?: string; ip?: string; meta?: unknown; createdAt: string };
const KEYS = ['action', 'entity'] as const;
const ENTITIES = ['auth', 'enquiry', 'agent', 'customer', 'user', 'pricing', 'template', 'settings', 'content', 'document', 'notification'];

function AuditInner() {
  const { values, page, set, query } = useFilters(KEYS);
  const { data, error, loading, reload } = useApi<{ items: Row[]; total: number; pageSize: number }>(`/api/admin/audit?${query}`);
  const [open, setOpen] = useState<Row | null>(null);
  return (
    <>
      <PageHeader title="Audit log" subtitle="Security-relevant actions by staff, agents and the system. Read-only." />
      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2">
        <input className="input" placeholder="Action contains… (e.g. login, approve)" value={values.action} onChange={(e) => set({ action: e.target.value })} aria-label="Action" />
        <select className="input" value={values.entity} onChange={(e) => set({ entity: e.target.value })} aria-label="Entity">
          <option value="">All entities</option>
          {ENTITIES.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data?.items.length ? (
          <EmptyState title="No audit entries" />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>IP</th></tr></thead>
              <tbody>
                {data.items.map((a) => (
                  <tr key={a.id} className="cursor-pointer" onClick={() => setOpen(a)}>
                    <td className="whitespace-nowrap text-slate-500">{date(a.createdAt, true)}</td>
                    <td>{a.actorName || '—'}<span className="block text-xs text-slate-500">{a.actorRole}</span></td>
                    <td><Badge tone={/fail|denied|disabled|delete|suspend|reject/.test(a.action) ? 'red' : 'brand'}>{a.action}</Badge></td>
                    <td>{a.entity}<span className="block max-w-40 truncate font-mono text-xs text-slate-400">{a.entityId}</span></td>
                    <td className="font-mono text-xs text-slate-500">{a.ip || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={(p) => set({ page: p })} />}
      </div>
      <Modal open={Boolean(open)} onClose={() => setOpen(null)} title={open?.action || ''} size="lg">
        <pre className="max-h-[60vh] overflow-auto rounded-xl bg-slate-50 p-3 text-xs">{JSON.stringify(open?.meta ?? {}, null, 2)}</pre>
      </Modal>
    </>
  );
}

export default function Audit() {
  return <Suspense><AuditInner /></Suspense>;
}
