'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Car, Check, CheckCheck, ClipboardList, ExternalLink, FileSignature, IndianRupee, MapPin, Phone, PlayCircle, Undo2, X } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { AGENT_STATUS_ACTIONS } from '@/lib/enquiry/status';
import { PROPERTY_TYPE_LABELS, TRACKABLE_STATUSES, VISIT_SLOT_LABELS, type EnquiryStatus, type PropertyType } from '@/lib/constants';
import type { LatLng } from '@/lib/geo';
import { date, inr, titleCase } from '@/lib/format';
import { LiveLocation } from '@/components/agent/LiveLocation';
import { AgreementEditor } from '@/components/enquiry/AgreementEditor';
import { AgreementStages, DocumentList, DocumentUpload, ProgressTracker, Timeline, TrackingPanel, type ActivityItem, type AgreementInfo, type DocItem } from '@/components/enquiry/parts';
import { MapView } from '@/components/maps/MapView';
import { Badge, Button, Card, DL, ErrorState, Input, Modal, Notice, PageSkeleton, Select, StatusBadge, useUi, cx } from '@/components/ui';

type Party = { name?: string; mobile?: string; address?: string };
type View = {
  id: string;
  enquiryId: string;
  status: EnquiryStatus;
  relation: 'assigned_agent' | 'offered_agent';
  property: { address?: string; area?: string; city: string; pinCode: string; type: PropertyType; location?: LatLng };
  approxLocation?: LatLng;
  terms: { durationMonths: number; monthlyRent: number; securityDeposit: number; startDate: string };
  preferredVisit: { date: string; slot: 'morning' | 'afternoon' | 'evening' };
  requiredServices: string[];
  pricing?: { items: { code: string; name: string; price: number }[]; total: number };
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
};

const NEXT_LABEL: Partial<Record<EnquiryStatus, { label: string; icon: typeof Car }>> = {
  accepted: { label: "I'm on the way", icon: Car },
  on_the_way: { label: "I've arrived", icon: MapPin },
  arrived: { label: 'Start service', icon: PlayCircle },
  signed: { label: 'Mark job completed', icon: CheckCheck },
};

export default function AgentJob({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { confirm, toast } = useUi();
  const { data: e, error, loading, reload } = useApi<View>(`/api/enquiries/${id}`, { pollMs: 20_000 });
  const [busy, setBusy] = useState<string | null>(null);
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
        <Link href="/agent" className="inline-flex items-center gap-1 text-sm text-slate-500">
          <ArrowLeft className="size-4" /> Back
        </Link>
        <h1 className="text-2xl font-bold">New enquiry {e.enquiryId}</h1>
        <Card>
          <DL
            items={[
              ['Locality', `${[e.property.area, e.property.city].filter(Boolean).join(', ')} – ${e.property.pinCode}`],
              ['Property', PROPERTY_TYPE_LABELS[e.property.type]],
              ['Visit', `${date(e.preferredVisit.date)} · ${VISIT_SLOT_LABELS[e.preferredVisit.slot]}`],
              ['Distance', e.offer?.distanceKm != null ? `${e.offer.distanceKm} km${e.offer.etaMinutes ? ` · ~${e.offer.etaMinutes} min` : ''}` : '—'],
              ['Rent', `${inr(e.terms.monthlyRent)} · ${e.terms.durationMonths} months`],
              ['Fee', e.pricing?.total ? inr(e.pricing.total) : 'To be confirmed'],
            ]}
          />
          {e.approxLocation && <MapView className="mt-4 h-56" markers={[{ id: 'a', position: e.approxLocation, kind: 'approx', title: 'Approximate area' }]} circleKm={1} zoom={13} />}
          <p className="mt-3 text-xs text-slate-500">Exact address, customer contact and documents unlock after you accept.</p>
        </Card>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            size="lg"
            loading={busy === 'reject'}
            onClick={async () => {
              const r = await confirm({ title: 'Decline this enquiry?', confirmLabel: 'Decline', danger: true, reason: { label: 'Reason', required: true } });
              if (r.ok) await act('reject', () => api(`/api/enquiries/${id}/reject`, { body: { reason: r.reason } }).then(() => router.push('/agent')), 'Offer declined');
            }}
          >
            <X className="size-4" /> Decline
          </Button>
          <Button size="lg" loading={busy === 'accept'} onClick={() => act('accept', () => api(`/api/enquiries/${id}/accept`, { method: 'POST' }), 'Enquiry accepted')}>
            <Check className="size-4" /> Accept
          </Button>
        </div>
      </div>
    );
  }

  /* ----------------------------- Assigned job view ---------------------------- */
  const next = AGENT_STATUS_ACTIONS[e.status];
  const nextUi = NEXT_LABEL[e.status];
  const canTrack = TRACKABLE_STATUSES.includes(e.status);
  const editable = ['arrived', 'in_progress', 'agreement_prepared'].includes(e.status) && !['signed', 'e_stamped', 'registered'].includes(e.agreement?.stage || '');
  const canGenerate = ['in_progress', 'agreement_prepared'].includes(e.status);
  const closed = ['completed', 'cancelled'].includes(e.status);
  const docs = e.documents || [];
  const hasProof = (k: string) => docs.some((d) => d.kind === k);

  async function advance() {
    if (!next) return;
    if (next === 'completed') {
      const r = await confirm({ title: 'Complete this job?', body: 'Confirm the signed agreement is uploaded and the customer has their copy.', confirmLabel: 'Complete job' });
      if (!r.ok) return;
    }
    await act('status', () => api(`/api/enquiries/${id}/status`, { body: { status: next } }), `Status updated`);
  }

  return (
    <div className="space-y-4">
      <Link href="/agent/enquiries" className="inline-flex items-center gap-1 text-sm text-slate-500">
        <ArrowLeft className="size-4" /> My jobs
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{e.enquiryId}</h1>
        <StatusBadge status={e.status} />
      </div>

      {/* Primary next step — big and thumb-friendly */}
      {!closed && (
        <div className="card space-y-3 p-4">
          {nextUi && next && (
            <Button size="lg" className="w-full" onClick={advance} loading={busy === 'status'}>
              <nextUi.icon className="size-5" /> {nextUi.label}
            </Button>
          )}
          {e.status === 'in_progress' && <Notice tone="blue">Verify the documents, complete the agreement details below and generate the agreement PDF.</Notice>}
          {e.status === 'agreement_prepared' && <Notice tone="blue">Print / share the prepared agreement, get it signed by both parties, then upload the signed copy below.</Notice>}
          <div className="grid grid-cols-2 gap-2">
            {e.directionsUrl && (
              <a href={e.directionsUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-50 text-[15px] font-semibold text-brand-800 hover:bg-brand-100">
                <ExternalLink className="size-4" /> Navigate
              </a>
            )}
            {e.customer.mobile && (
              <a href={`tel:${e.customer.mobile}`} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-50 text-[15px] font-semibold text-brand-800 hover:bg-brand-100">
                <Phone className="size-4" /> Call customer
              </a>
            )}
          </div>
          {canTrack && <LiveLocation enquiryId={e.id} serverActive={Boolean(e.tracking?.active)} canTrack={canTrack} onChange={reload} />}
        </div>
      )}

      <Card>
        <ProgressTracker status={e.status} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-4">
          {['accepted', 'on_the_way', 'arrived'].includes(e.status) && e.property.location && (
            <Card title="Route">
              <TrackingPanel enquiryId={e.id} property={e.property.location} live={e.tracking?.location || null} trackingActive={Boolean(e.tracking?.active)} updatedAt={e.tracking?.updatedAt} eta={e.eta} directionsUrl={e.directionsUrl} showRoute pollKey={e.tracking?.updatedAt} />
            </Card>
          )}

          {['arrived', 'in_progress', 'agreement_prepared', 'signed', 'completed'].includes(e.status) && (
            <Card title={<span className="flex items-center gap-2"><ClipboardList className="size-4" /> Agreement details</span>}>
              <AgreementEditor enquiryId={e.id} editable={editable} canGenerate={canGenerate} onChanged={reload} />
            </Card>
          )}

          <Card title={<span className="flex items-center gap-2"><FileSignature className="size-4" /> Agreement status</span>}>
            <AgreementStages agreement={e.agreement || null} />
            {!closed && ['agreement_prepared', 'signed'].includes(e.status) && (
              <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                <p className="text-sm font-medium">Upload signed agreement / statutory proofs</p>
                <DocumentUpload
                  enquiryId={e.id}
                  kinds={e.status === 'agreement_prepared' ? ['signed_agreement'] : ['signed_agreement', 'e_stamp_certificate', 'registration_receipt']}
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
            <DocumentList docs={docs} canDelete={(d) => d.uploadedByRole === 'agent' && !closed && !['prepared_agreement', 'signed_agreement'].includes(d.kind)} onDeleted={reload} />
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
          <Card title="Customer & property">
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

          <Card title="Payment" action={!closed || e.status === 'completed' ? <Button size="sm" variant="outline" onClick={() => setPayOpen(true)}><IndianRupee className="size-4" /> Record</Button> : undefined}>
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
          <p className="text-xs text-slate-500">Online payments are not integrated; record fees collected in person.</p>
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
