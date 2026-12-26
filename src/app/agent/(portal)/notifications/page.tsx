'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Bell, FileCheck2, IndianRupee } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { relative } from '@/lib/format';
import { ScreenHeader, Segmented } from '@/components/agent/parts';
import { EmptyState, ErrorState, PageSkeleton, cx } from '@/components/ui';

type Item = { id: string; title: string; body: string; link?: string; event: string; readAt?: string; createdAt: string };
type Kind = 'all' | 'jobs' | 'payments' | 'system';
const kindOf = (e: string): Kind => (e.startsWith('payout') ? 'payments' : ['agent_registered', 'agent_approved', 'agent_rejected_registration'].includes(e) ? 'system' : 'jobs');

export default function AgentNotifications() {
  const { data, error, reload } = useApi<{ unread: number; items: Item[] }>('/api/notifications?limit=100');
  const [kind, setKind] = useState<Kind>('all');
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const items = data.items.filter((n) => kind === 'all' || kindOf(n.event) === kind);
  const mark = (body: object) => api('/api/notifications', { body }).then(reload).catch(() => null);
  return (
    <>
      <ScreenHeader title="Notifications" action={data.unread > 0 && <button className="text-sm font-semibold text-brand-700" onClick={() => mark({ all: true })}>Mark all read</button>} />
      <Segmented label="Type" value={kind} onChange={setKind} options={[['all', 'All'], ['jobs', 'Jobs'], ['payments', 'Payments'], ['system', 'System']]} />
      <div className="card divide-y divide-slate-100 overflow-hidden">
        {items.length ? items.map((n) => {
          const Icon = kindOf(n.event) === 'payments' ? IndianRupee : n.event === 'documents_sent' ? FileCheck2 : Bell;
          return (
            <Link key={n.id} href={n.link || '/agent/notifications'} onClick={() => !n.readAt && void mark({ ids: [n.id] })} className="flex gap-3 p-4 hover:bg-slate-50">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700"><Icon className="size-5" /></span>
              <span className="min-w-0 flex-1 text-sm"><span className={cx('block', n.readAt ? 'font-medium' : 'font-bold')}>{n.title}</span><span className="block text-slate-600">{n.body}</span><span className="text-xs text-slate-500">{relative(n.createdAt)}</span></span>
              {!n.readAt && <span className="mt-2 size-2 rounded-full bg-rose-600" aria-label="Unread" />}
            </Link>
          );
        }) : <EmptyState title="No notifications" icon={<Bell className="size-6" />} />}
      </div>
    </>
  );
}
