'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, ExternalLink, Phone, Send, TriangleAlert } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { useApi, useFormInit } from '@/lib/client/hooks';
import { BACK_OFFICE_CHECKS, BACK_OFFICE_CHECK_LABELS, BACK_OFFICE_STAGES, BACK_OFFICE_STAGE_LABELS, DOCUMENT_KIND_LABELS, type BackOfficeCheck, type BackOfficeStage, type DocumentKind } from '@/lib/constants';
import { date, inr } from '@/lib/format';
import { DocumentList, DocumentUpload, type DocItem } from '../enquiry/parts';
import type { Delivery } from '../enquiry/delivery';
import { Badge, Button, ErrorState, Input, Notice, PageSkeleton, Textarea, cx, useUi, type Tone } from '../ui';

export const STAGE_TONE: Record<BackOfficeStage, Tone> = { verify: 'blue', challan: 'amber', submitted: 'blue', query: 'red', follow_up: 'violet', completed: 'green' };

type Office = {
  stage: BackOfficeStage;
  submittedAt?: string;
  checks?: Partial<Record<BackOfficeCheck, boolean>>;
  grn?: string;
  challanDate?: string;
  challanAmount?: number;
  dscNumber?: string;
  dscDate?: string;
  challanAt?: string;
  governmentReference?: string;
  governmentAt?: string;
  queries?: { text: string; raisedAt: string; reply?: string; resolvedAt?: string }[];
  followUps?: { note: string; at: string }[];
  nextFollowUpAt?: string;
};
type File = {
  id: string;
  enquiryId: string;
  customer: { name: string; mobile: string };
  owner?: { name?: string };
  tenant?: { name?: string };
  property: { address: string; area?: string; city: string; pinCode: string };
  terms: { monthlyRent: number; securityDeposit: number; durationMonths: number };
  agent: { name: string; mobile: string } | null;
  payment?: { status: string; amount?: number };
  documents: DocItem[];
  delivery: Delivery;
  backOffice: Office;
};

const REQUIRED: DocumentKind[] = ['owner_id_proof', 'tenant_id_proof', 'property_proof', 'signed_agreement'];
const Box = ({ title, children, tone }: { title: ReactNode; children: ReactNode; tone?: 'red' }) => (
  <section className={cx('rounded-xl border', tone ? 'border-rose-200' : 'border-slate-200')}><h3 className={cx('rounded-t-xl px-4 py-2.5 font-bold', tone ? 'bg-rose-50 text-rose-900' : 'bg-brand-50 text-slate-900')}>{title}</h3><div className="space-y-3 p-4">{children}</div></section>
);

/** One file in the registration queue: only the form of its current stage is active. */
export function BackOfficeFile({ id, onChange }: { id: string; onChange: () => void }) {
  const { toast, confirm } = useUi();
  const { data: e, error, reload } = useApi<File>(`/api/enquiries/${id}`, { pollMs: 60_000 });
  const [checks, setChecks] = useFormInit(e, (x) => Object.fromEntries(BACK_OFFICE_CHECKS.map((c) => [c, Boolean(x.backOffice.checks?.[c])])) as Record<BackOfficeCheck, boolean>);
  const [ch, setCh] = useFormInit(e, ({ backOffice: b }) => ({ grn: b.grn || '', challanDate: b.challanDate?.slice(0, 10) || '', challanAmount: b.challanAmount ? String(b.challanAmount) : '', dscNumber: b.dscNumber || '', dscDate: b.dscDate?.slice(0, 10) || '' }));
  const [t, setT] = useState({ reference: '', query: '', reply: '', note: '', nextAt: '', registration: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  if (error && !e) return <ErrorState message={error.message} onRetry={reload} />;
  if (!e || !checks || !ch) return <PageSkeleton />;

  const b = e.backOffice;
  const at = BACK_OFFICE_STAGES.indexOf(b.stage);
  const has = (k: string) => e.documents.some((d) => d.kind === k);
  const missing = REQUIRED.filter((k) => !has(k));
  const openQuery = b.queries?.find((x) => !x.resolvedAt);
  const waiting = b.stage === 'submitted' || b.stage === 'follow_up';

  async function send(action: string, body: object, msg: string) {
    setBusy(action);
    setErrors({});
    try {
      await api(`/api/enquiries/${id}/back-office`, { body: { action, ...body } });
      toast(msg);
      setT({ reference: '', query: '', reply: '', note: '', nextAt: '', registration: '' });
      return true;
    } catch (x) {
      setErrors((x as ApiClientError).fields || {});
      toast((x as Error).message, 'error');
      return false;
    } finally {
      setBusy(null);
      void reload();
      onChange();
    }
  }
  async function forward() {
    if (await send('save_checks', { checks }, 'Checks saved')) await send('forward_to_challan', {}, 'Forwarded to challan');
  }
  async function complete() {
    const r = await confirm({ title: 'Send the registered agreement to the client?', body: 'The client can download it at once, and the executive is told to deliver the papers. This cannot be undone.', confirmLabel: 'Complete & send' });
    if (r.ok) await send('complete', { registrationReference: t.registration }, 'Completed and sent to the client');
  }
  const who = (label: string, name?: string, mobile?: string) => (
    <div className="min-w-0"><p className="text-xs text-slate-600">{label}</p><p className="truncate font-bold text-slate-900">{name || '—'}</p>{mobile && <a href={`tel:+91${mobile}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline"><Phone className="size-3.5" /> {mobile}</a>}</div>
  );
  const field = (k: keyof typeof ch & string, label: string, type = 'text') => <Input label={label} type={type} disabled={b.stage !== 'challan'} value={ch[k]} onChange={(x) => setCh({ ...ch, [k]: x.target.value })} error={errors[k]} />;

  return (
    <section className="card min-w-0 space-y-4 p-4" aria-label={`File ${e.enquiryId}`}>
      <div className="flex flex-wrap items-center gap-3"><h2 className="mr-auto text-lg font-bold">Request – {e.enquiryId}</h2><Badge tone={STAGE_TONE[b.stage]}>Current Stage: {BACK_OFFICE_STAGE_LABELS[b.stage]}</Badge><Link href={`/admin/enquiries/${id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">Full booking <ExternalLink className="size-4" /></Link></div>
      <div className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-3">
        {who('Owner (Licensor)', e.owner?.name)}{who('Tenant (Licensee)', e.tenant?.name)}
        <dl className="text-sm">{[['Rent', inr(e.terms.monthlyRent)], ['Deposit', inr(e.terms.securityDeposit)], ['Period', `${e.terms.durationMonths} Months`]].map(([k, v]) => <div key={k} className="flex justify-between gap-2"><dt className="text-slate-600">{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
        {who('Client', e.customer.name, e.customer.mobile)}{who('Executive', e.agent?.name, e.agent?.mobile)}
        <div className="text-sm"><p className="text-xs text-slate-600">Payment</p><Badge tone={e.payment?.status === 'paid' ? 'green' : 'amber'}>{e.payment?.status === 'paid' ? `Paid ${inr(e.payment.amount || 0)}` : e.payment?.status || 'unpaid'}</Badge></div>
      </div>
      <ol className="flex overflow-x-auto pb-1" aria-label="Registration steps">
        {BACK_OFFICE_STAGES.map((s, i) => {
          // A file without objections never passes through "query".
          const done = i < at && !(s === 'query' && !b.queries?.length);
          return <li key={s} aria-current={i === at ? 'step' : undefined} className="relative flex min-w-20 flex-1 flex-col items-center gap-1 text-center text-xs">{i > 0 && <span className={cx('absolute top-3.5 right-1/2 h-0.5 w-full', i <= at ? 'bg-emerald-600' : 'bg-slate-300')} aria-hidden />}<span className={cx('relative z-10 grid size-7 place-items-center rounded-full border-2 font-bold', done || (i === at && s === 'completed') ? 'border-emerald-700 bg-emerald-700 text-white' : i === at ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-400 bg-white')}>{done ? <Check className="size-4" /> : i + 1}</span><span className={cx(i === at && 'font-bold text-brand-700')}>{BACK_OFFICE_STAGE_LABELS[s]}</span></li>;
        })}
      </ol>

      <Box title="Verify – Details Check">
        <p className="text-sm text-slate-700">{[e.property.address, e.property.area, e.property.city].filter(Boolean).join(', ')} – {e.property.pinCode}</p>
        <div className="grid gap-2 sm:grid-cols-2">{BACK_OFFICE_CHECKS.map((c) => <label key={c} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium"><input type="checkbox" className="size-4 accent-emerald-700" disabled={b.stage !== 'verify'} checked={checks[c]} onChange={(x) => setChecks({ ...checks, [c]: x.target.checked })} /> {BACK_OFFICE_CHECK_LABELS[c]}</label>)}</div>
        {b.stage === 'verify' && <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" loading={busy === 'save_checks'} onClick={() => send('save_checks', { checks }, 'Checks saved')}>Save checks</Button><Button disabled={!BACK_OFFICE_CHECKS.every((c) => checks[c])} loading={busy === 'forward_to_challan'} onClick={forward}>Forward to Challan <ArrowRight className="size-4" /></Button></div>}
      </Box>

      {at >= 1 && (
        <Box title="Government Challan & Submission">
          <div className="grid gap-3 sm:grid-cols-3">{field('grn', 'GRN Number')}{field('challanDate', 'Challan Date', 'date')}{field('challanAmount', 'Challan Amount (₹)', 'number')}{field('dscNumber', 'DSC Number')}{field('dscDate', 'DSC Date', 'date')}</div>
          {b.stage === 'challan' && (
            <>
              <Button variant={b.challanAt ? 'outline' : 'primary'} loading={busy === 'save_challan'} onClick={() => send('save_challan', ch, 'Challan saved')}>Save challan details</Button>
              {b.challanAt && <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-end"><Input className="flex-1" label="Government submission number" hint="From the government portal, after you submit there" value={t.reference} onChange={(x) => setT({ ...t, reference: x.target.value })} error={errors.reference} /><Button disabled={t.reference.trim().length < 3} loading={busy === 'submit_government'} onClick={() => send('submit_government', { reference: t.reference }, 'Marked as submitted')}><Send className="size-4" /> Mark as submitted</Button></div>}
            </>
          )}
          {b.governmentAt && <p className="text-sm text-slate-700">Submitted {date(b.governmentAt, true)} · No. <strong>{b.governmentReference}</strong></p>}
        </Box>
      )}

      {at >= 2 && (
        <Box tone={openQuery ? 'red' : undefined} title={<span className="flex items-center gap-2"><TriangleAlert className="size-5" /> Government Query / Objection</span>}>
          {!b.queries?.length && <p className="text-sm text-slate-700">No query from the government.</p>}
          {b.queries?.map((x, i) => <div key={i} className="rounded-lg bg-slate-50 p-3 text-sm"><p className="font-semibold text-slate-900">{x.text}</p><p className="text-xs text-slate-600">Received {date(x.raisedAt, true)}</p>{x.reply && <p className="mt-1 text-emerald-800">Reply: {x.reply} · {date(x.resolvedAt, true)}</p>}</div>)}
          {openQuery && <><Textarea label="Reply sent to the government" value={t.reply} onChange={(x) => setT({ ...t, reply: x.target.value })} error={errors.reply} /><Button disabled={t.reply.trim().length < 3} loading={busy === 'resolve_query'} onClick={() => send('resolve_query', { reply: t.reply }, 'Query answered')}>Query answered</Button></>}
          {waiting && <div className="flex flex-col gap-2 sm:flex-row sm:items-end"><Input className="flex-1" label="New query / objection" value={t.query} onChange={(x) => setT({ ...t, query: x.target.value })} error={errors.text} /><Button variant="outline" disabled={t.query.trim().length < 3} loading={busy === 'raise_query'} onClick={() => send('raise_query', { text: t.query }, 'Query recorded')}>Record query</Button></div>}
        </Box>
      )}

      {(waiting || Boolean(b.followUps?.length)) && (
        <Box title="Follow-up">
          {b.followUps?.map((x, i) => <p key={i} className="text-sm"><span className="text-slate-600">{date(x.at, true)}:</span> {x.note}</p>)}
          {b.nextFollowUpAt && waiting && <p className="text-sm font-semibold">Next follow-up: {date(b.nextFollowUpAt)}</p>}
          {waiting && <div className="grid gap-2 sm:grid-cols-[1fr_170px_auto] sm:items-end"><Input label="Call / visit note" value={t.note} onChange={(x) => setT({ ...t, note: x.target.value })} error={errors.note} /><Input label="Next follow-up" type="date" value={t.nextAt} onChange={(x) => setT({ ...t, nextAt: x.target.value })} error={errors.nextAt} /><Button variant="outline" disabled={t.note.trim().length < 3} loading={busy === 'follow_up'} onClick={() => send('follow_up', { note: t.note, nextAt: t.nextAt || undefined }, 'Follow-up saved')}>Save</Button></div>}
        </Box>
      )}

      {waiting && (
        <Box title="Registered by the government – send to client">
          <p className="text-sm text-slate-700">Upload the challan and the registered agreement, then enter the registration number.</p>
          <DocumentUpload enquiryId={id} kinds={['government_challan', 'registered_agreement']} onUploaded={reload} />
          <p className="flex flex-wrap gap-2">{(['government_challan', 'registered_agreement'] as const).map((k) => <Badge key={k} tone={has(k) ? 'green' : 'amber'}>{DOCUMENT_KIND_LABELS[k]}: {has(k) ? 'uploaded' : 'pending'}</Badge>)}</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end"><Input className="flex-1" label="Registration number" value={t.registration} onChange={(x) => setT({ ...t, registration: x.target.value })} error={errors.registrationReference} /><Button variant="success" disabled={!has('government_challan') || !has('registered_agreement') || t.registration.trim().length < 3} loading={busy === 'complete'} onClick={complete}><Send className="size-4" /> Complete & send to client</Button></div>
        </Box>
      )}
      {b.stage === 'completed' && <Notice tone="green" title="Completed & sent to client">Sent {date(e.delivery.sentAt, true)}{e.delivery.deliveredAt ? ` · papers delivered ${date(e.delivery.deliveredAt, true)}` : ' · the executive still has to deliver the papers'}.</Notice>}

      <Box title="Documents">
        {missing.length > 0 ? <Notice tone="amber" title="Pending documents">{missing.map((k) => DOCUMENT_KIND_LABELS[k]).join(', ')}. Ask the executive or the client to upload them.</Notice> : <p className="text-sm font-medium text-emerald-800">No pending documents.</p>}
        <DocumentList docs={e.documents} />
      </Box>
    </section>
  );
}
