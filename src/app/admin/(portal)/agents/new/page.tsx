'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { AgentProfileFields, emptyAgentProfile, profilePayload } from '@/components/agent/ProfileFields';
import { Button, Card, Checkbox, Input, Notice, PageHeader, Select } from '@/components/ui';

export default function NewAgent() {
  const router = useRouter();
  const [acct, setAcct] = useState({ name: '', mobile: '', email: '', password: '' });
  const [profile, setProfile] = useState(emptyAgentProfile());
  const [approve, setApprove] = useState(true);
  const [priority, setPriority] = useState('0');
  const [commission, setCommission] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setErr(null);
    setErrors({});
    try {
      const r = await api<{ id: string }>('/api/admin/agents', {
        body: { ...acct, ...profilePayload(profile), approve, priority: Number(priority), commissionRatePercent: commission === '' ? undefined : Number(commission) },
      });
      router.push(`/admin/agents/${r.id}`);
    } catch (e) {
      const ae = e as ApiClientError;
      setErr(ae.message);
      if (ae.fields) setErrors(ae.fields);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/admin/agents" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800"><ArrowLeft className="size-4" /> Agents</Link>
      <PageHeader title="Add agent" subtitle="For agents onboarded offline. Share the password with them securely; they can change it after signing in." />
      <div className="space-y-5">
        {err && <Notice tone="red">{err}</Notice>}
        <Card title="Account">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Full name" required value={acct.name} onChange={(e) => setAcct({ ...acct, name: e.target.value })} error={errors.name} />
            <Input label="Mobile" required value={acct.mobile} onChange={(e) => setAcct({ ...acct, mobile: e.target.value })} error={errors.mobile} />
            <Input label="Email" required type="email" value={acct.email} onChange={(e) => setAcct({ ...acct, email: e.target.value })} error={errors.email} />
            <Input label="Initial password" required type="password" autoComplete="new-password" value={acct.password} onChange={(e) => setAcct({ ...acct, password: e.target.value })} error={errors.password} />
          </div>
        </Card>
        <Card title="Service details">
          <AgentProfileFields value={profile} onChange={setProfile} errors={errors} />
        </Card>
        <Card title="Controls">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
              {Array.from({ length: 11 }, (_, i) => <option key={i} value={i}>{i}</option>)}
            </Select>
            <Input label="Commission rate (%)" type="number" placeholder="Platform default" value={commission} onChange={(e) => setCommission(e.target.value)} />
            <div className="sm:col-span-2">
              <Checkbox checked={approve} onChange={setApprove} label="Approve immediately" description="Only if you have already verified this agent's identity and documents." />
            </div>
          </div>
        </Card>
        <Button size="lg" onClick={submit} loading={busy} disabled={!profile.base}>Create agent</Button>
      </div>
    </div>
  );
}
