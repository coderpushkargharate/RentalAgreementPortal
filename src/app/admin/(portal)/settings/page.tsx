'use client';

import { useState } from 'react';
import { CheckCircle2, CircleSlash } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { useApi, useFormInit } from '@/lib/client/hooks';
import { Badge, Button, Card, Checkbox, ErrorState, Input, PageHeader, PageSkeleton, Select, useUi } from '@/components/ui';

type Settings = {
  assignment: { autoAssign: boolean; radiusKm: number; maxAgentsPerRound: number; acceptTimeoutMinutes: number; maxRounds: number; requireAreaMatch: boolean; useDrivingDistance: boolean; respectWorkingHours: boolean };
  privacy: { agentMobileVisibility: 'after_accept' | 'on_the_way' | 'hidden'; showAgentEmail: boolean; trackingMinIntervalSeconds: number };
  commission: { defaultRatePercent: number };
  charges: { portalCharge: number; handlingCharge: number; gstPercent: number };
  notifications: { whatsapp: boolean; sms: boolean; email: boolean };
  otp: { requireForCustomers: boolean };
  uploads: { maxSizeMb: number };
};
type Integrations = Record<string, boolean | string | null>;

const INTEGRATION_LABELS: Record<string, string> = {
  database: 'MongoDB',
  googleMapsBrowser: 'Google Maps (browser key)',
  googleMapsServer: 'Google Maps (server key)',
  whatsapp: 'WhatsApp Cloud API',
  whatsappOtp: 'WhatsApp OTP template',
  sms: 'SMS provider',
  email: 'Email (SMTP)',
  otp: 'OTP delivery',
  storage: 'File storage',
  cron: 'Cron secret',
  razorpay: 'Razorpay online payments',
  draftAi: 'Draft from image (Claude API)',
};

export default function SettingsPage() {
  const { toast } = useUi();
  const { data, error, loading, reload } = useApi<{ settings: Settings; integrations: Integrations }>('/api/admin/settings');
  const [s, setS] = useFormInit(data, (d) => d.settings);
  const [busy, setBusy] = useState(false);
  if (loading && !s) return <PageSkeleton />;
  if (error || !s || !data) return <ErrorState message={error?.message} onRetry={reload} />;

  const up = <K extends keyof Settings>(k: K, p: Partial<Settings[K]>) => setS({ ...s, [k]: { ...s[k], ...p } });
  const num = (v: string) => (v === '' ? 0 : Number(v));

  async function save() {
    setBusy(true);
    try {
      const r = await api<{ settings: Settings }>('/api/admin/settings', { method: 'PUT', body: s });
      setS(r.settings);
      toast('Settings saved');
    } catch (e) {
      toast((e as ApiClientError).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Settings" subtitle="Changes apply immediately and are recorded in the audit log." actions={<Button onClick={save} loading={busy}>Save settings</Button>} />
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Agent assignment">
          <div className="space-y-4">
            <Checkbox checked={s.assignment.autoAssign} onChange={(v) => up('assignment', { autoAssign: v })} label="Automatic assignment" description="Offer new enquiries to the nearest available approved agents. Off = every enquiry goes to the manual queue." />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Search radius (km)" type="number" min={1} max={200} value={s.assignment.radiusKm} onChange={(e) => up('assignment', { radiusKm: num(e.target.value) })} />
              <Input label="Agents per round" type="number" min={1} max={20} value={s.assignment.maxAgentsPerRound} onChange={(e) => up('assignment', { maxAgentsPerRound: num(e.target.value) })} hint="Notified together; first to accept wins" />
              <Input label="Accept timeout (minutes)" type="number" min={1} max={240} value={s.assignment.acceptTimeoutMinutes} onChange={(e) => up('assignment', { acceptTimeoutMinutes: num(e.target.value) })} />
              <Input label="Max rounds" type="number" min={1} max={10} value={s.assignment.maxRounds} onChange={(e) => up('assignment', { maxRounds: num(e.target.value) })} hint="Then the enquiry goes to the manual queue" />
            </div>
            <Checkbox checked={s.assignment.requireAreaMatch} onChange={(v) => up('assignment', { requireAreaMatch: v })} label="Strict area allocation" description="Only agents who list the enquiry's PIN code or area are eligible. When off, matching agents are still ranked first." />
            <Checkbox checked={s.assignment.useDrivingDistance} onChange={(v) => up('assignment', { useDrivingDistance: v })} label="Rank by driving ETA" description="Uses Google Routes API when the server key is configured; otherwise a labelled straight-line estimate." />
            <Checkbox checked={s.assignment.respectWorkingHours} onChange={(v) => up('assignment', { respectWorkingHours: v })} label="Respect agents' working hours" />
          </div>
        </Card>
        <div className="space-y-5">
          <Card title="Privacy">
            <div className="space-y-4">
              <Select label="Show agent's mobile to customer" value={s.privacy.agentMobileVisibility} onChange={(e) => up('privacy', { agentMobileVisibility: e.target.value as Settings['privacy']['agentMobileVisibility'] })}>
                <option value="after_accept">After the agent accepts</option>
                <option value="on_the_way">Once the agent is on the way</option>
                <option value="hidden">Never (contact via support)</option>
              </Select>
              <Checkbox checked={s.privacy.showAgentEmail} onChange={(v) => up('privacy', { showAgentEmail: v })} label="Show agent's email to customer" />
              <Input label="Minimum live-location interval (seconds)" type="number" min={5} max={300} value={s.privacy.trackingMinIntervalSeconds} onChange={(e) => up('privacy', { trackingMinIntervalSeconds: num(e.target.value) })} />
            </div>
          </Card>
          <Card title="Money, OTP & uploads">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Default commission (%)" type="number" min={0} max={100} value={s.commission.defaultRatePercent} onChange={(e) => up('commission', { defaultRatePercent: num(e.target.value) })} />
              <Input label="Biometric & portal charge (₹)" type="number" min={0} value={s.charges.portalCharge} onChange={(e) => up('charges', { portalCharge: num(e.target.value) })} />
              <Input label="Document handling charge (₹)" type="number" min={0} value={s.charges.handlingCharge} onChange={(e) => up('charges', { handlingCharge: num(e.target.value) })} />
              <Input label="GST on service charges (%)" type="number" min={0} max={28} hint="Set 0 if you are not registered for GST" value={s.charges.gstPercent} onChange={(e) => up('charges', { gstPercent: num(e.target.value) })} />
              <Input label="Max upload size (MB)" type="number" min={1} max={25} value={s.uploads.maxSizeMb} onChange={(e) => up('uploads', { maxSizeMb: num(e.target.value) })} />
              <div className="sm:col-span-2"><Checkbox checked={s.otp.requireForCustomers} onChange={(v) => up('otp', { requireForCustomers: v })} label="Require mobile OTP for customer sign-up" description="Enforced only when an OTP provider is configured; otherwise sign-up works without OTP." /></div>
            </div>
          </Card>
          <Card title="Notification channels">
            <div className="grid gap-2 sm:grid-cols-3">
              <Checkbox checked={s.notifications.whatsapp} onChange={(v) => up('notifications', { whatsapp: v })} label="WhatsApp" />
              <Checkbox checked={s.notifications.sms} onChange={(v) => up('notifications', { sms: v })} label="SMS" />
              <Checkbox checked={s.notifications.email} onChange={(v) => up('notifications', { email: v })} label="Email" />
            </div>
            <p className="mt-2 text-xs text-slate-500">In-app notifications are always on. A channel sends only when its provider credentials are configured.</p>
          </Card>
        </div>
      </div>
      <Card className="mt-5" title="Integrations (configured via environment variables)">
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(data.integrations).map(([k, v]) => (
            <li key={k} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm">
              <span className="flex items-center gap-2">
                {v ? <CheckCircle2 className="size-4 text-emerald-600" /> : <CircleSlash className="size-4 text-slate-400" />}
                {INTEGRATION_LABELS[k] || k}
              </span>
              <Badge tone={v ? 'green' : 'slate'}>{typeof v === 'string' ? v : v ? 'Configured' : 'Not set'}</Badge>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">Secrets are never shown here. See docs/ENV-SETUP-GUIDE.md to configure each integration.</p>
      </Card>
    </>
  );
}
