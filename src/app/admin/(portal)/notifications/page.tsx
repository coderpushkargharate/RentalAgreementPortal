'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { RotateCw } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { CHANNELS } from '@/lib/constants';
import { relative, titleCase } from '@/lib/format';
import { useCan } from '@/components/admin/AdminContext';
import { useFilters } from '@/components/admin/useFilters';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Pagination, Skeleton, useUi, type Tone } from '@/components/ui';

type Row = { id: string; event: string; channel: string; to: string | null; title: string; status: string; error?: string; attempts?: number; providerMessageId?: string; createdAt: string; enquiryId: string | null };
type Data = { items: Row[]; total: number; pageSize: number; providers: { whatsapp: boolean; sms: string | false; email: boolean; otp: string | false }; summary: { channel: string; status: string; count: number }[] };
const KEYS = ['channel', 'status'] as const;
const TONE: Record<string, Tone> = { sent: 'green', delivered: 'green', failed: 'red', skipped: 'slate', queued: 'amber' };

function NotifInner() {
  const can = useCan();
  const { toast } = useUi();
  const { values, page, set, query } = useFilters(KEYS);
  const { data, error, loading, reload } = useApi<Data>(`/api/admin/notifications?${query}`);
  const count = (ch: string, st: string) => data?.summary.find((s) => s.channel === ch && s.status === st)?.count || 0;

  return (
    <>
      <PageHeader title="Notifications" subtitle="Delivery log. External messages are marked “sent” only when the provider confirmed acceptance." />
      {data && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {([
            ['whatsapp', 'WhatsApp', data.providers.whatsapp ? 'Configured' : 'Not configured'],
            ['sms', 'SMS', data.providers.sms ? `Configured (${data.providers.sms})` : 'Not configured'],
            ['email', 'Email', data.providers.email ? 'Configured' : 'Not configured'],
            ['in_app', 'In-app', 'Always on'],
          ] as const).map(([ch, label, state]) => (
            <Card key={ch}>
              <p className="flex items-center justify-between text-sm font-semibold">{label} <Badge tone={state.startsWith('Not') ? 'slate' : 'green'}>{state}</Badge></p>
              <p className="mt-2 text-xs text-slate-500">
                {ch === 'in_app' ? `${count(ch, 'delivered')} delivered` : `${count(ch, 'sent')} sent · ${count(ch, 'failed')} failed · ${count(ch, 'skipped')} skipped`}
              </p>
            </Card>
          ))}
        </div>
      )}
      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2">
        <select className="input" value={values.channel} onChange={(e) => set({ channel: e.target.value })} aria-label="Channel">
          <option value="">All channels</option>
          {CHANNELS.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
        </select>
        <select className="input" value={values.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status">
          <option value="">All statuses</option>
          {['sent', 'delivered', 'failed', 'skipped', 'queued'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data?.items.length ? (
          <EmptyState title="No notifications" />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Event</th><th>Channel</th><th>To</th><th>Status</th><th>When</th><th /></tr></thead>
              <tbody>
                {data.items.map((n) => (
                  <tr key={n.id}>
                    <td><span className="block font-medium">{n.title}</span><span className="text-xs text-slate-500">{titleCase(n.event)}{n.enquiryId && <> · <Link className="text-brand-700 hover:underline" href={`/admin/enquiries/${n.enquiryId}`}>enquiry</Link></>}</span></td>
                    <td>{titleCase(n.channel)}</td>
                    <td className="font-mono text-xs">{n.to || '—'}</td>
                    <td><Badge tone={TONE[n.status] || 'slate'}>{n.status}</Badge>{n.error && <span className="block max-w-64 truncate text-xs text-rose-600" title={n.error}>{n.error}</span>}</td>
                    <td className="text-slate-500">{relative(n.createdAt)}{n.attempts && n.attempts > 1 ? <span className="block text-xs">{n.attempts} attempts</span> : null}</td>
                    <td className="text-right">
                      {can('notifications.manage') && n.channel !== 'in_app' && ['failed', 'skipped'].includes(n.status) && (
                        <Button size="sm" variant="ghost" onClick={async () => { try { const r = await api<{ status: string }>(`/api/admin/notifications/${n.id}/retry`, { method: 'POST' }); toast(`Retry: ${r.status}`, r.status === 'sent' ? 'success' : 'info'); void reload(); } catch (e) { toast((e as Error).message, 'error'); } }}>
                          <RotateCw className="size-3.5" /> Retry
                        </Button>
                      )}
                    </td>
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

export default function Notifications() {
  return <Suspense><NotifInner /></Suspense>;
}
