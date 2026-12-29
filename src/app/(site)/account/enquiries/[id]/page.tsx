'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, MapPin, Star, XCircle } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { CUSTOMER_CANCELLABLE } from '@/lib/enquiry/status';
import { PROPERTY_TYPE_LABELS, VISIT_SLOT_LABELS, type EnquiryStatus, type PropertyType } from '@/lib/constants';
import { date, inr, titleCase } from '@/lib/format';
import { AgreementStages, DocumentList, DocumentUpload, ProgressTracker, Timeline, TrackingPanel, PrimaryDownload } from '@/components/enquiry/parts';
import { BookedSuccess, ExecutiveCard, LocationBar, OnTheWayBanner, PaymentPanel, ProcessSteps, ProgressDots, StageTitle, type CustomerEnquiry } from '@/components/enquiry/customer';
import { Badge, Button, Card, DL, ErrorState, Notice, PageSkeleton, StatusBadge, Textarea, useUi, cx } from '@/components/ui';

const ROUTE_STATUSES: EnquiryStatus[] = ['accepted', 'on_the_way'];

export default function EnquiryTracking({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const sp = useSearchParams();
  const { confirm, toast } = useUi();
  const { data: e, error, loading, reload } = useApi<CustomerEnquiry>(`/api/enquiries/${id}`, { pollMs: 15_000 });
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  if (loading && !e) return <PageSkeleton />;
  if (error || !e) return <Card><ErrorState message={error?.status === 404 ? 'This enquiry was not found.' : error?.message} onRetry={reload} /></Card>;

  const canCancel = CUSTOMER_CANCELLABLE.includes(e.status);
  const waiting = !e.agent && !['cancelled', 'completed'].includes(e.status);
  const billed = Boolean(e.agent) && (e.status === 'completed' || (e.status !== 'cancelled' && Boolean(e.pricing?.sharedAt)));
  const coming = Boolean(e.agent) && ROUTE_STATUSES.includes(e.status);
  const onSite = Boolean(e.agent) && ['arrived', 'in_progress', 'agreement_prepared', 'signed'].includes(e.status);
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
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/account" className="mr-auto inline-flex items-center gap-2 font-semibold text-brand-600 hover:underline">
          <ArrowLeft className="size-5" /> Back
        </Link>
        <span className="font-bold text-slate-900">{e.enquiryId}</span> <StatusBadge status={e.status} />
        {canCancel && (
          <Button variant="outline" size="sm" onClick={cancel}>
            <XCircle className="size-4" /> Cancel booking
          </Button>
        )}
      </div>

      {sp.get('uploadFailed') && <Notice tone="amber">{sp.get('uploadFailed')} document(s) could not be uploaded. Please try again under Documents.</Notice>}

      {waiting && <BookedSuccess e={e} onChange={reload} />}

      {coming && (
        <>
          <StageTitle icon={<MapPin className="size-9 text-brand-600" />} title={e.status === 'on_the_way' ? 'Executive On The Way' : 'Executive Assigned'} sub={e.status === 'on_the_way' ? 'Your appointed executive is on the way to your location.' : 'Your executive has accepted the visit and will start as per the visit time.'} />
          <div className="grid items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
            <ExecutiveCard e={e} banner={<OnTheWayBanner e={e} />} />
            <div className="min-w-0 space-y-5">
              <Card>
                <TrackingPanel enquiryId={e.id} property={e.property.location} live={e.tracking.location} trackingActive={e.tracking.active} updatedAt={e.tracking.updatedAt} eta={e.eta} directionsUrl={null} showRoute={e.tracking.active} pollKey={e.tracking.updatedAt} mapClassName="h-80 lg:h-[460px]" />
              </Card>
              <LocationBar e={e} />
            </div>
          </div>
        </>
      )}

      {onSite && !billed && (
        <>
          <StageTitle icon={<CheckCircle2 className="size-9 text-emerald-600" />} title={e.status === 'arrived' ? 'Executive Arrived' : 'Executive Arrived – Process in Progress'} sub="Your rent agreement is being prepared at your location." />
          <div className="card flex flex-wrap items-center justify-between gap-4 bg-emerald-50 p-5">
            <p className="flex items-center gap-3 font-bold text-slate-900"><CheckCircle2 className="size-8 text-emerald-600" /><span>Executive Has Arrived<span className="block text-sm font-normal text-slate-700">At your location</span></span></p>
            {e.timeline?.arrivedAt && <p className="text-sm text-slate-700">Check-in Time<span className="block font-bold text-slate-900">{date(e.timeline.arrivedAt, true)}</span></p>}
          </div>
          <div className="grid items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)]"><ExecutiveCard e={e} /><ProcessSteps e={e} /></div>
        </>
      )}

      {billed && (
        <>
          <StageTitle icon={<CheckCircle2 className="size-9 text-emerald-600" />} title={e.delivery.deliveredAt ? 'Agreement Delivered!' : 'Agreement Work Completed!'} sub={e.payment.status === 'unpaid' ? 'The executive has finished the work at your location. Please complete the payment.' : 'Our back office takes your agreement through registration. Follow it here.'} />
          <div className="card overflow-x-auto p-5"><ProgressDots progress={e.progress} /></div>
          <div className="grid items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
            <ExecutiveCard e={e} banner={<div className="rounded-xl bg-emerald-50 p-3.5 text-sm text-slate-800"><strong className="block text-slate-900">Executive Update</strong>{e.pricing?.sharedAt ? `Agreement work is completed and the amount has been shared. ${date(e.pricing.sharedAt, true)}` : 'Agreement work is completed.'}</div>} />
            <div className="min-w-0 space-y-5"><PaymentPanel e={e} onChange={reload} /></div>
          </div>
        </>
      )}

      {e.status === 'cancelled' && (
        <Card>
          <ProgressTracker status={e.status} />
          {e.cancellation?.reason && <p className="mt-3 text-sm text-slate-600">Reason: {e.cancellation.reason}</p>}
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

          <div id="documents" className="scroll-mt-24" />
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

        <aside className="min-w-0 space-y-5">
          <Card title="Visit & property">
            <DL
              cols={1}
              items={[
                ['Preferred visit', `${date(e.preferredVisit.date)} · ${VISIT_SLOT_LABELS[e.preferredVisit.slot]}`],
                ['Property', `${PROPERTY_TYPE_LABELS[e.property.type as PropertyType]} · ${e.property.address}`],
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
