'use client';

import { useState } from 'react';
import { FileCog, Save } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { useApi, useFormInit } from '@/lib/client/hooks';
import { Badge, Button, Input, Notice, Select, Skeleton, Textarea, useUi } from '../ui';

type Details = Record<string, string | number | undefined>;
type Template = { id: string; name: string; version: number; legalReviewStatus: string; isDefault?: boolean; state?: string };

const NUMERIC = new Set(['ownerAge', 'tenantAge', 'monthlyRent', 'securityDeposit', 'durationMonths', 'rentDueDay', 'noticePeriodDays', 'lockInMonths', 'escalationPercent', 'maintenanceAmount']);

function toForm(d: Record<string, unknown>): Details {
  const out: Details = {};
  for (const [k, v] of Object.entries(d || {})) {
    if (v == null) continue;
    out[k] = k === 'startDate' ? String(v).slice(0, 10) : (v as string | number);
  }
  return out;
}

/** Strip empty strings so optional numeric fields are not sent as 0. */
function toPayload(f: Details) {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(f)) {
    if (v === '' || v === undefined) continue;
    out[k] = NUMERIC.has(k) ? Number(v) : v;
  }
  return out;
}

export function AgreementEditor({ enquiryId, editable, canGenerate, onChanged }: { enquiryId: string; editable: boolean; canGenerate: boolean; onChanged: () => void }) {
  const { toast } = useUi();
  const { data, loading, error, reload } = useApi<{ agreement: { stage: string; details: Record<string, unknown>; templateId?: string }; templates: Template[] }>(`/api/enquiries/${enquiryId}/agreement`);
  const [form, setF] = useFormInit(data, (d) => toForm(d.agreement.details));
  const f: Details = form || {};
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [tplChoice, setTpl] = useState('');
  const [busy, setBusy] = useState<'save' | 'gen' | null>(null);
  const [missing, setMissing] = useState<string[] | null>(null);

  if (loading && !data) return <Skeleton className="h-64" />;
  if (error) return <Notice tone="red">{error.message}</Notice>;
  if (!data) return null;

  const def = data.templates.find((t) => String(t.id) === String(data.agreement.templateId)) || data.templates.find((t) => t.isDefault) || data.templates[0];
  const tpl = tplChoice || def?.id || '';
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const v = (k: string) => (f[k] ?? '') as string | number;
  const ro = !editable;

  async function save(silent = false) {
    setBusy('save');
    setErrors({});
    try {
      await api(`/api/enquiries/${enquiryId}/agreement`, { method: 'PUT', body: toPayload(f) });
      if (!silent) toast('Agreement details saved');
      return true;
    } catch (e) {
      const ae = e as ApiClientError;
      if (ae.fields) setErrors(ae.fields);
      toast(ae.message, 'error');
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function generate() {
    if (editable && !(await save(true))) return;
    setBusy('gen');
    setMissing(null);
    try {
      await api(`/api/enquiries/${enquiryId}/agreement/generate`, { body: { templateId: tpl || undefined } });
      toast('Agreement PDF prepared. Review it with both parties before signing.');
      void reload();
      onChanged();
    } catch (e) {
      const ae = e as ApiClientError & { message: string };
      if (ae.code === 'incomplete') setMissing(ae.message.replace(/^.*?:\s*/, '').split(/,\s*/));
      toast(ae.message, 'error');
    } finally {
      setBusy(null);
    }
  }

  const selected = data.templates.find((t) => t.id === tpl);

  return (
    <div className="space-y-5">
      {ro && <Notice tone="blue">{['signed', 'e_stamped', 'registered'].includes(data.agreement.stage) ? 'The agreement is signed — details are locked.' : 'Details can be edited after you mark yourself as arrived.'}</Notice>}
      {missing && <Notice tone="amber" title="Fill these before generating">{missing.join(', ')}</Notice>}
      <fieldset disabled={ro} className="space-y-5">
        <Section title="Owner (Licensor)">
          <Input label="Full name" value={v('ownerName')} onChange={set('ownerName')} error={errors.ownerName} />
          <Input label="Age" type="number" value={v('ownerAge')} onChange={set('ownerAge')} error={errors.ownerAge} />
          <Input label="Mobile" value={v('ownerMobile')} onChange={set('ownerMobile')} />
          <Input label="ID type" placeholder="Aadhaar / PAN / Passport" value={v('ownerIdType')} onChange={set('ownerIdType')} />
          <Input label="ID number (masked)" placeholder="XXXX-XXXX-1234" hint="Never enter the full Aadhaar number" value={v('ownerIdNumberMasked')} onChange={set('ownerIdNumberMasked')} error={errors.ownerIdNumberMasked} />
          <Textarea className="sm:col-span-2" rows={2} label="Address" value={v('ownerAddress')} onChange={set('ownerAddress')} />
        </Section>
        <Section title="Tenant (Licensee)">
          <Input label="Full name" value={v('tenantName')} onChange={set('tenantName')} error={errors.tenantName} />
          <Input label="Age" type="number" value={v('tenantAge')} onChange={set('tenantAge')} error={errors.tenantAge} />
          <Input label="Mobile" value={v('tenantMobile')} onChange={set('tenantMobile')} />
          <Input label="ID type" value={v('tenantIdType')} onChange={set('tenantIdType')} />
          <Input label="ID number (masked)" placeholder="XXXX-XXXX-1234" value={v('tenantIdNumberMasked')} onChange={set('tenantIdNumberMasked')} error={errors.tenantIdNumberMasked} />
          <Textarea className="sm:col-span-2" rows={2} label="Permanent address" value={v('tenantAddress')} onChange={set('tenantAddress')} />
        </Section>
        <Section title="Property & terms">
          <Textarea className="sm:col-span-2" rows={2} label="Property address" value={v('propertyAddress')} onChange={set('propertyAddress')} />
          <Input label="Property type" value={v('propertyType')} onChange={set('propertyType')} />
          <Input label="Start date" type="date" value={v('startDate')} onChange={set('startDate')} error={errors.startDate} />
          <Input label="Monthly rent (₹)" type="number" value={v('monthlyRent')} onChange={set('monthlyRent')} error={errors.monthlyRent} />
          <Input label="Security deposit (₹)" type="number" value={v('securityDeposit')} onChange={set('securityDeposit')} error={errors.securityDeposit} />
          <Input label="Duration (months)" type="number" value={v('durationMonths')} onChange={set('durationMonths')} error={errors.durationMonths} />
          <Input label="Rent due day (1-28)" type="number" value={v('rentDueDay')} onChange={set('rentDueDay')} error={errors.rentDueDay} />
          <Input label="Notice period (days)" type="number" value={v('noticePeriodDays')} onChange={set('noticePeriodDays')} />
          <Input label="Lock-in (months)" type="number" value={v('lockInMonths')} onChange={set('lockInMonths')} />
          <Input label="Rent escalation (%)" type="number" value={v('escalationPercent')} onChange={set('escalationPercent')} />
          <Input label="Maintenance (₹ / month)" type="number" value={v('maintenanceAmount')} onChange={set('maintenanceAmount')} error={errors.maintenanceAmount} />
          <Select label="Maintenance paid by" value={v('maintenanceBy')} onChange={set('maintenanceBy')}>
            <option value="">—</option>
            <option value="owner">Owner</option>
            <option value="tenant">Tenant</option>
            <option value="shared">Shared</option>
          </Select>
          <Input label="Permitted use" placeholder="Residential" value={v('permittedUse')} onChange={set('permittedUse')} />
          <Textarea className="sm:col-span-2" label="Additional terms" value={v('additionalTerms')} onChange={set('additionalTerms')} maxLength={5000} />
          <Input label="Witness 1" value={v('witness1')} onChange={set('witness1')} />
          <Input label="Witness 2" value={v('witness2')} onChange={set('witness2')} />
        </Section>
      </fieldset>

      {(editable || canGenerate) && (
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          {canGenerate && data.templates.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <Select label="Template" value={tpl} onChange={(e) => setTpl(e.target.value)} className="flex-1">
                {data.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} v{t.version}
                    {t.state ? ` · ${t.state}` : ''}
                    {t.legalReviewStatus !== 'approved' ? ' · pending legal review' : ''}
                  </option>
                ))}
              </Select>
              {selected && <Badge tone={selected.legalReviewStatus === 'approved' ? 'green' : 'amber'}>{selected.legalReviewStatus === 'approved' ? 'Legally reviewed' : 'Pending legal review'}</Badge>}
            </div>
          )}
          {canGenerate && !data.templates.length && <Notice tone="amber">No active agreement template is configured. Ask an admin to add one.</Notice>}
          <div className="flex flex-wrap gap-2">
            {editable && (
              <Button variant="outline" onClick={() => save()} loading={busy === 'save'} disabled={Boolean(busy)}>
                <Save className="size-4" /> Save details
              </Button>
            )}
            {canGenerate && (
              <Button onClick={generate} loading={busy === 'gen'} disabled={Boolean(busy) || !data.templates.length}>
                <FileCog className="size-4" /> {data.agreement.stage === 'prepared' ? 'Regenerate PDF' : 'Generate agreement PDF'}
              </Button>
            )}
          </div>
          <p className="text-xs text-slate-500">The generated PDF is a prepared draft. It is not e-stamped, notarised or registered.</p>
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-3 text-sm font-bold tracking-wide text-slate-500 uppercase">{title}</p>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </div>
  );
}
