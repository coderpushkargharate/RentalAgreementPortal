'use client';

import { use } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { date, inr, relative } from '@/lib/format';
import { useCan } from '@/components/admin/AdminContext';
import { Badge, Button, Card, DL, EmptyState, ErrorState, PageSkeleton, StatusBadge, useAction, useUi } from '@/components/ui';

type Customer = {
  id: string;
  name: string;
  mobile: string;
  email?: string;
  address?: string;
  status: string;
  mobileVerified?: boolean;
  createdAt: string;
  lastLoginAt?: string;
  enquiries: { id: string; enquiryId: string; status: string; createdAt: string; city: string; visitDate: string; total: number }[];
};

export default function CustomerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const { confirm } = useUi();
  const { busy, run } = useAction();
  const { data: c, error, loading, reload } = useApi<Customer>(`/api/admin/customers/${id}`);
  if (loading && !c) return <PageSkeleton />;
  if (error || !c) return <ErrorState message={error?.message} onRetry={reload} />;

  async function toggle() {
    const next = c!.status === 'active' ? 'disabled' : 'active';
    const r = await confirm({ title: next === 'disabled' ? 'Disable this customer?' : 'Re-enable this customer?', body: next === 'disabled' ? 'They are signed out everywhere and cannot sign in or book.' : undefined, danger: next === 'disabled', confirmLabel: next === 'disabled' ? 'Disable' : 'Enable' });
    if (r.ok) await run('st', () => api(`/api/admin/customers/${id}`, { method: 'PATCH', body: { status: next } }).then(reload), next === 'disabled' ? 'Customer disabled' : 'Customer enabled');
  }

  return (
    <div className="space-y-5">
      <Link href="/admin/customers" className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"><ArrowLeft className="size-4" /> Customers</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-3 text-2xl font-bold">{c.name} <Badge tone={c.status === 'active' ? 'green' : 'red'}>{c.status}</Badge></h1>
        {can('customers.manage') && <Button variant="outline" loading={busy === 'st'} onClick={toggle}>{c.status === 'active' ? 'Disable account' : 'Enable account'}</Button>}
      </div>
      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <Card title="Profile">
          <DL cols={1} items={[['Mobile', `${c.mobile}${c.mobileVerified ? ' (verified)' : ''}`], ['Email', c.email], ['Address', c.address], ['Joined', date(c.createdAt)], ['Last sign-in', c.lastLoginAt ? relative(c.lastLoginAt) : '—']]} />
        </Card>
        <Card title={`Enquiries (${c.enquiries.length})`} padded={false}>
          {c.enquiries.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Enquiry</th><th>City</th><th>Visit</th><th>Fee</th><th>Status</th></tr></thead>
                <tbody>
                  {c.enquiries.map((e) => (
                    <tr key={e.id}>
                      <td><Link className="font-semibold text-brand-700 hover:underline" href={`/admin/enquiries/${e.id}`}>{e.enquiryId}</Link></td>
                      <td>{e.city}</td>
                      <td>{date(e.visitDate)}</td>
                      <td>{e.total ? inr(e.total) : '—'}</td>
                      <td><StatusBadge status={e.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No enquiries" />
          )}
        </Card>
      </div>
    </div>
  );
}
