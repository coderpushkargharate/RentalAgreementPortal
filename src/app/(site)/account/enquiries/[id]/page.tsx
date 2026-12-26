'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Mail, Phone, Star, UserRound, XCircle } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { CUSTOMER_CANCELLABLE } from '@/lib/enquiry/status';
import { PROPERTY_TYPE_LABELS, VISIT_SLOT_LABELS, type EnquiryStatus, type PropertyType } from '@/lib/constants';
import type { LatLng } from '@/lib/geo';
import { date, inr, titleCase } from '@/lib/format';
import { AgreementStages, DocumentList, DocumentUpload, ProgressTracker, Timeline, AgentDistance, TrackingPanel, PrimaryDownload, type ActivityItem, type AgreementInfo, type DocItem } from '@/components/enquiry/parts';
import { AgentPicker } from '@/components/enquiry/AgentPicker';
import type { Delivery } from '@/components/enquiry/delivery';
import { Badge, Button, Card, DL, ErrorState, Notice, PageSkeleton, StatusBadge, Textarea, useUi, cx } from '@/components/ui';

type View = {
  id: string;
  enquiryId: string;
  status: EnquiryStatus;
  createdAt: string;
  property: { address: string; area?: string; city: string; pinCode: string; type: PropertyType; location: LatLng | null };
  terms: { durationMonths: number; monthlyRent: number; securityDeposit: number; startDate: string };
  preferredVisit: { date: string; slot: 'morning' | 'afternoon' | 'evening' };
  owner?: { name?: string; mobile?: string };
  tenant?: { name?: string; mobile?: string };
  instructions?: string;
  pricing?: { items: { code: string; name: string; price: number }[]; total: number };
  payment: { status: string; amount?: number };
  feedback?: { rating?: number; comment?: string; byRole?: string; at?: string };
  cancellation?: { reason?: string; by?: string; at?: string };
  agent: { name: string; mobile: string | null; email: string | null; photoUrl: string | null; distanceKm?: number | null; mobileHiddenReason: string | null } | null;
  tracking: { active: boolean; location: LatLng | null; updatedAt?: string; ageSeconds: number | null };
  eta: { minutes?: number; distanceKm?: number; source?: string } | null;
  directionsUrl: string | null;
  documents: DocItem[];
  agreement: AgreementInfo;
  activity: ActivityItem[];
  delivery: Delivery;
  requestedAgent: { id: string; name: string; expiresAt: string } | null;
};

const ROUTE_STATUSES: EnquiryStatus[] = ['accepted', 'on_the_way', 'arrived'];

export default function EnquiryTracking({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sp = useSearchParams();
  const { confirm, toast } = useUi();
  const { data: e, error, loading, reload } = useApi<View>(`/api/enquiries/${id}`, { pollMs: 15_000 });
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<{ id: string; name: string } | null>(null);

  if (loading && !e) return <PageSkeleton />;
  if (error || !e) return <Card><ErrorState message={error?.status === 404 ? 'This enquiry was not found.' : error?.message} onRetry={reload} /></Card>;

  const canCancel = CUSTOMER_CANCELLABLE.includes(e.status);
  const showMap = ROUTE_STATUSES.includes(e.status) || e.tracking.active;
  const prepared = e.documents.filter((d) => d.kind === 'prepared_agreement').pop();
  const signed = e.agreement?.signedDocId;

  async function cancel() {
    const r = await confirm({ title: 'Cancel this enquiry?', body: 'The agent (if assigned) will be informed. This cannot be undone.', confirmLabel: 'Cancel enquiry', danger: true, reason: { label: 'Reason for cancelling', required: true } });
    if (!r.ok) return;
    try {
      await api(`/api/enquiries/${id}/cancel`, { body: { reason: r.reason } });
      toast('Enquiry cancelled');
      void reload();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  async function requestAgent() {
    if (!pick) return;
    setBusy(true);
    try {
      await api(`/api/enquiries/${id}/choose-agent`, { body: { agentId: pick.id } });
      toast(`Request sent to ${pick.name}`);
      setPick(null);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
      void reload();
    }
  }

  async function sendFeedback() {
    setBusy(true);
    try {
      await api(`/api/enquiries/${id}/feedback`, { body: { rating, comment: comment || undefined } });
      toast('Thanks for your feedback!');
      void reload();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <Link href="/account" className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> All enquiries
      </Link>

      {sp.get('new') && !e.agent && e.status !== 'cancelled' && (
        <Notice tone="green" title={`Enquiry ${e.enquiryId} received`}>
          We&apos;re notifying verified agents near your property. You&apos;ll see the agent here as soon as one accepts.
          {sp.get('uploadFailed') && ` ${sp.get('uploadFailed')} document(s) could not be uploaded — please try again below.`}
        </Notice>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">Enquiry</p>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-bold sm:text-3xl">
            {e.enquiryId} <StatusBadge status={e.status} />
          </h1>
        </div>
        {canCancel && (
          <Button variant="outline" onClick={cancel}>
            <XCircle className="size-4" /> Cancel enquiry
          </Button>
        )}
      </div>

      <Card>
        <ProgressTracker status={e.status} />
        {e.status === 'cancelled' && e.cancellation?.reason && <p className="mt-3 text-sm text-slate-600">Reason: {e.cancellation.reason}</p>}
      </Card>

      {showMap && (
        <Card title={e.status === 'arrived' ? 'Your agent has arrived' : 'Where is your agent?'}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <AgentDistance name={e.agent?.name || 'Your agent'} status={e.status} eta={e.eta} ageSeconds={e.tracking.ageSeconds} baseKm={e.agent?.distanceKm} />
              {e.agent?.mobile && (
                <a href={`tel:${e.agent.mobile}`} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-50 px-4 text-sm font-semibold text-brand-800 hover:bg-brand-100">
                  <Phone className="size-4" /> Call agent
                </a>
              )}
            </div>
            {e.property.location && (
              <TrackingPanel
                enquiryId={e.id}
                property={e.property.location}
                live={e.tracking.location}
                trackingActive={e.tracking.active}
                updatedAt={e.tracking.updatedAt}
                eta={e.eta}
                directionsUrl={null}
                showRoute={e.tracking.active && ['accepted', 'on_the_way'].includes(e.status)}
                pollKey={e.tracking.updatedAt}
                hideSummary
              />
            )}
          </div>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-5">
          <Card title="Agreement">
            <AgreementStages agreement={e.agreement} />
            {e.delivery.sentAt && (
              <Notice tone="green" className="mt-3" title={e.delivery.deliveredAt ? 'Registered agreement delivered' : e.delivery.outForDeliveryAt ? 'Registered agreement is out for delivery' : 'Registered agreement is ready'}>
                Your government challan and registered agreement can be downloaded under Documents.
              </Notice>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {signed && <PrimaryDownload docId={signed} label="Download signed agreement" />}
              {prepared && (
                <a href={prepared.url} target="_blank" rel="noreferrer">
                  <Button variant={signed ? 'outline' : 'primary'} type="button">
                    {signed ? 'Prepared draft (PDF)' : 'Download prepared agreement (PDF)'}
                  </Button>
                </a>
              )}
              {!prepared && !signed && <p className="text-sm text-slate-500">The agent prepares the agreement during the visit after verifying details and documents.</p>}
            </div>
          </Card>

          <Card title="Documents">
            <DocumentList docs={e.documents} canDelete={(d) => d.uploadedByRole === 'customer' && !['completed', 'cancelled'].includes(e.status) && !d.kind.includes('agreement')} onDeleted={reload} />
            {!['completed', 'cancelled'].includes(e.status) && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <p className="mb-2 text-sm font-medium text-slate-700">Add a document</p>
                <DocumentUpload enquiryId={e.id} kinds={['owner_id_proof', 'tenant_id_proof', 'property_proof', 'other']} onUploaded={reload} />
                <p className="mt-2 text-xs text-slate-500">PDF / JPG / PNG / WEBP. Visible only to you, your assigned agent and authorised staff.</p>
              </div>
            )}
          </Card>

          {e.status === 'completed' && (
            <Card title="Rate your experience">
              {e.feedback?.rating && e.feedback.byRole !== 'agent' ? (
                <div className="flex items-center gap-2 text-sm">
                  <div className="flex">{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cx('size-5', i <= e.feedback!.rating! ? 'fill-accent-400 text-accent-400' : 'text-slate-300')} />)}</div>
                  {e.feedback.comment && <span className="text-slate-600">“{e.feedback.comment}”</span>}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex gap-1" role="radiogroup" aria-label="Rating">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <button key={i} type="button" role="radio" aria-checked={rating === i} aria-label={`${i} star${i > 1 ? 's' : ''}`} onClick={() => setRating(i)}>
                        <Star className={cx('size-8 transition', i <= rating ? 'fill-accent-400 text-accent-400' : 'text-slate-300 hover:text-accent-300')} />
                      </button>
                    ))}
                  </div>
                  <Textarea label="Comments (optional)" value={comment} onChange={(x) => setComment(x.target.value)} maxLength={1000} />
                  <Button onClick={sendFeedback} disabled={!rating} loading={busy}>
                    Submit feedback
                  </Button>
                </div>
              )}
            </Card>
          )}

          <Card title="Activity">
            <Timeline items={e.activity} />
          </Card>
        </div>

        <aside className="order-first min-w-0 space-y-5 lg:order-none">
          <Card title="Your agent">
            {e.agent ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  {e.agent.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={e.agent.photoUrl} alt="" className="size-14 rounded-2xl object-cover ring-2 ring-white" />
                  ) : (
                    <span className="grid size-14 place-items-center rounded-2xl bg-brand-100 text-brand-700">
                      <UserRound className="size-7" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{e.agent.name}</p>
                    <Badge tone="green">
                      <CheckCircle2 className="size-3" /> Verified agent
                    </Badge>
                  </div>
                </div>
                {e.agent.mobile ? (
                  <a href={`tel:${e.agent.mobile}`} className="flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2.5 text-sm font-semibold text-brand-800 hover:bg-brand-100">
                    <Phone className="size-4" /> {e.agent.mobile}
                  </a>
                ) : (
                  <p className="text-xs text-slate-500">{e.agent.mobileHiddenReason}</p>
                )}
                {e.agent.email && (
                  <a href={`mailto:${e.agent.email}`} className="flex items-center gap-2 text-sm text-slate-600 hover:text-brand-700">
                    <Mail className="size-4" /> {e.agent.email}
                  </a>
                )}
              </div>
            ) : e.status === 'cancelled' ? (
              <p className="text-sm text-slate-500">No agent assigned.</p>
            ) : (
              <div className="space-y-4">
              <div className="flex items-center gap-3 text-sm text-slate-600">
                <span className="relative flex size-3 shrink-0">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent-400 opacity-75" />
                  <span className="relative inline-flex size-3 rounded-full bg-accent-500" />
                </span>
                {e.requestedAgent ? `Request sent to ${e.requestedAgent.name}. Waiting for their answer…` : e.status === 'manual_queue' ? 'Our team is personally assigning an agent for you.' : 'Finding the nearest available agent…'}
              </div>
              {e.property.location && (
                <div className="border-t border-slate-100 pt-4">
                  <p className="mb-2 text-sm font-semibold text-slate-900">{e.requestedAgent ? 'Choose a different agent' : 'Or choose your agent'}</p>
                  <AgentPicker place={{ ...e.property.location, pinCode: e.property.pinCode, area: e.property.area, city: e.property.city }} value={pick?.id || e.requestedAgent?.id || null} onChange={(id, name) => setPick(id && id !== e.requestedAgent?.id ? { id, name: name || '' } : null)} />
                  <p className="mt-2 text-xs text-slate-500">The agent you choose sees your name, mobile number and address.</p>
                  <Button className="mt-3 w-full" disabled={!pick} loading={busy} onClick={requestAgent}>{pick ? `Request ${pick.name}` : 'Select an agent'}</Button>
                </div>
              )}
              </div>
            )}
          </Card>

          <Card title="Visit & property">
            <DL
              cols={1}
              items={[
                ['Preferred visit', `${date(e.preferredVisit.date)} · ${VISIT_SLOT_LABELS[e.preferredVisit.slot]}`],
                ['Property', `${PROPERTY_TYPE_LABELS[e.property.type]} · ${e.property.address}`],
                ['Locality', `${[e.property.area, e.property.city].filter(Boolean).join(', ')} – ${e.property.pinCode}`],
                ['Rent / deposit', `${inr(e.terms.monthlyRent)} / month · ${inr(e.terms.securityDeposit)}`],
                ['Term', `${e.terms.durationMonths} months from ${date(e.terms.startDate)}`],
                ...(e.instructions ? ([['Instructions', e.instructions]] as [string, string][]) : []),
              ]}
            />
          </Card>

          <Card title="Charges">
            {e.pricing?.items?.length ? (
              <ul className="space-y-2 text-sm">
                {e.pricing.items.map((p) => (
                  <li key={p.code} className="flex justify-between gap-3">
                    <span className="text-slate-600">{p.name}</span>
                    <span className="font-medium">{inr(p.price)}</span>
                  </li>
                ))}
                <li className="flex justify-between gap-3 border-t border-slate-100 pt-2 font-semibold">
                  <span>Total</span>
                  <span>{inr(e.pricing.total)}</span>
                </li>
              </ul>
            ) : (
              <p className="text-sm text-slate-500">Charges will be confirmed by the agent.</p>
            )}
            <p className="mt-3 text-xs text-slate-500">
              Payment: <Badge tone={e.payment.status === 'paid' ? 'green' : 'slate'}>{titleCase(e.payment.status)}</Badge>
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
}
