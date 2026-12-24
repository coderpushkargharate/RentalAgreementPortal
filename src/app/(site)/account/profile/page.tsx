'use client';

import { useState } from 'react';
import { api } from '@/lib/client/api';
import { useApi, useFormInit } from '@/lib/client/hooks';
import { Button, Card, ErrorState, Input, PageHeader, PageSkeleton, Textarea, useAction } from '@/components/ui';

type Me = { id: string; name: string; mobile: string; email?: string; address?: string; mobileVerified?: boolean };

export default function Profile() {
  const { data, error, loading, reload } = useApi<Me>('/api/auth/me');
  const { busy, run } = useAction();
  const [f, setF] = useFormInit(data, (d) => ({ name: d.name || '', email: d.email || '', address: d.address || '' }));
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });

  if (loading && !data) return <PageSkeleton />;
  if (error || !data || !f) return <ErrorState message={error?.message} onRetry={reload} />;

  return (
    <>
      <PageHeader title="Profile" subtitle="Your contact details are shared only with the agent assigned to your enquiry." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Personal details">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run('profile', () => api('/api/auth/me', { method: 'PATCH', body: { name: f.name, email: f.email || undefined, address: f.address } }), 'Profile updated');
            }}
          >
            <Input label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
            <Input label="Mobile" value={data.mobile} disabled hint={data.mobileVerified ? 'Verified' : 'Contact support to change your mobile number'} />
            <Input label="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
            <Textarea label="Address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
            <Button type="submit" loading={busy === 'profile'}>
              Save changes
            </Button>
          </form>
        </Card>
        <Card title="Change password">
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await run('pw', () => api('/api/auth/password', { body: pw }), 'Password changed');
              if (r !== undefined) setPw({ currentPassword: '', newPassword: '' });
            }}
          >
            <Input label="Current password" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} required />
            <Input label="New password" type="password" autoComplete="new-password" hint="At least 8 characters with a number" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} required />
            <Button type="submit" loading={busy === 'pw'}>
              Update password
            </Button>
            <p className="text-xs text-slate-500">Changing your password signs you out on other devices.</p>
          </form>
        </Card>
      </div>
    </>
  );
}
