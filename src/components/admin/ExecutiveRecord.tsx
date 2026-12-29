'use client';

import { useState } from 'react';
import { FileUp, Plus, Trash2 } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { useApi, useFormInit } from '@/lib/client/hooks';
import { EXECUTIVE_ROLES } from '@/lib/constants';
import { date, inr, titleCase } from '@/lib/format';
import { AttendanceView } from '../agent/AttendanceView';
import { Badge, Button, Card, Checkbox, EmptyState, ErrorState, Input, Notice, PageSkeleton, Select, StatCard, useUi } from '../ui';

type Values = Record<string, string | boolean>;
type Asset = { name: string; serial?: string; issuedAt?: string; returnedAt?: string };
type Hr = {
  employeeId: string;
  hr: Record<string, string | undefined>;
  kyc: Record<string, string | boolean | undefined>;
  bank: Record<string, string | number | undefined>;
  assets: Asset[];
  balance: { earned: number; paid: number; requested: number; available: number };
  month: { drafts: number; visits: number; completed: number; submitted: number; earnings: number; rating: number | null };
  documents: { kind: string; label: string; file: { id: string; name: string; at: string } | null }[];
  history: { action: string; at: string; by: string }[];
};
type Field = { k: string; label: string; type?: 'date' | 'number' | 'check' | 'tel'; options?: readonly string[]; hint?: string };

const EMPLOYMENT: Field[] = [
  { k: 'role', label: 'Role / Designation', options: EXECUTIVE_ROLES },
  { k: 'branch', label: 'Branch' },
  { k: 'reportsTo', label: 'Reporting manager' },
  { k: 'employmentType', label: 'Employment type', options: ['full_time', 'part_time', 'freelance'] },
  { k: 'joiningDate', label: 'Joining date', type: 'date' },
  { k: 'dateOfBirth', label: 'Date of birth', type: 'date' },
  { k: 'bloodGroup', label: 'Blood group' },
  { k: 'emergencyName', label: 'Emergency contact name' },
  { k: 'emergencyMobile', label: 'Emergency contact mobile', type: 'tel' },
  { k: 'permanentAddress', label: 'Permanent address' },
];
const KYC: Field[] = [
  { k: 'aadhaarLast4', label: 'Aadhaar – last 4 digits', hint: 'Never store the full number' },
  { k: 'panLast4', label: 'PAN – last 4 characters', hint: 'For example 234F' },
  { k: 'aadhaarVerified', label: 'Aadhaar verified', type: 'check' },
  { k: 'panVerified', label: 'PAN verified', type: 'check' },
  { k: 'bankVerified', label: 'Bank account verified', type: 'check' },
  { k: 'policeVerified', label: 'Police verification done', type: 'check' },
];
const BANK: Field[] = [
  { k: 'holder', label: 'Account holder' },
  { k: 'bankName', label: 'Bank name' },
  { k: 'accountLast4', label: 'Account – last 4 digits' },
  { k: 'ifsc', label: 'IFSC' },
  { k: 'upiId', label: 'UPI ID' },
  { k: 'monthlySalary', label: 'Monthly salary (₹)', type: 'number', hint: 'Leave empty for commission only' },
];

function SectionForm({ id, section, title, fields, data, onSaved }: { id: string; section: string; title: string; fields: Field[]; data: Record<string, unknown>; onSaved: () => void }) {
  const { toast } = useUi();
  const [f, setF] = useFormInit(data, (d) => Object.fromEntries(fields.map((x) => [x.k, x.type === 'check' ? Boolean(d[x.k]) : x.type === 'date' ? String(d[x.k] || '').slice(0, 10) : String(d[x.k] ?? '')])) as Values);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  if (!f) return null;
  async function save() {
    setBusy(true);
    setErrors({});
    try {
      await api(`/api/admin/agents/${id}/hr`, { method: 'PUT', body: { [section]: f } });
      toast(`${title} saved`);
      onSaved();
    } catch (e) {
      const x = e as ApiClientError;
      setErrors(Object.fromEntries(Object.entries(x.fields || {}).map(([k, v]) => [k.replace(`${section}.`, ''), v])));
      toast(x.message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title={title}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {fields.map((x) => x.type === 'check' ? <Checkbox key={x.k} label={x.label} checked={Boolean(f[x.k])} onChange={(v) => setF({ ...f, [x.k]: v })} /> : x.options ? (
          <Select key={x.k} label={x.label} value={String(f[x.k])} onChange={(e) => setF({ ...f, [x.k]: e.target.value })} error={errors[x.k]}><option value="">Not set</option>{x.options.map((o) => <option key={o} value={o}>{titleCase(o)}</option>)}</Select>
        ) : <Input key={x.k} label={x.label} hint={x.hint} type={x.type || 'text'} value={String(f[x.k])} onChange={(e) => setF({ ...f, [x.k]: e.target.value })} error={errors[x.k]} />)}
      </div>
      <Button className="mt-5" loading={busy} onClick={save}>Save changes</Button>
    </Card>
  );
}

function Assets({ id, data, onSaved }: { id: string; data: Asset[]; onSaved: () => void }) {
  const { toast } = useUi();
  const [rows, setRows] = useFormInit(data, (d) => d.map((a) => ({ name: a.name, serial: a.serial || '', issuedAt: a.issuedAt?.slice(0, 10) || '', returnedAt: a.returnedAt?.slice(0, 10) || '' })));
  const [busy, setBusy] = useState(false);
  if (!rows) return null;
  const set = (i: number, k: string, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  async function save() {
    setBusy(true);
    try {
      await api(`/api/admin/agents/${id}/hr`, { method: 'PUT', body: { assets: rows } });
      toast('Assets saved');
      onSaved();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="IT Assets & Devices">
      <div className="space-y-4">
        {!rows.length && <EmptyState title="Nothing issued" />}
        {rows.map((r, i) => <div key={i} className="grid items-end gap-3 border-b border-slate-100 pb-4 sm:grid-cols-2 xl:grid-cols-[1.4fr_1.2fr_1fr_1fr_auto]"><Input label="Item" value={r.name} onChange={(e) => set(i, 'name', e.target.value)} /><Input label="Serial / asset no." value={r.serial} onChange={(e) => set(i, 'serial', e.target.value)} /><Input label="Issued on" type="date" value={r.issuedAt} onChange={(e) => set(i, 'issuedAt', e.target.value)} /><Input label="Returned on" type="date" value={r.returnedAt} onChange={(e) => set(i, 'returnedAt', e.target.value)} /><button type="button" aria-label={`Remove item ${i + 1}`} className="rounded-lg p-3 text-slate-500 hover:text-rose-600" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button></div>)}
        <div className="flex gap-2"><Button variant="outline" onClick={() => setRows([...rows, { name: '', serial: '', issuedAt: '', returnedAt: '' }])}><Plus className="size-4" /> Add item</Button><Button loading={busy} onClick={save}>Save changes</Button></div>
      </div>
    </Card>
  );
}

function Documents({ id, docs, onSaved }: { id: string; docs: Hr['documents']; onSaved: () => void }) {
  const { toast } = useUi();
  const [busy, setBusy] = useState<string | null>(null);
  async function upload(kind: string, file: File) {
    setBusy(kind);
    const form = new FormData();
    form.set('kind', kind);
    form.set('file', file);
    try {
      await api(`/api/admin/agents/${id}/files`, { form });
      toast('Document uploaded');
      onSaved();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  }
  return (
    <Card title={`Documents Checklist (${docs.filter((d) => d.file).length}/${docs.length})`}>
      <ul className="divide-y divide-slate-100">{docs.map((d) => (
        <li key={d.kind} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="font-semibold text-slate-900">{d.label}</p>{d.file && <a className="text-sm text-brand-700 hover:underline" href={`/api/documents/${d.file.id}`} target="_blank" rel="noreferrer">{d.file.name} · {date(d.file.at)}</a>}</div><Badge tone={d.file ? 'green' : 'amber'}>{d.file ? 'Uploaded' : 'Pending'}</Badge>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-brand-300 px-3 py-2 text-sm font-semibold text-brand-700 focus-within:ring-2 focus-within:ring-brand-400 hover:bg-brand-50"><FileUp className="size-4" /> {busy === d.kind ? 'Uploading…' : d.file ? 'Replace' : 'Upload'}<input type="file" className="sr-only" disabled={Boolean(busy)} accept="application/pdf,image/jpeg,image/png,image/webp" aria-label={`Upload ${d.label}`} onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) void upload(d.kind, x); }} /></label></li>
      ))}</ul>
    </Card>
  );
}

function Leave({ id }: { id: string }) {
  const { toast } = useUi();
  const [day, setDay] = useState('');
  const [note, setNote] = useState('');
  const [key, setKey] = useState(0);
  async function mark(leave: boolean) {
    try {
      await api(`/api/admin/agents/${id}/attendance`, { body: { day, leave, note: note || undefined } });
      toast(leave ? 'Leave marked' : 'Leave removed');
      setKey((k) => k + 1);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }
  return <div className="space-y-5"><Card title="Mark leave"><div className="grid gap-3 sm:grid-cols-[180px_1fr_auto_auto] sm:items-end"><Input label="Date" type="date" value={day} onChange={(e) => setDay(e.target.value)} /><Input label="Reason" value={note} onChange={(e) => setNote(e.target.value)} /><Button disabled={!day} onClick={() => mark(true)}>Mark leave</Button><Button variant="outline" disabled={!day} onClick={() => mark(false)}>Remove leave</Button></div></Card><AttendanceView base={`/api/admin/agents/${id}/attendance`} reloadKey={key} /></div>;
}

export const RECORD_TABS = [['employment', 'Personal & Employment'], ['kyc', 'KYC & Verification'], ['bank', 'Bank & Payroll'], ['assets', 'IT Assets'], ['documents', 'Documents'], ['attendance', 'Attendance & Leave'], ['performance', 'Performance'], ['history', 'History']] as const;
export type RecordTab = (typeof RECORD_TABS)[number][0];

export function ExecutiveRecord({ id, tab }: { id: string; tab: RecordTab }) {
  const { data: d, error, reload } = useApi<Hr>(`/api/admin/agents/${id}/hr`);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!d) return <PageSkeleton />;
  const m = d.month;
  if (tab === 'employment') return <SectionForm key="hr" id={id} section="hr" title={`Employment – ${d.employeeId}`} fields={EMPLOYMENT} data={d.hr} onSaved={reload} />;
  if (tab === 'kyc') return <div className="space-y-4"><Notice tone="blue">Tick “verified” only after checking the original. Copies are under Documents.</Notice><SectionForm key="kyc" id={id} section="kyc" title="KYC & Verification" fields={KYC} data={d.kyc} onSaved={reload} /></div>;
  if (tab === 'bank') return <div className="space-y-5"><div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="Total earned" value={inr(d.balance.earned)} /><StatCard label="Paid out" value={inr(d.balance.paid)} tone="green" /><StatCard label="Payout requested" value={inr(d.balance.requested)} tone="amber" /><StatCard label="Available" value={inr(d.balance.available)} tone="blue" /></div><SectionForm key="bank" id={id} section="bank" title="Bank & Payroll" fields={BANK} data={d.bank} onSaved={reload} /></div>;
  if (tab === 'assets') return <Assets id={id} data={d.assets} onSaved={reload} />;
  if (tab === 'documents') return <Documents id={id} docs={d.documents} onSaved={reload} />;
  if (tab === 'attendance') return <Leave id={id} />;
  if (tab === 'performance') return <Card title="Performance (This Month)"><div className="grid grid-cols-2 gap-3 lg:grid-cols-3"><StatCard label="Drafts Ready" value={m.drafts} /><StatCard label="Total Visits" value={m.visits} tone="blue" /><StatCard label="Completed" value={m.completed} tone="green" /><StatCard label="Sent to Back Office" value={m.submitted} tone="violet" /><StatCard label="Earnings" value={inr(m.earnings)} tone="green" /><StatCard label="Customer rating (all time)" value={m.rating ?? '—'} tone="amber" /></div></Card>;
  return <Card title="Change history">{d.history.length ? <ul className="divide-y divide-slate-100 text-sm">{d.history.map((h, i) => <li key={i} className="flex justify-between gap-3 py-2.5"><span><strong>{titleCase(h.action)}</strong> by {h.by}</span><span className="text-slate-600">{date(h.at, true)}</span></li>)}</ul> : <EmptyState title="No changes recorded" />}</Card>;
}
