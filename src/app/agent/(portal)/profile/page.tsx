'use client';

import { useState } from 'react';
import { Bell, Camera, ChartColumn, Headset, UserRound, Wallet } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { useApi, useFormInit } from '@/lib/client/hooks';
import type { LatLng } from '@/lib/geo';
import { RowLink, ScreenHeader } from '@/components/agent/parts';
import { AgentProfileFields, emptyAgentProfile, profilePayload } from '@/components/agent/ProfileFields';
import { Badge, Button, Card, DL, ErrorState, Input, PageSkeleton, useAction, useUi } from '@/components/ui';

type Me = {
  name: string;
  mobile: string;
  email?: string;
  address?: string;
  city?: string;
  serviceAreas: string[];
  pinCodes: string[];
  baseLocation: LatLng | null;
  workingHours: { start: string; end: string; days: number[] };
  availability: string;
  verificationStatus: string;
  verificationNote?: string;
  commissionRatePercent?: number;
  photoUrl: string | null;
};

export default function AgentProfile() {
  const { data, error, loading, reload } = useApi<Me>('/api/agent/me');
  const { toast } = useUi();
  const { busy, run } = useAction();
  const [f, setF] = useFormInit(data, (d) => ({
    address: d.address || '',
    city: d.city || '',
    serviceAreas: d.serviceAreas.join(', '),
    pinCodes: d.pinCodes.join(', '),
    base: d.baseLocation,
    workingHours: d.workingHours || emptyAgentProfile().workingHours,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [photoBusy, setPhotoBusy] = useState(false);

  if (loading && !data) return <PageSkeleton />;
  if (error || !data || !f) return <ErrorState message={error?.message} onRetry={reload} />;

  async function save() {
    setErrors({});
    try {
      await api('/api/agent/me', { method: 'PATCH', body: { profile: profilePayload(f!) } });
      toast('Profile saved');
      void reload();
    } catch (e) {
      const ae = e as ApiClientError;
      if (ae.fields) setErrors(Object.fromEntries(Object.entries(ae.fields).map(([k, v]) => [k.replace(/^profile\./, ''), v])));
      toast(ae.message, 'error');
    }
  }

  async function uploadPhoto(file: File) {
    setPhotoBusy(true);
    const fd = new FormData();
    fd.set('photo', file);
    try {
      await api('/api/agent/me', { method: 'PATCH', form: fd });
      toast('Photo updated');
      void reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setPhotoBusy(false);
    }
  }

  return (
    <>
      <ScreenHeader title="My Profile" />
      <div className="space-y-4">
        <div className="space-y-4">
          <Card>
            <div className="flex flex-col items-center text-center">
              <label className="group relative cursor-pointer" aria-label="Change photo">
                {data.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={data.photoUrl} alt="" className="size-24 rounded-3xl object-cover" />
                ) : (
                  <span className="grid size-24 place-items-center rounded-3xl bg-brand-100 text-brand-700">
                    <UserRound className="size-10" />
                  </span>
                )}
                <span className="absolute -right-1 -bottom-1 grid size-8 place-items-center rounded-full bg-white shadow ring-1 ring-slate-200">
                  <Camera className="size-4 text-slate-600" />
                </span>
                <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" disabled={photoBusy} onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) void uploadPhoto(x); }} />
              </label>
              <p className="mt-3 text-lg font-bold">{data.name}</p>
              <Badge tone={data.verificationStatus === 'approved' ? 'green' : data.verificationStatus === 'pending' ? 'amber' : 'red'}>{data.verificationStatus === 'approved' ? '✓ Verified' : data.verificationStatus}</Badge>
            </div>
            <div className="mt-5">
              <DL cols={1} items={[['Mobile', data.mobile], ['Email', data.email], ['Commission rate', data.commissionRatePercent != null ? `${data.commissionRatePercent}%` : 'Platform default']]} />
            </div>
            <p className="mt-4 text-xs text-slate-500">To change your mobile or email, contact support. Verification and commission are managed by admins.</p>
          </Card>
          <RowLink href="/agent/performance" icon={<ChartColumn className="size-5" />} title="My Performance" sub="Rating, acceptance and completed jobs" />
          <RowLink href="/agent/wallet" icon={<Wallet className="size-5" />} title="Payout & Wallet" sub="Balance and payout history" />
          <RowLink href="/agent/notifications" icon={<Bell className="size-5" />} title="Notifications" />
          <RowLink href="/agent/support" icon={<Headset className="size-5" />} title="Help & Support" />
          <Card title="Change password">
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await run('pw', () => api('/api/auth/password', { body: pw }), 'Password changed');
                if (r !== undefined) setPw({ currentPassword: '', newPassword: '' });
              }}
            >
              <Input label="Current password" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
              <Input label="New password" type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
              <Button type="submit" loading={busy === 'pw'} disabled={!pw.currentPassword || !pw.newPassword}>
                Update
              </Button>
            </form>
          </Card>
        </div>
        <Card title="Service details">
          <AgentProfileFields value={f} onChange={setF} errors={errors} />
          <Button className="mt-5" onClick={() => run('save', save)} loading={busy === 'save'}>
            Save profile
          </Button>
        </Card>
      </div>
    </>
  );
}
