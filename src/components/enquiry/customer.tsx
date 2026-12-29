'use client';

import { useState, type ReactNode } from 'react';
import { ArrowLeftRight, ArrowRight, BadgeCheck, CalendarCheck, Car, Check, CheckCircle2, Clock, Copy, CreditCard, FileText, Handshake, Landmark, MapPin, MessageCircle, Phone, ReceiptText, ShieldCheck, Smartphone, Star, UserRound, Zap } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import type { EnquiryStatus } from '@/lib/constants';
import type { LatLng } from '@/lib/geo';
import { date, inr, titleCase } from '@/lib/format';
import type { Delivery } from './delivery';
import type { ActivityItem, AgreementInfo, DocItem } from './parts';
import { Avatar, Badge, Button, Notice, Skeleton, cx, useUi } from '../ui';

// Customer-side booking screens: booked, on the way, in progress, work completed.

export type Pricing = { items: { code: string; name: string; price: number }[]; total: number; mrp?: number; gst?: number; sharedAt?: string };
export type CustomerEnquiry = {
  id: string;
  enquiryId: string;
  status: EnquiryStatus;
  createdAt: string;
  customer: { name: string; mobile: string };
  property: { address: string; area?: string; city: string; pinCode: string; type: string; location: LatLng | null };
  terms: { durationMonths: number; monthlyRent: number; securityDeposit: number; startDate: string };
  preferredVisit: { date: string; slot: 'morning' | 'afternoon' | 'evening' };
  owner?: { name?: string; mobile?: string };
  tenant?: { name?: string; mobile?: string };
  instructions?: string;
  pricing?: Pricing;
  payment: { status: string; amount?: number; method?: string; at?: string };
  onlinePayment: boolean;
  timeline?: Partial<Record<'acceptedAt' | 'onTheWayAt' | 'arrivedAt' | 'startedAt' | 'preparedAt' | 'signedAt' | 'completedAt', string>>;
  feedback?: { rating?: number; comment?: string; byRole?: string; at?: string };
  cancellation?: { reason?: string; by?: string; at?: string };
  agent: { name: string; mobile: string | null; email: string | null; photoUrl: string | null; distanceKm?: number | null; mobileHiddenReason: string | null; completed: number; rating: number | null } | null;
  tracking: { active: boolean; location: LatLng | null; updatedAt?: string; ageSeconds: number | null };
  eta: { minutes?: number; distanceKm?: number; source?: string } | null;
  directionsUrl: string | null;
  documents: DocItem[];
  agreement: AgreementInfo;
  activity: ActivityItem[];
  delivery: Delivery;
  progress: Progress;
  requestedAgent: { id: string; name: string; expiresAt: string } | null;
};
export type Progress = { visit: string | null; challan: string | null; submitted: string | null; registered: string | null; delivered: string | null };

export function BookingId({ id }: { id: string }) {
  const { toast } = useUi();
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard?.writeText(id).then(() => toast('Booking ID copied'), () => toast('Could not copy', 'error'))}
      className="inline-flex items-center gap-2 rounded-xl bg-brand-50 px-3.5 py-2 font-bold text-slate-900 hover:bg-brand-100"
      aria-label={`Copy booking ID ${id}`}
    >
      Booking ID: {id} <Copy className="size-4 text-brand-600" />
    </button>
  );
}

export function StageTitle({ icon, title, sub }: { icon: ReactNode; title: string; sub: string }) {
  return (
    <div className="mb-6 text-center">
      <h1 className="flex items-center justify-center gap-3 text-2xl font-extrabold sm:text-4xl">{icon} {title}</h1>
      <p className="mt-1.5 text-slate-600">{sub}</p>
    </div>
  );
}

const Rating = ({ rating, completed }: { rating: number | null; completed: number }) => (
  <span className="flex flex-wrap items-center gap-1 text-sm text-slate-700">
    {rating != null && <><Star className="size-4 fill-accent-400 text-accent-400" /> <strong>{rating}</strong></>}
    <span>({completed} booking{completed === 1 ? '' : 's'} done)</span>
  </span>
);

export function ContactButtons({ mobile, message, hiddenReason }: { mobile: string | null; message: string; hiddenReason?: string | null }) {
  if (!mobile) return hiddenReason ? <p className="text-sm text-slate-600">Executive&apos;s number: {hiddenReason.toLowerCase()}.</p> : null;
  const cls = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-brand-500 bg-white px-3 font-semibold text-brand-700 hover:bg-brand-50';
  return (
    <div className="grid grid-cols-2 gap-3">
      <a href={`tel:${mobile}`} className={cls}><Phone className="size-4" /> Call Executive</a>
      <a href={`https://wa.me/91${mobile.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className={cls}><MessageCircle className="size-4 text-emerald-600" /> WhatsApp</a>
    </div>
  );
}

type Step = { title: string; sub?: ReactNode; state: 'done' | 'now' | 'todo' };
export function VerticalSteps({ steps }: { steps: Step[] }) {
  return (
    <ol className="relative">
      {steps.map((s, i) => (
        <li key={s.title} className={cx('relative flex gap-3.5 rounded-xl px-3 py-2.5', s.state === 'now' && 'bg-brand-100/70')} aria-current={s.state === 'now' ? 'step' : undefined}>
          {i < steps.length - 1 && <span className={cx('absolute top-9 left-[27px] h-[calc(100%-16px)] w-0.5', s.state === 'done' ? 'bg-emerald-300' : 'bg-slate-200')} aria-hidden />}
          <span className={cx('relative z-10 mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border-4', s.state === 'done' ? 'border-emerald-600 bg-emerald-600 text-white' : s.state === 'now' ? 'border-brand-600 bg-white' : 'border-slate-300 bg-white')}>
            {s.state === 'done' && <Check className="size-4" strokeWidth={3} />}
          </span>
          <span className="min-w-0"><span className="block font-semibold text-slate-900">{s.title}</span>{s.sub && <span className="block text-sm text-slate-600">{s.sub}</span>}</span>
        </li>
      ))}
    </ol>
  );
}

const etaText = (e: CustomerEnquiry) => (e.eta?.minutes != null ? `ETA: ${Math.max(1, e.eta.minutes)} min${e.eta.distanceKm != null ? ` (${e.eta.distanceKm} km)` : ''}` : null);

function visitSteps(e: CustomerEnquiry): Step[] {
  const t = e.timeline || {};
  const started = ['in_progress', 'agreement_prepared', 'signed', 'completed'].includes(e.status);
  const workDone = Boolean(e.pricing?.sharedAt) || e.status === 'completed';
  const steps: Step[] = [
    { title: 'Appointment Confirmed', sub: date(e.createdAt, true), state: 'done' },
    { title: 'Executive Assigned', sub: e.agent?.name, state: 'done' },
  ];
  if (e.status === 'accepted' || e.status === 'on_the_way') {
    steps.push({ title: 'Executive On the Way', sub: e.status === 'on_the_way' ? etaText(e) || 'Coming to your location' : 'Not started yet', state: e.status === 'on_the_way' ? 'now' : 'todo' });
    steps.push({ title: 'Visit & Agreement Process', sub: 'At your location', state: 'todo' });
    return steps;
  }
  steps.push({ title: 'Executive Arrived', sub: t.arrivedAt ? date(t.arrivedAt, true) : undefined, state: started || workDone ? 'done' : 'now' });
  steps.push({ title: 'Agreement Process', sub: workDone ? 'Completed' : started ? 'Collecting details & preparing draft…' : 'About to start', state: workDone ? 'done' : started ? 'now' : 'todo' });
  steps.push({ title: 'Work Completed', sub: workDone ? 'Details submitted' : undefined, state: workDone ? 'done' : 'todo' });
  return steps;
}

export function ExecutiveCard({ e, banner }: { e: CustomerEnquiry; banner?: ReactNode }) {
  if (!e.agent) return null;
  return (
    <div className="card space-y-4 p-5">
      <BookingId id={e.enquiryId} />
      {banner}
      <div className="flex items-center gap-4">
        <Avatar name={e.agent.name} src={e.agent.photoUrl} className="size-20 text-xl" />
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-lg font-bold text-slate-900"><span className="truncate">{e.agent.name}</span><BadgeCheck className="size-5 shrink-0 fill-brand-600 text-white" aria-label="Verified" /></p>
          <p className="text-sm text-slate-600">Field Executive</p>
          <Rating rating={e.agent.rating} completed={e.agent.completed} />
        </div>
      </div>
      <ContactButtons mobile={e.agent.mobile} hiddenReason={e.agent.mobileHiddenReason} message={`Hello, this is about my rent agreement booking ${e.enquiryId}.`} />
      <div className="border-t border-slate-100 pt-3"><VerticalSteps steps={visitSteps(e)} /></div>
    </div>
  );
}

export const OnTheWayBanner = ({ e }: { e: CustomerEnquiry }) => (
  <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-4" aria-live="polite">
    <span className="grid size-12 shrink-0 place-items-center rounded-full bg-emerald-200 text-emerald-800"><Car className="size-6" /></span>
    <div><p className="font-bold text-slate-900">{e.status === 'on_the_way' ? 'Executive is On the Way' : 'Executive Assigned'}</p><p className="text-sm text-slate-700">{etaText(e) || (e.status === 'on_the_way' ? 'Waiting for the live location' : 'You will see the live location once the executive starts')}</p></div>
  </div>
);

export function LocationBar({ e }: { e: CustomerEnquiry }) {
  const cell = 'flex min-w-0 items-start gap-3';
  return (
    <div className="card grid gap-4 p-5 sm:grid-cols-[2fr_1fr_1fr]">
      <div className={cell}><MapPin className="size-6 shrink-0 text-brand-600" /><div className="min-w-0"><p className="font-bold text-slate-900">Your Location</p><p className="text-sm break-words text-slate-600">{e.property.address}, {[e.property.area, e.property.city].filter(Boolean).join(', ')} – {e.property.pinCode}</p></div></div>
      <div className={cell}><ArrowLeftRight className="size-6 shrink-0 text-brand-600" /><div><p className="font-bold text-slate-900">Distance</p><p className="text-slate-800">{e.eta?.distanceKm != null ? `${e.eta.distanceKm} km` : '—'}</p></div></div>
      <div className={cell}><Clock className="size-6 shrink-0 text-brand-600" /><div><p className="font-bold text-slate-900">Estimated Arrival (ETA)</p><p>{e.eta?.minutes != null ? <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 font-bold text-emerald-900">{Math.max(1, e.eta.minutes)} min</span> : '—'}</p></div></div>
    </div>
  );
}

/** What is happening at the property. Each step is taken from recorded work, never guessed ahead. */
export function ProcessSteps({ e }: { e: CustomerEnquiry }) {
  const ids = e.documents.some((d) => d.kind === 'owner_id_proof' || d.kind === 'tenant_id_proof');
  const at = e.status === 'arrived' ? -1 : e.status === 'in_progress' ? (ids ? 1 : 0) : e.status === 'agreement_prepared' ? 3 : 4;
  const list = [
    { icon: UserRound, title: 'Collecting Owner & Tenant Details', sub: 'The executive is collecting the required details and documents.' },
    { icon: ShieldCheck, title: 'Document Verification', sub: 'Checking ID proofs and property documents.' },
    { icon: FileText, title: 'Draft Preparation', sub: 'Preparing the rent agreement draft.' },
    { icon: CheckCircle2, title: 'Review & Confirmation', sub: 'You review and confirm the agreement draft.' },
    { icon: Handshake, title: 'Registration & Handover', sub: 'Our back office completes registration and hands over the copy.' },
  ];
  return (
    <div className="card p-5">
      <h2 className="text-xl font-bold">Agreement Process {e.status === 'arrived' ? 'Starting' : 'in Progress'}</h2>
      <p className="text-sm text-slate-600">The executive is at your location. Please keep the documents ready.</p>
      <ol className="mt-4 divide-y divide-slate-100">
        {list.map((s, i) => (
          <li key={s.title} className={cx('flex items-center gap-4 px-2 py-3.5', i === at && 'rounded-xl bg-brand-50')}>
            <span className={cx('grid size-11 shrink-0 place-items-center rounded-full', i < at ? 'bg-emerald-100 text-emerald-700' : i === at ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500')}>{i < at ? <Check className="size-5" /> : <s.icon className="size-5" />}</span>
            <div className="min-w-0 flex-1"><p className="font-semibold text-slate-900">{i + 1}. {s.title}</p><p className="text-sm text-slate-600">{s.sub}</p></div>
            <Badge tone={i < at ? 'green' : i === at ? 'blue' : 'slate'}>{i < at ? 'Done' : i === at ? 'In Progress' : 'Pending'}</Badge>
          </li>
        ))}
      </ol>
      <Notice className="mt-4">You will get a notification once the draft is ready for review.</Notice>
    </div>
  );
}

/* ------------------------------ Booked screen ------------------------------ */
type Nearby = { agentId: string; name: string; photoUrl: string | null; available: boolean; onVisit: boolean; distanceKm: number; completed: number; rating: number | null };

export function BookedSuccess({ e, onChange }: { e: CustomerEnquiry; onChange: () => void }) {
  const { toast } = useUi();
  const [busy, setBusy] = useState<string | null>(null);
  const p = e.property;
  const q = p.location ? new URLSearchParams({ lat: String(p.location.lat), lng: String(p.location.lng), pinCode: p.pinCode, area: p.area || '', city: p.city }) : null;
  const { data, error } = useApi<Nearby[]>(q ? `/api/agents/nearby?${q}` : null, { pollMs: 60_000 });

  async function choose(a: Nearby) {
    setBusy(a.agentId);
    try {
      await api(`/api/enquiries/${e.id}/choose-agent`, { body: { agentId: a.agentId } });
      toast(`Request sent to ${a.name}`);
    } catch (x) {
      toast((x as Error).message, 'error');
    } finally {
      setBusy(null);
      onChange();
    }
  }
  const row = (k: string, v: ReactNode) => <div key={k}><dt className="text-sm text-slate-600">{k}</dt><dd className="font-semibold break-words text-slate-900">{v}</dd></div>;
  return (
    <div className="space-y-5">
      <div className="text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-600 text-white"><Check className="size-9" strokeWidth={3} /></span>
        <h1 className="mt-3 text-2xl font-extrabold sm:text-4xl">Appointment Booked Successfully!</h1>
        <p className="mt-1 text-slate-600">Your booking request for a New Rent Agreement has been received.</p>
      </div>
      <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <BookingId id={e.enquiryId} />
        <div><p className="text-sm text-slate-600">Appointment Status</p><Badge tone="green"><CheckCircle2 className="size-3.5" /> Booked</Badge></div>
        <div><p className="text-sm text-slate-600">Requested On</p><p className="font-semibold text-slate-900">{date(e.createdAt, true)}</p></div>
      </div>
      <div className="card p-5">
        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><CalendarCheck className="size-5 text-brand-600" /> Booking Summary</h2>
        <dl className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {row('Service', 'New Rent Agreement')}
          {row('Name', e.customer.name)}
          {row('Mobile', e.customer.mobile)}
          {row('Location', p.address)}
          {row('Area', [p.area, p.city].filter(Boolean).join(', '))}
        </dl>
      </div>
      <div className="card p-5">
        <h2 className="text-lg font-bold">Nearby Executives</h2>
        <p className="mb-4 text-sm text-slate-600">
          {e.requestedAgent ? `Request sent to ${e.requestedAgent.name}. Waiting for their answer; you can also choose someone else.` : 'Choose an available executive near your location. If you do not choose, the nearest one who accepts is assigned.'}
        </p>
        {error && <Notice tone="amber">{error.message}</Notice>}
        {!data && !error && <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-56" />)}</div>}
        {data?.length === 0 && <Notice>No executive is listed near this location yet. Our team will assign one for you and you will be notified.</Notice>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data?.map((a) => {
            const asked = e.requestedAgent?.id === a.agentId;
            return (
              <div key={a.agentId} className={cx('flex flex-col rounded-2xl border p-4', asked ? 'border-brand-600 ring-1 ring-brand-600' : 'border-slate-200')}>
                <div className="flex items-center gap-3">
                  <Avatar name={a.name} src={a.photoUrl} className="size-16 text-lg" />
                  <div className="min-w-0"><p className="flex items-center gap-1 font-bold text-slate-900"><span className="truncate">{a.name}</span><BadgeCheck className="size-4 shrink-0 fill-brand-600 text-white" aria-label="Verified" /></p><p className="text-sm text-slate-600">Field Executive</p><Rating rating={a.rating} completed={a.completed} /></div>
                </div>
                <p className="mt-3 flex items-center gap-2 text-sm"><MapPin className="size-4 text-brand-600" /> <strong>~{a.distanceKm} km away</strong> <span className="text-slate-600">from your location</span></p>
                <p className={cx('mt-2 flex items-center gap-2 text-sm font-semibold', !a.available ? 'text-slate-600' : a.onVisit ? 'text-amber-700' : 'text-emerald-700')}><Zap className="size-4" /> {!a.available ? 'Not available now' : a.onVisit ? 'On another visit' : 'Available Now'}</p>
                <Button className="mt-4 w-full" variant={asked ? 'outline' : 'primary'} disabled={!a.available || asked} loading={busy === a.agentId} onClick={() => choose(a)}>{asked ? 'Request sent' : <>Select Executive <ArrowRight className="size-4" /></>}</Button>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-sm text-slate-600">The executive you choose sees your name, number and address and can call you. Once they accept, you can call them from this page.</p>
      </div>
    </div>
  );
}

/* --------------------------------- Payment --------------------------------- */
type Order = { alreadyPaid: true } | { alreadyPaid: false; orderId: string; amount: number; keyId: string; enquiryId: string; name: string; mobile: string; email?: string };
type RzpResult = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayCtor = new (o: Record<string, unknown>) => { open: () => void };

function loadCheckout(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error('The payment window could not be opened.')));
    s.onerror = () => {
      s.remove();
      reject(new Error('The payment window could not be loaded. Check your internet connection.'));
    };
    document.head.appendChild(s);
  });
}

const METHODS = [
  { key: 'upi', label: 'UPI', sub: 'Google Pay, PhonePe, Paytm and more', icon: Smartphone },
  { key: 'card', label: 'Debit / Credit Card', sub: 'Visa, Mastercard, RuPay', icon: CreditCard },
  { key: 'netbanking', label: 'Net Banking', sub: 'All major banks', icon: Landmark },
] as const;

export function PaymentPanel({ e, onChange }: { e: CustomerEnquiry; onChange: () => void }) {
  const { toast } = useUi();
  const [method, setMethod] = useState<(typeof METHODS)[number]['key']>('upi');
  const [busy, setBusy] = useState(false);
  const pr = e.pricing;
  if (e.payment.status === 'paid')
    return (
      <div className="card p-6 text-center">
        <CheckCircle2 className="mx-auto size-12 text-emerald-600" />
        <h2 className="mt-2 text-xl font-bold">Payment received</h2>
        <p className="font-display text-3xl font-extrabold text-slate-900">{inr(e.payment.amount)}</p>
        <p className="mt-1 text-sm text-slate-600">{[e.payment.method && titleCase(e.payment.method), date(e.payment.at, true)].filter(Boolean).join(' · ')}</p>
      </div>
    );
  if (e.payment.status === 'waived' || !pr?.sharedAt) return null;

  async function pay() {
    setBusy(true);
    try {
      const [Razorpay, o] = await Promise.all([loadCheckout(), api<Order>(`/api/enquiries/${e.id}/pay`, { method: 'POST' })]);
      if (o.alreadyPaid) {
        toast('This booking is already paid');
        onChange();
        return setBusy(false);
      }
      new Razorpay({
        key: o.keyId,
        order_id: o.orderId,
        amount: o.amount,
        currency: 'INR',
        name: 'Legalwing',
        description: `Rent agreement ${o.enquiryId}`,
        prefill: { name: o.name, contact: o.mobile, email: o.email, method },
        theme: { color: '#1259f0' },
        modal: { ondismiss: () => setBusy(false) },
        handler: (r: RzpResult) => {
          api<{ paid: boolean }>(`/api/enquiries/${e.id}/pay/verify`, { body: { orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature } })
            .then((x) => toast(x.paid ? 'Payment received. Thank you!' : 'Payment is being confirmed by the bank. This page updates once it is done.', x.paid ? 'success' : 'info'))
            .catch((x: Error) => toast(x.message, 'error'))
            .finally(() => {
              setBusy(false);
              onChange();
            });
        },
      }).open();
    } catch (x) {
      toast((x as Error).message, 'error');
      setBusy(false);
    }
  }

  return (
    <div className="card border-brand-300 p-5 ring-2 ring-brand-100" id="payment">
      <h2 className="text-xl font-bold">Make Payment to Proceed</h2>
      <p className="text-sm text-slate-600">The executive has completed the work and shared the final amount.</p>
      <div className="mt-4 rounded-xl bg-brand-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-bold text-slate-900">Rent Agreement</p>
          <p className="flex flex-wrap items-center gap-2"><span className="font-display text-3xl font-extrabold text-slate-900">{inr(pr.total)}</span>{pr.mrp && pr.mrp > pr.total ? <><s className="text-slate-600">{inr(pr.mrp)}</s><Badge tone="green">Save {inr(pr.mrp - pr.total)}</Badge></> : null}</p>
        </div>
        <ul className="mt-3 space-y-1.5 border-t border-brand-200 pt-3 text-sm">{pr.items.map((i) => <li key={i.code} className="flex justify-between gap-3"><span>{i.name}</span><span className="font-semibold">{inr(i.price)}</span></li>)}</ul>
      </div>
      {e.onlinePayment ? (
        <>
          <p className="mt-5 mb-2 font-semibold text-slate-900">Choose Payment Method</p>
          <div className="space-y-2" role="radiogroup" aria-label="Payment method">
            {METHODS.map((m) => (
              <button key={m.key} type="button" role="radio" aria-checked={method === m.key} onClick={() => setMethod(m.key)} className={cx('flex w-full items-center gap-3 rounded-xl border p-3.5 text-left', method === m.key ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'border-slate-200 hover:border-brand-400')}>
                <span className={cx('size-4 rounded-full border-2', method === m.key ? 'border-[5px] border-brand-600' : 'border-slate-400')} />
                <m.icon className="size-6 text-brand-600" /><span><span className="block font-semibold text-slate-900">{m.label}</span><span className="block text-sm text-slate-600">{m.sub}</span></span>
              </button>
            ))}
          </div>
          <Button size="lg" className="mt-4 h-14 w-full text-lg" loading={busy} onClick={pay}>Pay {inr(pr.total)} Securely <ArrowRight className="size-5" /></Button>
          <div className="mt-4 grid gap-3 text-sm text-slate-600 sm:grid-cols-3">
            <p className="flex items-center gap-2"><ShieldCheck className="size-5 text-emerald-600" /> Secure payment by Razorpay</p>
            <p className="flex items-center gap-2"><Zap className="size-5 text-emerald-600" /> Confirmed here at once</p>
            <p className="flex items-center gap-2"><ReceiptText className="size-5 text-emerald-600" /> Payment saved in your account</p>
          </div>
        </>
      ) : (
        <Notice className="mt-4" title={`Pay ${inr(pr.total)} to the executive`}>Pay by UPI, cash or card while the executive is with you. They record it and this page then shows it as paid.</Notice>
      )}
    </div>
  );
}

/* ----------------------------- Progress in lists ---------------------------- */
export function ProgressDots({ progress }: { progress: Progress }) {
  const steps: [keyof Progress, string][] = [['visit', 'Visit'], ['challan', 'Challan & DSC'], ['submitted', 'Submitted Copy'], ['registered', 'Govt. Registration'], ['delivered', 'Delivery']];
  const now = steps.findIndex(([k]) => !progress[k]);
  return (
    <ol className="flex min-w-[340px]">
      {steps.map(([k, label], i) => {
        const done = Boolean(progress[k]);
        return (
          <li key={k} className="relative flex flex-1 flex-col items-center gap-1 text-center">
            {i > 0 && <span className={cx('absolute top-2.5 right-1/2 h-0.5 w-full', done ? 'bg-emerald-400' : 'bg-slate-200')} aria-hidden />}
            <span className={cx('relative z-10 grid size-5.5 place-items-center rounded-full border-2', done ? 'border-emerald-600 bg-emerald-600 text-white' : i === now ? 'border-brand-600 bg-white' : 'border-slate-300 bg-white')}>{done ? <Check className="size-3" strokeWidth={4} /> : i === now ? <span className="size-2 rounded-full bg-brand-600" /> : null}</span>
            <span className={cx('text-xs leading-tight', i === now ? 'font-bold text-slate-900' : 'text-slate-600')}>{label}<span className="sr-only">{done ? ' (done)' : ' (pending)'}</span></span>
          </li>
        );
      })}
    </ol>
  );
}
