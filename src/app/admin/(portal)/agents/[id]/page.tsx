'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Ban, CheckCircle2, Radio, ShieldX, Trash2, UserRound } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { useApi, useFormInit } from '@/lib/client/hooks';
import type { LatLng } from '@/lib/geo';
import { date, inr, relative } from '@/lib/format';
import { useCan } from '@/components/admin/AdminContext';
import { ExecutiveRecord, RECORD_TABS, type RecordTab } from '@/components/admin/ExecutiveRecord';
import { AgentProfileFields, profilePayload } from '@/components/agent/ProfileFields';
import { MapView } from '@/components/maps/MapView';
import { Badge, Button, Card, DL, EmptyState, ErrorState, Input, PageSkeleton, Select, StatCard, StatusBadge, cx, useUi, type Tone } from '@/components/ui';

const VERIFY_TONE: Record<string, Tone> = { pending: 'amber', approved: 'green', rejected: 'red', suspended: 'red' };

type Agent = {
  id: string;
  user: { id: string; name: string; mobile: string; email?: string; status: string; lastLoginAt?: string } | null;
  address?: string;
  city?: string;
  serviceAreas: string[];
  pinCodes: string[];
  baseLocation: LatLng | null;
  workingHours: { start: string; end: string; days: number[] };
  availability: string;
  verificationStatus: string;
  verificationNote?: string;
  verifiedAt?: string;
  priority: number;
  commissionRatePercent?: number;
  photoUrl: string | null;
  deleted: boolean;
  live: { enquiryId: string; location: LatLng | null; updatedAt?: string } | null;
  performance: { total: number; completed: number; cancelled: number; active: number; rating: number | null; commission: number; avgAcceptMinutes: number | null; offers: Record<string, number> };
  enquiries: { id: string; enquiryId: string; status: string; customerName: string; city: string; visitDate: string; createdAt: string }[];
};

export default function AdminAgent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const can = useCan();
  const manage = can('agents.manage');
  const { confirm, toast } = useUi();
  const { data: a, error, loading, reload } = useApi<Agent>(`/api/admin/agents/${id}`, { pollMs: 30_000 });
  // Initialised once: the 30 s refresh must not overwrite an admin's unsaved edits.
  const [f, setF] = useFormInit(a, (x) => ({ address: x.address || '', city: x.city || '', serviceAreas: x.serviceAreas.join(', '), pinCodes: x.pinCodes.join(', '), base: x.baseLocation, workingHours: x.workingHours }));
  const [ctl, setCtl] = useFormInit(a, (x) => ({ priority: String(x.priority ?? 0), commission: x.commissionRatePercent != null ? String(x.commissionRatePercent) : '', name: x.user?.name || '', email: x.user?.email || '' }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<RecordTab | 'service'>('service');

  if (loading && !a) return <PageSkeleton />;
  if (error || !a || !f || !ctl) return <ErrorState message={error?.message} onRetry={reload} />;

  async function act(key: string, fn: () => Promise<unknown>, msg: string) {
    setBusy(key);
    setErrors({});
    try {
      await fn();
      toast(msg);
      void reload();
    } catch (e) {
      const ae = e as ApiClientError;
      if (ae.fields) setErrors(Object.fromEntries(Object.entries(ae.fields).map(([k, v]) => [k.replace(/^profile\./, ''), v])));
      toast(ae.message, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function verify(action: 'approve' | 'reject' | 'suspend') {
    const r = await confirm({
      title: action === 'approve' ? `Approve ${a!.user?.name}?` : action === 'reject' ? 'Reject registration?' : 'Suspend agent?',
      body: action === 'approve' ? 'Approved agents can go available and receive enquiries.' : 'The agent will stop receiving enquiries and be notified.',
      confirmLabel: action === 'approve' ? 'Approve' : action === 'reject' ? 'Reject' : 'Suspend',
      danger: action !== 'approve',
      reason: { label: action === 'approve' ? 'Note (optional)' : 'Reason (shared with the agent)', required: action !== 'approve' },
    });
    if (r.ok) await act('verify', () => api(`/api/admin/agents/${id}/verify`, { body: { action, note: r.reason || undefined } }), `Agent ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'suspended'}`);
  }

  const offers = a.performance.offers;

  return (
    <div className="space-y-5">
      <Link href="/admin/agents" className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Executive Directory
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {a.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={a.photoUrl} alt="" className="size-16 rounded-2xl object-cover" />
          ) : (
            <span className="grid size-16 place-items-center rounded-2xl bg-brand-100 text-brand-700"><UserRound className="size-8" /></span>
          )}
          <div>
            <h1 className="text-2xl font-bold">{a.user?.name}</h1>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Badge tone={VERIFY_TONE[a.verificationStatus]}>{a.verificationStatus}</Badge>
              <Badge tone={a.availability === 'available' ? 'green' : a.availability === 'busy' ? 'amber' : 'slate'}>{a.availability}</Badge>
              {a.user?.status === 'disabled' && <Badge tone="red">login disabled</Badge>}
              {a.deleted && <Badge tone="slate">deleted</Badge>}
            </div>
          </div>
        </div>
        {manage && !a.deleted && (
          <div className="flex flex-wrap gap-2">
            {a.verificationStatus !== 'approved' && <Button loading={busy === 'verify'} onClick={() => verify('approve')}><CheckCircle2 className="size-4" /> Approve</Button>}
            {a.verificationStatus === 'pending' && <Button variant="outline" onClick={() => verify('reject')}><ShieldX className="size-4" /> Reject</Button>}
            {a.verificationStatus === 'approved' && <Button variant="outline" onClick={() => verify('suspend')}><Ban className="size-4" /> Suspend</Button>}
            <Button
              variant="danger"
              loading={busy === 'delete'}
              onClick={async () => {
                const r = await confirm({ title: 'Delete this agent?', body: 'Soft delete: the agent can no longer sign in or receive enquiries. History and documents are kept. Agents with active jobs must have them reassigned first; open offers are withdrawn.', confirmLabel: 'Delete agent', danger: true });
                if (r.ok) await act('delete', () => api(`/api/admin/agents/${id}`, { method: 'DELETE' }).then(() => router.push('/admin/agents')), 'Agent deleted');
              }}
            >
              <Trash2 className="size-4" /> Delete
            </Button>
          </div>
        )}
      </div>
      {a.verificationNote && <p className="text-sm text-slate-500">Verification note: {a.verificationNote}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Completed" value={`${a.performance.completed}/${a.performance.total}`} tone="green" hint={`${a.performance.active} active · ${a.performance.cancelled} cancelled`} />
        <StatCard label="Rating" value={a.performance.rating ?? '—'} tone="amber" />
        <StatCard label="Offers" value={(offers.accepted || 0) + '/' + Object.values(offers).reduce((s, n) => s + n, 0)} tone="blue" hint={`${offers.rejected || 0} declined · ${offers.expired || 0} expired`} />
        <StatCard label="Commission earned" value={inr(a.performance.commission)} tone="brand" hint={a.performance.avgAcceptMinutes != null ? `Avg ${a.performance.avgAcceptMinutes} min to accept` : undefined} />
      </div>

      {manage && (
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Executive record">
          {([['service', 'Service & Account'], ...RECORD_TABS] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('rounded-t-lg px-4 py-2.5 text-sm font-semibold whitespace-nowrap', tab === k ? 'bg-brand-600 text-white' : 'text-slate-700 hover:bg-slate-100')}>{l}</button>)}
        </div>
      )}
      {tab !== 'service' ? <ExecutiveRecord id={id} tab={tab} /> : (
      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-5">
          <Card title="Service profile">
            <fieldset disabled={!manage || a.deleted}>
              <AgentProfileFields value={f} onChange={setF} errors={errors} />
            </fieldset>
            {manage && !a.deleted && (
              <Button className="mt-5" loading={busy === 'profile'} onClick={() => act('profile', () => api(`/api/admin/agents/${id}`, { method: 'PATCH', body: { profile: profilePayload(f) } }), 'Profile saved')}>
                Save profile
              </Button>
            )}
          </Card>
          <Card title="Recent enquiries" padded={false}>
            {a.enquiries.length ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Enquiry</th><th>Customer</th><th>Visit</th><th>Status</th></tr></thead>
                  <tbody>
                    {a.enquiries.map((r) => (
                      <tr key={r.id}>
                        <td><Link href={`/admin/enquiries/${r.id}`} className="font-semibold text-brand-700 hover:underline">{r.enquiryId}</Link></td>
                        <td>{r.customerName}<span className="block text-xs text-slate-500">{r.city}</span></td>
                        <td>{date(r.visitDate)}</td>
                        <td><StatusBadge status={r.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="No enquiries yet" />
            )}
          </Card>
        </div>
        <aside className="min-w-0 space-y-5">
          <Card title="Account">
            <DL cols={1} items={[['Mobile', a.user?.mobile], ['Email', a.user?.email], ['Last sign-in', a.user?.lastLoginAt ? relative(a.user.lastLoginAt) : 'Never'], ['Verified', a.verifiedAt ? date(a.verifiedAt) : '—']]} />
          </Card>
          {can('agents.location') && (
            <Card title={<span className="flex items-center gap-2"><Radio className="size-4" /> Live location</span>}>
              {a.live?.location ? (
                <>
                  <MapView className="h-56" markers={[{ id: 'live', position: a.live.location, kind: 'agent-live', title: 'Live' }]} zoom={15} />
                  <p className="mt-2 text-xs text-slate-500">Shared by the agent for {a.live.enquiryId} · {relative(a.live.updatedAt)}</p>
                </>
              ) : (
                <p className="text-sm text-slate-500">Not available. Live location is visible only while the agent chooses to share it during an active visit.</p>
              )}
            </Card>
          )}
          {manage && !a.deleted && (
            <Card title="Controls">
              <div className="space-y-4">
                <Input label="Name" value={ctl.name} onChange={(e) => setCtl({ ...ctl, name: e.target.value })} />
                <Input label="Email" type="email" value={ctl.email} onChange={(e) => setCtl({ ...ctl, email: e.target.value })} />
                <Select label="Assignment priority" hint="Higher priority agents are offered enquiries first when ETAs are close" value={ctl.priority} onChange={(e) => setCtl({ ...ctl, priority: e.target.value })}>
                  {Array.from({ length: 11 }, (_, i) => <option key={i} value={i}>{i}</option>)}
                </Select>
                <Input label="Commission rate (%)" type="number" min={0} max={100} placeholder="Platform default" hint="Leave empty to use the default from Settings" value={ctl.commission} onChange={(e) => setCtl({ ...ctl, commission: e.target.value })} />
                <Button
                  className="w-full"
                  loading={busy === 'ctl'}
                  onClick={() =>
                    act('ctl', () => api(`/api/admin/agents/${id}`, { method: 'PATCH', body: { name: ctl.name, email: ctl.email || undefined, priority: Number(ctl.priority), commissionRatePercent: ctl.commission === '' ? null : Number(ctl.commission) } }), 'Saved')
                  }
                >
                  Save controls
                </Button>
                <div className="border-t border-slate-100 pt-4">
                  <p className="label">Availability override</p>
                  <div className="grid grid-cols-3 gap-1">
                    {['available', 'busy', 'offline'].map((s) => (
                      <Button key={s} size="sm" variant={a.availability === s ? 'primary' : 'outline'} disabled={s === 'available' && a.verificationStatus !== 'approved'} onClick={() => act('avail', () => api(`/api/admin/agents/${id}`, { method: 'PATCH', body: { availability: s } }), `Set ${s}`)}>
                        {s}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="border-t border-slate-100 pt-4">
                  {a.user?.status === 'disabled' ? (
                    <Button variant="outline" className="w-full" onClick={() => act('login', () => api(`/api/admin/agents/${id}`, { method: 'PATCH', body: { userStatus: 'active' } }), 'Login enabled')}>Enable login</Button>
                  ) : (
                    <Button variant="outline" className="w-full text-rose-600" onClick={async () => { const r = await confirm({ title: 'Disable login?', body: 'Signs the agent out everywhere and sets them offline.', danger: true, confirmLabel: 'Disable' }); if (r.ok) await act('login', () => api(`/api/admin/agents/${id}`, { method: 'PATCH', body: { userStatus: 'disabled' } }), 'Login disabled'); }}>
                      Disable login
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          )}
        </aside>
      </div>
      )}
    </div>
  );
}
