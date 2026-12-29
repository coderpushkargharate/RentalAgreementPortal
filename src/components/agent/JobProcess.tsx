'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Calculator, Check, CircleCheck, ExternalLink, Eye, FilePlus2, FileSearch, IndianRupee, MapPin, MapPinCheck, MessageCircle, Phone, PlayCircle, Plus, Send, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import type { EnquiryStatus } from '@/lib/constants';
import { date, inr } from '@/lib/format';
import { AgreementEditor } from '../enquiry/AgreementEditor';
import { DocumentUpload, TrackingPanel } from '../enquiry/parts';
import { DraftStudio } from '../drafts/DraftStudio';
import { getCurrentPosition } from '../maps/LocationPicker';
import { Badge, Button, Checkbox, Input, Notice, cx } from '../ui';
import type { LatLng } from '@/lib/geo';

type Act = (key: string, fn: () => Promise<unknown>, success: string) => Promise<boolean>;
export type JobView = {
  id: string;
  enquiryId: string;
  status: EnquiryStatus;
  customer: { name: string; mobile?: string };
  property: { address?: string; area?: string; city: string; pinCode: string; location?: LatLng };
  terms: { durationMonths: number; monthlyRent: number; securityDeposit: number };
  pricing?: { items: { code: string; name: string; price: number }[]; total: number; gst?: number; gstPercent?: number; sharedAt?: string };
  payment?: { status: string; amount?: number };
  field?: { clientCalledAt?: string; arrivalGps?: { distanceM?: number; verified?: boolean }; portalAt?: string; portalReference?: string; biometricAt?: string };
  chargeDefaults?: { portalCharge: number; handlingCharge: number; gstPercent: number };
  tracking?: { active: boolean; location: LatLng | null; updatedAt?: string };
  eta?: { minutes?: number; distanceKm?: number; source?: string } | null;
  distanceKm?: number | null;
  directionsUrl?: string;
  timeline?: Partial<Record<'acceptedAt' | 'onTheWayAt' | 'arrivedAt' | 'startedAt' | 'preparedAt' | 'signedAt' | 'completedAt', string>>;
};

export const STEP_LABELS = ['Accept Request', 'Call Client', 'Reach Location', 'Prepare Draft', 'Govt. Portal & Biometric', 'Add Amount', 'Submit to Back Office'];

/** What has really been done, step by step (index 0 = Accept Request). */
export function stepsDone(j: JobView): boolean[] {
  const t = j.timeline || {};
  const closed = j.status === 'completed';
  const signed = closed || j.status === 'signed';
  return [true, Boolean(j.field?.clientCalledAt) || Boolean(t.arrivedAt), Boolean(t.arrivedAt), Boolean(t.preparedAt), (Boolean(j.field?.biometricAt) && signed) || closed, Boolean(j.pricing?.sharedAt) || j.payment?.status === 'paid' || closed, closed];
}

export function Stepper({ done, view, onPick }: { done: boolean[]; view: number; onPick: (i: number) => void }) {
  const list = useRef<HTMLOListElement>(null);
  // Phones show about three steps: keep the current one in the middle.
  useEffect(() => {
    const el = list.current;
    const li = el?.children[view] as HTMLElement | undefined;
    if (el && li) el.scrollLeft = li.offsetLeft - (el.clientWidth - li.clientWidth) / 2;
  }, [view]);
  return (
    <ol ref={list} className="card relative flex overflow-x-auto p-4" aria-label="Job steps">
      {STEP_LABELS.map((l, i) => {
        const reachable = i >= 3 && i <= 5 && done[2];
        return (
          <li key={l} className="relative flex min-w-28 flex-1 flex-col items-center gap-1.5 text-center">
            {i > 0 && <span className={cx('absolute top-4 right-1/2 h-0.5 w-full', done[i] ? 'bg-emerald-600' : 'bg-slate-300')} aria-hidden />}
            <button type="button" disabled={!reachable} onClick={() => onPick(i)} aria-current={view === i ? 'step' : undefined} aria-label={`Step ${i + 1}: ${l}${done[i] ? ', done' : ''}`} className={cx('relative z-10 grid size-8 place-items-center rounded-full border-2 text-sm font-bold', done[i] ? 'border-emerald-700 bg-emerald-700 text-white' : view === i ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-400 bg-white text-slate-700', view === i && 'ring-4 ring-brand-100')}>
              {done[i] ? <Check className="size-4" strokeWidth={3} /> : i + 1}
            </button>
            <span className={cx('text-xs leading-tight sm:text-sm', view === i ? 'font-bold text-brand-700' : 'text-slate-700')}>{l}</span>
          </li>
        );
      })}
    </ol>
  );
}

const time = (d?: string) => (d ? date(d, true) : undefined);
export function ProcessTimeline({ job }: { job: JobView }) {
  const t = job.timeline || {};
  const f = job.field || {};
  const rows: [string, string | undefined, ReactNode?][] = [
    ['Request Accepted', t.acceptedAt],
    ['Client Called', f.clientCalledAt],
    ['On the Way', t.onTheWayAt],
    ['Reached at Location', t.arrivedAt, t.arrivedAt && (f.arrivalGps?.verified ? <Badge tone="green"><Check className="size-3" /> GPS Verified</Badge> : f.arrivalGps?.distanceM != null ? <Badge tone="amber">GPS: {(f.arrivalGps.distanceM / 1000).toFixed(1)} km from the pin</Badge> : null)],
    ['Draft Prepared', t.preparedAt],
    ['Govt. Portal Entry', f.portalAt],
    ['Biometric Completed', f.biometricAt],
    ['Agreement Signed', t.signedAt],
    ['Amount Shared', job.pricing?.sharedAt],
    ['Sent to Back Office', t.completedAt],
  ];
  return (
    <ol className="space-y-2.5">
      {rows.map(([l, at, extra]) => (
        <li key={l} className="flex items-start gap-3 text-sm">
          <span className={cx('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full', at ? 'bg-emerald-700 text-white' : 'border-2 border-slate-300')}>{at && <Check className="size-3" strokeWidth={4} />}</span>
          <span className="min-w-0 flex-1"><span className={at ? 'font-medium text-slate-900' : 'text-slate-600'}>{l}</span>{extra && <span className="mt-1 block">{extra}</span>}</span>
          <span className="text-xs whitespace-nowrap text-slate-600">{time(at)}</span>
        </li>
      ))}
    </ol>
  );
}

const linkCls = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-brand-300 bg-white px-4 font-semibold text-brand-800 hover:bg-brand-50';

/** Opens the phone and records that the client was called. */
export function CallClient({ job, act }: { job: JobView; act: Act }) {
  if (!job.customer.mobile) return null;
  const record = !job.field?.clientCalledAt && ['accepted', 'on_the_way', 'arrived'].includes(job.status);
  return (
    <a href={`tel:+91${job.customer.mobile}`} className={linkCls} onClick={() => record && void act('call', () => api(`/api/enquiries/${job.id}/field`, { body: { action: 'client_called' } }), 'Call noted')}>
      <Phone className="size-4" /> Call Client
    </a>
  );
}

/* ----------------------------- 1–3: travelling ----------------------------- */
export function TravelPanel({ job, act, busy, onStart }: { job: JobView; act: Act; busy: string | null; onStart: () => Promise<void> }) {
  const [finding, setFinding] = useState(false);
  async function reached() {
    setFinding(true);
    // GPS proves the arrival when it is available; without it the arrival is still recorded.
    const at = await getCurrentPosition(8000).catch(() => null);
    setFinding(false);
    await act('status', () => api(`/api/enquiries/${job.id}/status`, { body: { status: 'arrived', ...(at ? { lat: at.lat, lng: at.lng } : {}) } }), 'Marked as reached');
  }
  const go = (status: string, msg: string) => act('status', () => api(`/api/enquiries/${job.id}/status`, { body: { status } }), msg);
  const km = job.eta?.distanceKm ?? job.distanceKm;
  return (
    <div className="card space-y-4 p-4">
      {job.property.location && job.status !== 'arrived' && (
        <div className="relative">
          <TrackingPanel enquiryId={job.id} property={job.property.location} live={job.tracking?.location || null} trackingActive={Boolean(job.tracking?.active)} updatedAt={job.tracking?.updatedAt} eta={job.eta} showRoute pollKey={job.tracking?.updatedAt} hideSummary mapClassName="h-80 lg:h-[420px]" />
          <div className="absolute top-3 left-14 z-[500] rounded-xl bg-white/95 px-4 py-2.5 shadow-pop"><p className="text-sm font-bold text-slate-900">Route to Client</p><p className="text-sm text-slate-700">{km != null ? `${km} km` : '—'}{job.eta?.minutes != null && ` · ${Math.max(1, job.eta.minutes)} min`}</p></div>
        </div>
      )}
      {job.status === 'arrived' && <Notice tone="green" title="You have reached the client">Start the agreement process; the client sees it on their screen.</Notice>}
      <div className="grid gap-3 sm:grid-cols-3">
        {job.directionsUrl && <a href={job.directionsUrl} target="_blank" rel="noreferrer" className={linkCls}><ExternalLink className="size-4" /> Open in Google Maps</a>}
        {job.status === 'accepted' && <Button size="lg" onClick={onStart} loading={busy === 'status'}>I&apos;m on the way <ArrowRight className="size-4" /></Button>}
        {job.status === 'on_the_way' && <Button size="lg" onClick={reached} loading={finding || busy === 'status'}><MapPinCheck className="size-5" /> Mark as Reached</Button>}
        {job.status === 'arrived' && <Button size="lg" variant="accent" onClick={() => go('in_progress', 'Agreement process started')} loading={busy === 'status'}><PlayCircle className="size-5" /> Start Agreement Process</Button>}
      </div>
    </div>
  );
}

const PanelHead = ({ icon, title, sub }: { icon: ReactNode; title: string; sub: string }) => (
  <div className="flex items-center gap-3"><span className="text-brand-600">{icon}</span><div><h2 className="text-xl font-bold">{title}</h2><p className="text-sm text-slate-600">{sub}</p></div></div>
);

/* ------------------------------ 4: the draft ------------------------------- */
export function DraftPanel({ job, reload, editable, canGenerate, onNext }: { job: JobView; reload: () => void; editable: boolean; canGenerate: boolean; onNext: () => void }) {
  const [mode, setMode] = useState<'choose' | 'edit' | 'new'>(job.status === 'in_progress' ? 'choose' : 'edit');
  const [version, setVersion] = useState(0);
  const { data } = useApi<{ agreement: { details: Record<string, unknown> } }>(`/api/enquiries/${job.id}/agreement?v=${version}`);
  const d = data?.agreement.details || {};
  const has = (...k: string[]) => k.every((x) => d[x] !== undefined && d[x] !== null && d[x] !== '');
  const ready = Boolean(job.timeline?.preparedAt);
  const list: [string, boolean][] = [
    ['Property, Owner & Tenant Details', has('propertyAddress', 'ownerName', 'ownerAddress', 'tenantName', 'tenantAddress')],
    ['Rent, Deposit & Agreement Terms', has('monthlyRent', 'securityDeposit', 'durationMonths', 'startDate')],
    ['Agreement PDF', ready],
  ];
  return (
    <div className="card space-y-5 p-5">
      <PanelHead icon={<FileSearch className="size-9" />} title="Prepare Agreement Draft" sub="Use the existing draft or create a new one." />
      {mode === 'choose' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col items-center rounded-2xl border-2 border-brand-500 bg-brand-50 p-5 text-center">
            <FileSearch className="size-12 text-brand-600" /><h3 className="mt-2 text-lg font-bold">View / Use Existing Draft</h3><p className="text-sm text-slate-600">Filled from the booking of this client.</p>
            <ul className="my-4 w-full space-y-2 rounded-xl bg-white p-4 text-left text-sm">{list.map(([l, ok]) => <li key={l} className="flex items-center gap-2"><CircleCheck className={cx('size-5 shrink-0', ok ? 'text-emerald-700' : 'text-slate-300')} /> <span>{l}{!ok && <span className="text-slate-600"> (to complete)</span>}</span></li>)}</ul>
            <Button size="lg" className="mt-auto w-full" onClick={() => setMode('edit')}><Eye className="size-5" /> View & Continue Draft <ArrowRight className="size-4" /></Button>
          </div>
          <div className="flex flex-col items-center rounded-2xl border border-violet-300 bg-violet-50 p-5 text-center">
            <FilePlus2 className="size-12 text-violet-700" /><h3 className="mt-2 text-lg font-bold">Create a New Draft</h3><p className="mb-4 text-sm text-slate-600">Create a fresh draft from an image, a PDF or your voice. Its details replace the matching ones here.</p>
            <Button size="lg" variant="secondary" className="mt-auto w-full" disabled={!editable} onClick={() => setMode('new')}>From Image or Voice <ArrowRight className="size-4" /></Button>
          </div>
        </div>
      )}
      {mode !== 'choose' && !ready && <button type="button" onClick={() => setMode('choose')} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4" /> Draft options</button>}
      {mode === 'new' && (
        <DraftStudio
          heading={false}
          onUse={async (fields) => {
            await api(`/api/enquiries/${job.id}/agreement`, { method: 'PUT', body: fields });
            setVersion((v) => v + 1);
            setMode('edit');
            reload();
          }}
        />
      )}
      {mode === 'edit' && <AgreementEditor key={version} enquiryId={job.id} editable={editable} canGenerate={canGenerate} onChanged={reload} />}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
        <div><p className="font-bold text-slate-900">Next Step</p><p className="text-sm text-slate-600">{ready ? 'The draft is ready.' : 'Generate the agreement PDF to continue.'}</p></div>
        <Button disabled={!ready} onClick={onNext}>Proceed to Govt. Portal & Biometric <ArrowRight className="size-4" /></Button>
      </div>
    </div>
  );
}

/* ------------------------- 5: portal and biometric ------------------------- */
export function PortalPanel({ job, act, busy, reload, onNext }: { job: JobView; act: Act; busy: string | null; reload: () => void; onNext: () => void }) {
  const [ref, setRef] = useState('');
  const f = job.field || {};
  const signed = ['signed', 'completed'].includes(job.status);
  const post = (body: object, msg: string) => act('field', () => api(`/api/enquiries/${job.id}/field`, { body }), msg);
  const box = (n: number, title: string, done: boolean, body: ReactNode) => (
    <li className={cx('rounded-xl border p-4', done ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200')}>
      <p className="flex items-center gap-2 font-bold text-slate-900"><span className={cx('grid size-7 place-items-center rounded-full text-sm', done ? 'bg-emerald-700 text-white' : 'bg-brand-100 text-brand-700')}>{done ? <Check className="size-4" /> : n}</span> {title}</p>
      <div className="mt-3">{body}</div>
    </li>
  );
  return (
    <div className="card space-y-5 p-5">
      <PanelHead icon={<MapPin className="size-9" />} title="Govt. Portal & Biometric" sub="Enter the agreement on the government registration portal, complete the biometric and get the signatures." />
      <ol className="space-y-3">
        {box(1, 'Government portal entry', Boolean(f.portalAt), f.portalAt ? <p className="text-sm text-slate-700">Application no. <strong>{f.portalReference}</strong> · {date(f.portalAt, true)}</p> : (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end"><Input className="flex-1" label="Application / token number" hint="As shown on the government portal after you fill the details there" value={ref} onChange={(e) => setRef(e.target.value)} /><Button loading={busy === 'field'} disabled={ref.trim().length < 3} onClick={() => post({ action: 'portal_done', reference: ref.trim() }, 'Portal entry saved')}>Save</Button></div>
        ))}
        {box(2, 'Biometric of owner and tenant', Boolean(f.biometricAt), f.biometricAt ? <p className="text-sm text-slate-700">Completed · {date(f.biometricAt, true)}</p> : <Button variant="secondary" disabled={!f.portalAt} loading={busy === 'field'} onClick={() => post({ action: 'biometric_done' }, 'Biometric recorded')}>Mark biometric completed</Button>)}
        {box(3, 'Signed agreement', signed, signed ? <p className="text-sm text-slate-700">Uploaded · {date(job.timeline?.signedAt, true)}</p> : <><p className="mb-2 text-sm text-slate-600">Upload the agreement signed by both parties (PDF or photo). The details are locked after this.</p><DocumentUpload enquiryId={job.id} kinds={['signed_agreement']} onUploaded={reload} /></>)}
      </ol>
      <div className="flex justify-end"><Button disabled={!signed} onClick={onNext}>Proceed to Add Amount <ArrowRight className="size-4" /></Button></div>
    </div>
  );
}

/* --------------------------- 6–7: amount and send -------------------------- */
type Line = { name: string; price: string };
export function AmountPanel({ job, act, busy, onRecordPayment, onBack }: { job: JobView; act: Act; busy: string | null; onRecordPayment: () => void; onBack: () => void }) {
  const shared = Boolean(job.pricing?.sharedAt);
  const paid = job.payment?.status === 'paid';
  const def = job.chargeDefaults || { portalCharge: 0, handlingCharge: 0, gstPercent: 0 };
  const [lines, setLines] = useState<Line[]>(() => {
    const own = (job.pricing?.items || []).filter((i) => i.code !== 'gst').map((i) => ({ name: i.name, price: String(i.price) }));
    if (job.pricing?.sharedAt) return own;
    if (!own.length) own.push({ name: 'Rent Agreement Service Fee', price: '' });
    if (def.portalCharge) own.push({ name: 'Biometric & Govt. Portal Charges', price: String(def.portalCharge) });
    if (def.handlingCharge) own.push({ name: 'Document Handling & Processing', price: String(def.handlingCharge) });
    return own;
  });
  const [gst, setGst] = useState(String(job.pricing?.gstPercent ?? def.gstPercent));
  const [editing, setEditing] = useState(!shared);
  const [sure, setSure] = useState(false);
  const { data } = useApi<{ agreement: { details: Record<string, string | number | undefined> } }>(`/api/enquiries/${job.id}/agreement`);
  const d = data?.agreement.details || {};
  const net = lines.reduce((s, l) => s + Math.round(Number(l.price) || 0), 0);
  const tax = Math.round((net * (Number(gst) || 0)) / 100);
  const total = editing ? net + tax : job.pricing?.total || 0;
  const signed = job.status === 'signed';
  const message = [`Legalwing – ${job.enquiryId}`, ...(job.pricing?.items || []).map((i) => `${i.name}: ${inr(i.price)}`), `Total: ${inr(job.pricing?.total || 0)}`, 'Please open your booking to see the breakup and pay.'].join('\n');
  const set = (i: number, p: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));

  async function share() {
    const ok = await act('charges', () => api(`/api/enquiries/${job.id}/charges`, { body: { items: lines.filter((l) => l.name.trim()).map((l) => ({ name: l.name, price: Number(l.price || 0) })), gstPercent: Number(gst || 0) } }), 'Amount shared with the client');
    if (ok) setEditing(false);
  }
  const party = (label: string, name?: string | number) => <div className="rounded-xl border border-brand-200 p-4"><p className="text-sm text-slate-600">{label}</p><p className="font-bold text-slate-900">{name || '—'}</p></div>;
  return (
    <div className="card space-y-5 p-5">
      <PanelHead icon={<Calculator className="size-9" />} title="Add Amount & Confirm" sub="Check the breakup, share it with the client, then send the file to the back office." />
      <div className="grid gap-3 sm:grid-cols-2">{party('Owner (Licensor)', d.ownerName)}{party('Tenant (Licensee)', d.tenantName)}</div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 p-4">
          <h3 className="mb-3 font-bold">Draft Details</h3>
          <dl className="divide-y divide-slate-100 text-sm">
            {([['Monthly Rent', inr(Number(d.monthlyRent ?? job.terms.monthlyRent))], ['Security Deposit', inr(Number(d.securityDeposit ?? job.terms.securityDeposit))], ['Maintenance', d.maintenanceAmount ? inr(Number(d.maintenanceAmount)) : '—'], ['Agreement Period', `${d.durationMonths ?? job.terms.durationMonths} Months`], ['Lock-in Period', d.lockInMonths ? `${d.lockInMonths} Months` : '—']] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-2"><dt className="text-slate-600">{k}</dt><dd className="font-semibold text-slate-900">{v}</dd></div>)}
          </dl>
        </div>
        <div className="rounded-xl border border-slate-200 p-4">
          <h3 className="mb-3 font-bold">Amount Breakup</h3>
          {editing ? (
            <div className="space-y-2">
              {lines.map((l, i) => (
                <div key={i} className="flex gap-2">
                  <input className="input min-w-0 flex-1 py-2 text-sm" aria-label={`Charge ${i + 1} name`} value={l.name} onChange={(e) => set(i, { name: e.target.value })} />
                  <input className="input w-24 shrink-0 py-2 text-right text-sm" type="number" min={0} aria-label={`Charge ${i + 1} amount`} value={l.price} onChange={(e) => set(i, { price: e.target.value })} />
                  <button type="button" className="rounded-lg p-2 text-slate-500 hover:text-rose-600 disabled:opacity-40" disabled={lines.length === 1} aria-label={`Remove charge ${i + 1}`} onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button>
                </div>
              ))}
              <button type="button" onClick={() => setLines([...lines, { name: '', price: '' }])} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><Plus className="size-4" /> Add a charge</button>
              <div className="flex items-center justify-between gap-2 text-sm"><label className="flex items-center gap-2">GST % <input className="input w-20 py-1.5 text-right" type="number" min={0} max={28} value={gst} onChange={(e) => setGst(e.target.value)} /></label><strong>{inr(tax)}</strong></div>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">{job.pricing!.items.map((i) => <li key={i.code} className="flex justify-between gap-3 py-2"><span>{i.name}</span><strong>{inr(i.price)}</strong></li>)}</ul>
          )}
          <p className="mt-3 flex items-center justify-between rounded-lg bg-accent-100 px-4 py-3 font-bold text-slate-900"><span>Total Amount to Collect</span><span className="font-display text-xl">{inr(total)}</span></p>
        </div>
      </div>
      {paid ? <Notice tone="green" title={`Paid: ${inr(job.payment?.amount || 0)}`}>The client&apos;s payment is recorded.</Notice> : (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-4">
          <MessageCircle className="size-8 text-emerald-600" />
          <div className="min-w-56 flex-1"><p className="font-bold text-slate-900">Send Amount to Client</p><p className="text-sm text-slate-600">It appears highlighted on the client&apos;s dashboard, ready to pay.</p></div>
          {editing ? <Button loading={busy === 'charges'} disabled={net <= 0 || lines.some((l) => !l.name.trim() || l.price === '')} title="Fill every charge first" onClick={share}><Send className="size-4" /> Share {inr(total)}</Button> : (
            <>
              <Badge tone="green"><Check className="size-3.5" /> Amount Shared</Badge>
              {job.customer.mobile && <a className="inline-flex h-10 items-center gap-2 rounded-xl border border-brand-300 px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50" href={`https://wa.me/91${job.customer.mobile}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">Send on WhatsApp <ExternalLink className="size-4" /></a>}
              <Button variant="outline" onClick={() => setEditing(true)}>Change</Button>
            </>
          )}
          {shared && <Button variant="outline" onClick={onRecordPayment}><IndianRupee className="size-4" /> Record cash / UPI</Button>}
        </div>
      )}
      <div className="space-y-4 border-t border-slate-100 pt-4">
        {!signed && <Notice tone="amber">Upload the signed agreement in the previous step before sending this file.</Notice>}
        <Checkbox checked={sure} onChange={setSure} label="I have confirmed the amount with the client and want to send this file to the Back Office." />
        <div className="flex flex-wrap justify-between gap-3">
          <Button variant="outline" onClick={onBack}><ArrowLeft className="size-4" /> Back</Button>
          <Button size="lg" disabled={!sure || !signed || editing && !paid || (!shared && !paid)} loading={busy === 'submit'} onClick={() => act('submit', () => api(`/api/enquiries/${job.id}/submit`, { method: 'POST' }), 'Sent to the back office')}><Send className="size-4" /> Send to Back Office</Button>
        </div>
      </div>
    </div>
  );
}

export const SentPanel = () => (
  <div className="card p-8 text-center"><CircleCheck className="mx-auto size-14 text-emerald-600" /><h2 className="mt-3 text-xl font-bold">With the back office</h2><p className="mx-auto mt-1 max-w-md text-slate-600">You will be notified when the registered documents are ready to deliver.</p><Link href="/agent" className="mt-4 inline-block font-semibold text-brand-700 hover:underline">Back to dashboard</Link></div>
);
