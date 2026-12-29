'use client';

import { use, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Car, Check, FileCheck2, PackageCheck, Truck, ExternalLink, FileSignature, IndianRupee, MapPin, MessageCircle, Navigation, Phone, Undo2, X } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { isBackOfficeKind, type DeliveryAction } from '@/lib/constants';
import { PROPERTY_TYPE_LABELS, TRACKABLE_STATUSES, VISIT_SLOT_LABELS, type EnquiryStatus, type PropertyType } from '@/lib/constants';
import type { LatLng } from '@/lib/geo';
import { date, inr, titleCase } from '@/lib/format';
import { LiveLocation, shareOnOpen, type LiveLocationHandle } from '@/components/agent/LiveLocation';
import { AmountPanel, CallClient, DraftPanel, PortalPanel, ProcessTimeline, SentPanel, Stepper, TravelPanel, stepsDone, type JobView } from '@/components/agent/JobProcess';
import { AgreementStages, DocumentList, DocumentUpload, Timeline, type ActivityItem, type AgreementInfo, type DocItem } from '@/components/enquiry/parts';
import { DocButtons, backOfficeDocs, type Delivery } from '@/components/enquiry/delivery';
import { ScreenHeader } from '@/components/agent/parts';
import { MapView } from '@/components/maps/MapView';
import { Badge, Button, Card, DL, ErrorState, Input, Modal, Notice, PageSkeleton, Select, StatusBadge, useUi, cx } from '@/components/ui';

type Party = { name?: string; mobile?: string; address?: string };
type View = {
  id: string;
  enquiryId: string;
  status: EnquiryStatus;
  relation: 'assigned_agent' | 'offered_agent';
  property: { address?: string; area?: string; city: string; pinCode: string; type: PropertyType; location?: LatLng };
  chosen?: boolean;
  approxLocation?: LatLng;
  terms: { durationMonths: number; monthlyRent: number; securityDeposit: number; startDate: string };
  preferredVisit: { date: string; slot: 'morning' | 'afternoon' | 'evening' };
  requiredServices: string[];
  pricing?: JobView['pricing'];
  customer: { name: string; mobile?: string; email?: string };
  customerRole?: string;
  owner?: Party;
  tenant?: Party;
  instructions?: string;
  payment?: { status: string; amount?: number; method?: string };
  commission?: { amount?: number; ratePercent?: number };
  tracking?: { active: boolean; location: LatLng | null; updatedAt?: string };
  eta?: { minutes?: number; distanceKm?: number; source?: string } | null;
  distanceKm?: number | null;
  directionsUrl?: string;
  offer?: { distanceKm?: number; etaMinutes?: number; expiresAt?: string } | null;
  documents?: DocItem[];
  agreement?: AgreementInfo;
  activity?: ActivityItem[];
  delivery: Delivery;
  field?: JobView['field'];
  chargeDefaults?: JobView['chargeDefaults'];
  earning?: number;
  paidOnline?: boolean;
  timeline?: Partial<Record<'acceptedAt' | 'onTheWayAt' | 'arrivedAt' | 'startedAt' | 'preparedAt' | 'signedAt' | 'completedAt', string>>;
};

export default function AgentJob({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { confirm, toast } = useUi();
  const { data: e, error, loading, reload } = useApi<View>(`/api/enquiries/${id}`, { pollMs: 20_000 });
  const [busy, setBusy] = useState<string | null>(null);
  const [share, setShare] = useState(true);
  const live = useRef<LiveLocationHandle>(null);
  const [step, setStep] = useState<number | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [pay, setPay] = useState({ status: 'paid', amount: '', method: 'upi', reference: '' });
  const [stat, setStat] = useState<{ step: 'e_stamped' | 'registered'; reference: string } | null>(null);

  if (loading && !e) return <PageSkeleton />;
  if (error || !e) return <ErrorState message={error?.status === 404 ? 'This job is not available to you.' : error?.message} onRetry={reload} />;

  async function act(key: string, fn: () => Promise<unknown>, success: string): Promise<boolean> {
    setBusy(key);
    try {
      await fn();
      toast(success);
      void reload();
      return true;
    } catch (err) {
      toast((err as Error).message, 'error');
      return false;
    } finally {
      setBusy(null);
    }
  }

  /* ---------------------- Offer (not yet accepted) view ---------------------- */
  if (e.relation === 'offered_agent') {
    return (
      <div className="space-y-4">
        <ScreenHeader title="Job Details" back="/agent/requests" />
        <p className="font-display text-xl font-extrabold">{e.enquiryId}</p>
        <Card>
          {e.chosen && <Notice tone="green" className="mb-4" title="The customer chose you">You can see their full details now. ID documents unlock after you accept.</Notice>}
          <DL
            items={[
              ...(e.chosen ? ([['Customer', `${e.customer.name} · ${e.customer.mobile}`], ['Address', e.property.address], ...(e.instructions ? [['Instructions', e.instructions]] : [])] as [string, string][]) : []),
              ['Locality', `${[e.property.area, e.property.city].filter(Boolean).join(', ')} – ${e.property.pinCode}`],
              ['Property', PROPERTY_TYPE_LABELS[e.property.type]],
              ['Visit', `${date(e.preferredVisit.date)} · ${VISIT_SLOT_LABELS[e.preferredVisit.slot]}`],
              ['Distance', e.offer?.distanceKm != null ? `${e.offer.distanceKm} km${e.offer.etaMinutes ? ` · ~${e.offer.etaMinutes} min` : ''}` : '—'],
              ['Rent', `${inr(e.terms.monthlyRent)} · ${e.terms.durationMonths} months`],
              ['Fee', e.pricing?.total ? inr(e.pricing.total) : 'To be confirmed'],
            ]}
          />
          {e.approxLocation && <MapView className="mt-4 h-56" markers={[{ id: 'a', position: e.approxLocation, kind: 'approx', title: 'Approximate area' }]} circleKm={1} zoom={13} />}
          {e.chosen && e.property.location && (
            <>
              <MapView className="mt-4 h-64" markers={[{ id: 'p', position: e.property.location, kind: 'property', title: 'Customer location' }]} zoom={15} />
              <div className="mt-3 grid grid-cols-2 gap-2">
                <a href={e.directionsUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-50 text-[15px] font-semibold text-brand-800 hover:bg-brand-100"><ExternalLink className="size-4" /> Navigate</a>
                <a href={`tel:+91${e.customer.mobile}`} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-50 text-[15px] font-semibold text-brand-800 hover:bg-brand-100"><Phone className="size-4" /> Call customer</a>
              </div>
            </>
          )}
          <p className="mt-3 text-xs text-slate-500">{e.chosen ? '' : 'Exact address, customer contact and documents unlock after you accept. '}Accepting shares your live location with this customer. You can stop it any time.</p>
        </Card>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="reject"
            size="lg"
            loading={busy === 'reject'}
            onClick={async () => {
              const r = await confirm({ title: 'Decline this enquiry?', confirmLabel: 'Decline', danger: true, reason: { label: 'Reason', required: true } });
              if (r.ok) await act('reject', () => api(`/api/enquiries/${id}/reject`, { body: { reason: r.reason } }).then(() => router.push('/agent')), 'Offer declined');
            }}
          >
            <X className="size-4" /> Reject
          </Button>
          <Button size="lg" variant="success" loading={busy === 'accept'} onClick={() => act('accept', () => api(`/api/enquiries/${id}/accept`, { method: 'POST' }).then(() => shareOnOpen(id)), 'Enquiry accepted')}>
            <Check className="size-4" /> Accept
          </Button>
        </div>
      </div>
    );
  }

  /* ----------------------------- Assigned job view ---------------------------- */
  const canTrack = TRACKABLE_STATUSES.includes(e.status);
  const editable = ['arrived', 'in_progress', 'agreement_prepared'].includes(e.status) && !['signed', 'e_stamped', 'registered'].includes(e.agreement?.stage || '');
  const canGenerate = ['in_progress', 'agreement_prepared'].includes(e.status);
  const closed = ['completed', 'cancelled'].includes(e.status);
  const docs = e.documents || [];
  const hasProof = (k: string) => docs.some((d) => d.kind === k);

  const done = stepsDone(e);
  const first = done.findIndex((x) => !x);
  // Accept, call and reach are one travelling screen; amount and submit are one screen too.
  const auto = first === -1 ? 6 : first < 3 || e.status === 'arrived' ? (e.status === 'accepted' && first === 1 ? 1 : 2) : Math.min(first, 5);
  const view = step !== null && done[2] && e.status !== 'arrived' ? step : auto;

  async function startTravel() {
    const ok = await act('status', () => api(`/api/enquiries/${id}/status`, { body: { status: 'on_the_way' } }), 'The client can see you are on the way');
    if (ok && share && !e?.tracking?.active) await live.current?.start();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/agent/enquiries" className="rounded-lg p-1.5 text-brand-600 hover:bg-white" aria-label="Back to my jobs"><ArrowLeft className="size-6" /></Link>
        <h1 className="text-xl font-bold sm:text-2xl">Job Process – {e.enquiryId}</h1>
        {done[2] && !closed ? <Badge tone="green"><MapPin className="size-3.5" /> On Site – Reached</Badge> : <StatusBadge status={e.status} />}
        <p className="ml-auto text-sm text-slate-700">Rent Agreement <span className="mx-2 text-slate-300">|</span> Earning: <strong className="rounded-lg bg-emerald-100 px-2.5 py-1 text-base text-emerald-800">{e.earning ? inr(e.earning) : '—'}</strong></p>
      </div>
      {e.status === 'cancelled' ? <Notice tone="red" title="This job was cancelled" /> : <Stepper done={done} view={view} onPick={setStep} />}

      {e.delivery.sentAt && e.status !== 'cancelled' && <RegisteredDocs id={e.id} docs={docs} delivery={e.delivery} busy={busy} act={act} />}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <Card title="Request Details">
            <DL cols={1} items={[['Client', e.customer.name], ['Property', e.property.address], ['Location', `${[e.property.area, e.property.city].filter(Boolean).join(', ')} – ${e.property.pinCode}`], ['Appointment', `${date(e.preferredVisit.date)} · ${VISIT_SLOT_LABELS[e.preferredVisit.slot]}`], ['Draft Status', e.timeline?.preparedAt ? <Badge key="d" tone="green">Draft Ready</Badge> : <Badge key="d" tone="amber">Not Ready</Badge>]]} />
            {!closed && (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <CallClient job={e} act={act} />
                {e.directionsUrl && <a href={e.directionsUrl} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-brand-300 bg-white px-4 font-semibold text-brand-800 hover:bg-brand-50"><Navigation className="size-4" /> Open Map</a>}
                {e.customer.mobile && <a href={`https://wa.me/91${e.customer.mobile}`} target="_blank" rel="noreferrer" className="col-span-2 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-50 font-semibold text-emerald-800 hover:bg-emerald-100"><MessageCircle className="size-4" /> WhatsApp</a>}
              </div>
            )}
            {!closed && e.status === 'accepted' && !e.tracking?.active && (
              <label className="mt-4 flex items-start gap-2.5 text-sm text-slate-700">
                <input type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={share} onChange={(x) => setShare(x.target.checked)} />
                <span>Share my live location with the client when I start. I can stop it any time.</span>
              </label>
            )}
            {canTrack && !closed && <div className="mt-4"><LiveLocation ref={live} enquiryId={e.id} serverActive={Boolean(e.tracking?.active)} canTrack={canTrack} onChange={reload} /></div>}
          </Card>
          <Card title="Process Timeline"><ProcessTimeline job={e} /></Card>
        </div>
        <div className="order-first min-w-0 lg:order-none">
          {e.status === 'completed' ? <SentPanel /> : e.status === 'cancelled' ? null : view <= 2 ? <TravelPanel job={e} act={act} busy={busy} onStart={startTravel} /> : view === 3 ? <DraftPanel job={e} reload={reload} editable={editable} canGenerate={canGenerate} onNext={() => setStep(4)} /> : view === 4 ? <PortalPanel job={e} act={act} busy={busy} reload={reload} onNext={() => setStep(5)} /> : <AmountPanel job={e} act={act} busy={busy} onRecordPayment={() => setPayOpen(true)} onBack={() => setStep(4)} />}
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <Card title={<span className="flex items-center gap-2"><FileSignature className="size-4" /> Agreement status</span>}>
            <AgreementStages agreement={e.agreement || null} />
            {e.status === 'signed' && (
              <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                <p className="text-sm font-medium">Upload signed agreement / statutory proofs</p>
                <DocumentUpload
                  enquiryId={e.id}
                  kinds={['signed_agreement', 'e_stamp_certificate', 'registration_receipt']}
                  onUploaded={reload}
                />
                {e.status === 'signed' && (
                  <div className="flex flex-wrap gap-2">
                    {!e.agreement?.eStampReference && (
                      <Button size="sm" variant="outline" disabled={!hasProof('e_stamp_certificate')} onClick={() => setStat({ step: 'e_stamped', reference: '' })} title={hasProof('e_stamp_certificate') ? '' : 'Upload the e-stamp certificate first'}>
                        Record e-stamp
                      </Button>
                    )}
                    {!e.agreement?.registrationReference && (
                      <Button size="sm" variant="outline" disabled={!hasProof('registration_receipt')} onClick={() => setStat({ step: 'registered', reference: '' })} title={hasProof('registration_receipt') ? '' : 'Upload the registration receipt first'}>
                        Record registration
                      </Button>
                    )}
                  </div>
                )}
                <p className="text-xs text-slate-500">E-stamp and registration are recorded only with the official certificate / receipt uploaded as proof.</p>
              </div>
            )}
          </Card>

          <Card title="Documents">
            <DocChecklist has={hasProof} />
            <DocumentList docs={docs.filter((d) => !isBackOfficeKind(d.kind))} canDelete={(d) => d.uploadedByRole === 'agent' && !closed && !['prepared_agreement', 'signed_agreement'].includes(d.kind)} onDeleted={reload} />
            {!closed && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <DocumentUpload enquiryId={e.id} kinds={['owner_id_proof', 'tenant_id_proof', 'property_proof', 'photo', 'other']} onUploaded={reload} />
              </div>
            )}
          </Card>

          <Card title="Activity">
            <Timeline items={e.activity || []} />
          </Card>
        </div>

        <aside className="min-w-0 space-y-4">
          <Card title="Customer Details">
            <DL
              cols={1}
              items={[
                ['Customer', `${e.customer.name}${e.customerRole ? ` (${titleCase(e.customerRole)})` : ''}`],
                ['Mobile', e.customer.mobile ? <a className="font-semibold text-brand-700" href={`tel:${e.customer.mobile}`}>{e.customer.mobile}</a> : '—'],
                ['Address', e.property.address],
                ['Locality', `${[e.property.area, e.property.city].filter(Boolean).join(', ')} – ${e.property.pinCode}`],
                ['Property', PROPERTY_TYPE_LABELS[e.property.type]],
                ['Visit', `${date(e.preferredVisit.date)} · ${VISIT_SLOT_LABELS[e.preferredVisit.slot]}`],
                ['Owner', [e.owner?.name, e.owner?.mobile].filter(Boolean).join(' · ')],
                ['Tenant', [e.tenant?.name, e.tenant?.mobile].filter(Boolean).join(' · ')],
                ['Rent / deposit', `${inr(e.terms.monthlyRent)} · ${inr(e.terms.securityDeposit)}`],
                ['Term', `${e.terms.durationMonths} months from ${date(e.terms.startDate)}`],
                ...(e.instructions ? ([['Instructions', e.instructions]] as [string, string][]) : []),
              ]}
            />
          </Card>

          <Card title="Payment" action={!closed || e.status === 'completed' ? !e.paidOnline && <Button size="sm" variant="outline" onClick={() => setPayOpen(true)}><IndianRupee className="size-4" /> Record</Button> : undefined}>
            <div className="space-y-2 text-sm">
              <p className="flex justify-between"><span className="text-slate-500">Service fee</span><span className="font-semibold">{inr(e.pricing?.total || 0)}</span></p>
              <p className="flex justify-between"><span className="text-slate-500">Status</span><Badge tone={e.payment?.status === 'paid' ? 'green' : 'slate'}>{titleCase(e.payment?.status || 'unpaid')}</Badge></p>
              {e.commission?.amount != null && <p className="flex justify-between"><span className="text-slate-500">Your commission</span><span className="font-semibold text-emerald-700">{inr(e.commission.amount)}</span></p>}
            </div>
          </Card>

          {['accepted', 'on_the_way'].includes(e.status) && (
            <Button
              variant="ghost"
              className="w-full text-rose-600 hover:bg-rose-50 hover:text-rose-700"
              loading={busy === 'release'}
              onClick={async () => {
                const r = await confirm({ title: 'Release this job?', body: 'The enquiry goes back for reassignment to another agent. Frequent releases affect your rating.', confirmLabel: 'Release job', danger: true, reason: { label: 'Reason', required: true } });
                if (r.ok) await act('release', () => api(`/api/enquiries/${id}/release`, { body: { reason: r.reason } }).then(() => router.push('/agent')), 'Job released');
              }}
            >
              <Undo2 className="size-4" /> Can&apos;t make it? Release job
            </Button>
          )}
        </aside>
      </div>

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Record payment"
        footer={
          <>
            <Button variant="outline" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button
              loading={busy === 'pay'}
              onClick={() =>
                act('pay', () => api(`/api/enquiries/${id}/payment`, { body: { status: pay.status, amount: pay.amount ? Number(pay.amount) : undefined, method: pay.status === 'paid' ? pay.method : undefined, reference: pay.reference || undefined } }), 'Payment recorded').then((done) => done && setPayOpen(false))
              }
            >
              Save
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select label="Status" value={pay.status} onChange={(x) => setPay({ ...pay, status: x.target.value })}>
            <option value="paid">Paid</option>
            <option value="unpaid">Unpaid</option>
          </Select>
          {pay.status === 'paid' && (
            <>
              <Input label="Amount received (₹)" type="number" placeholder={String(e.pricing?.total || '')} value={pay.amount} onChange={(x) => setPay({ ...pay, amount: x.target.value })} />
              <Select label="Method" value={pay.method} onChange={(x) => setPay({ ...pay, method: x.target.value })}>
                {['upi', 'cash', 'card', 'bank_transfer', 'other'].map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}
              </Select>
              <Input label="Reference (optional)" placeholder="UPI txn id" value={pay.reference} onChange={(x) => setPay({ ...pay, reference: x.target.value })} />
            </>
          )}
          <p className="text-xs text-slate-500">Record only money you collected in person. Online payments are recorded automatically.</p>
        </div>
      </Modal>

      <Modal
        open={Boolean(stat)}
        onClose={() => setStat(null)}
        title={stat?.step === 'e_stamped' ? 'Record e-stamp' : 'Record registration'}
        footer={
          <>
            <Button variant="outline" onClick={() => setStat(null)}>Cancel</Button>
            <Button loading={busy === 'stat'} disabled={(stat?.reference.trim().length || 0) < 3} onClick={() => stat && act('stat', () => api(`/api/enquiries/${id}/agreement/statutory`, { body: stat }), 'Recorded').then((done) => done && setStat(null))}>
              Save
            </Button>
          </>
        }
      >
        <Input label={stat?.step === 'e_stamped' ? 'E-stamp certificate number' : 'Registration / document number'} value={stat?.reference || ''} onChange={(x) => stat && setStat({ ...stat, reference: x.target.value })} />
        <p className={cx('mt-2 text-xs text-slate-500')}>Enter the reference exactly as on the official certificate / receipt you uploaded.</p>
      </Modal>
    </div>
  );
}

function DocChecklist({ has }: { has: (k: string) => boolean }) {
  return (
    <ul className="mb-2 space-y-2">
      {([['owner_id_proof', 'Owner ID proof (Aadhaar / PAN)'], ['tenant_id_proof', 'Tenant ID proof (Aadhaar / PAN)'], ['property_proof', 'Property proof (7/12 / Sale Deed)']] as const).map(([k, label]) => (
        <li key={k} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
          <span className="font-medium">{label}</span>
          <span className={cx('font-semibold', has(k) ? 'text-emerald-700' : 'text-orange-700')}>{has(k) ? 'Uploaded ✓' : 'Pending'}</span>
        </li>
      ))}
    </ul>
  );
}

function RegisteredDocs({ id, docs, delivery, busy, act }: { id: string; docs: DocItem[]; delivery: Delivery; busy: string | null; act: (key: string, fn: () => Promise<unknown>, success: string) => Promise<boolean> }) {
  const next: { action: DeliveryAction; label: string; icon: typeof Car } | null = delivery.deliveredAt
    ? null
    : delivery.outForDeliveryAt
      ? { action: 'delivered', label: 'Mark as Delivered', icon: PackageCheck }
      : delivery.acknowledgedAt
        ? { action: 'out_for_delivery', label: 'Out for Delivery', icon: Truck }
        : { action: 'acknowledge', label: 'Acknowledge Documents', icon: Check };
  return (
    <section className="card border-brand-200 p-4">
      <h2 className="flex items-center gap-2 font-bold"><FileCheck2 className="size-5 text-brand-600" /> Registered Documents Ready</h2>
      <ul className="mt-2 divide-y divide-slate-100">
        {backOfficeDocs(docs).map((d) => d && (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span className="text-sm font-semibold">{d.kind === 'government_challan' ? 'Government Challan' : 'Registered Agreement'}</span>
            <DocButtons doc={d} />
          </li>
        ))}
      </ul>
      {next ? (
        <Button size="lg" className="mt-2 w-full" loading={busy === 'delivery'} onClick={() => act('delivery', () => api(`/api/enquiries/${id}/delivery`, { body: { action: next.action } }), 'Delivery updated')}>
          <next.icon className="size-5" /> {next.label}
        </Button>
      ) : (
        <Notice tone="green" className="mt-2">Delivered to customer on {date(delivery.deliveredAt, true)}.</Notice>
      )}
    </section>
  );
}
