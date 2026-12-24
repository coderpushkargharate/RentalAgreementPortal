'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Ban, RefreshCcw, Route, UserPlus } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { ENQUIRY_STATUSES, PROPERTY_TYPE_LABELS, STATUS_LABELS, VISIT_SLOT_LABELS, type EnquiryStatus, type PropertyType } from '@/lib/constants';
import type { LatLng } from '@/lib/geo';
import { date, inr, relative, titleCase } from '@/lib/format';
import { useCan } from '@/components/admin/AdminContext';
import { AgreementEditor } from '@/components/enquiry/AgreementEditor';
import { AgreementStages, DocumentList, DocumentUpload, ProgressTracker, Timeline, TrackingPanel, type ActivityItem, type AgreementInfo, type DocItem } from '@/components/enquiry/parts';
import { MapView, MapLegend, type MapMarker } from '@/components/maps/MapView';
import { Badge, Button, Card, DL, EmptyState, ErrorState, Input, Modal, PageSkeleton, Select, StatusBadge, Textarea, cx, useUi } from '@/components/ui';

type Party = { name?: string; mobile?: string; address?: string };
type Offer = { agentId: string; agentName: string; round: number; distanceKm?: number; etaMinutes?: number; response: string; reason?: string; offeredAt: string; respondedAt?: string; expiresAt?: string };
type View = {
  id: string;
  enquiryId: string;
  status: EnquiryStatus;
  createdAt: string;
  customerId: string;
  customer: { name: string; mobile: string; email?: string };
  customerRole?: string;
  property: { address: string; area?: string; city: string; pinCode: string; type: PropertyType; location: LatLng | null; locationSource?: string };
  terms: { durationMonths: number; monthlyRent: number; securityDeposit: number; startDate: string };
  preferredVisit: { date: string; slot: 'morning' | 'afternoon' | 'evening' };
  owner?: Party;
  tenant?: Party;
  instructions?: string;
  pricing?: { items: { code: string; name: string; price: number }[]; total: number };
  payment?: { status: string; amount?: number; method?: string; reference?: string };
  commission?: { amount?: number; ratePercent?: number };
  feedback?: { rating?: number; comment?: string };
  cancellation?: { reason?: string; by?: string; at?: string };
  assignment: { round?: number; mode?: string; note?: string; roundExpiresAt?: string; offers: Offer[] };
  agent: { id: string; name: string; mobile: string; email?: string; availability: string } | null;
  tracking: { active: boolean; location: LatLng | null; updatedAt?: string };
  eta: { minutes?: number; distanceKm?: number; source?: string } | null;
  documents: DocItem[];
  agreement: AgreementInfo;
  activity: ActivityItem[];
};
type Candidate = { agentId: string; name: string; mobile: string; availability: string; priority: number; areaMatch: boolean; distanceKm: number; drivingDistanceKm?: number; etaMinutes?: number; etaSource?: string; location: LatLng; current: boolean };

const OPEN: EnquiryStatus[] = ['pending_assignment', 'offered', 'manual_queue'];

export default function AdminEnquiry({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const { confirm, toast } = useUi();
  const { data: e, error, loading, reload } = useApi<View>(`/api/enquiries/${id}`, { pollMs: 20_000 });
  const [radius, setRadius] = useState(25);
  const nearby = useApi<Candidate[]>(e && can('enquiries.manage') && !['completed', 'cancelled'].includes(e.status) ? `/api/enquiries/${id}/nearby-agents?radiusKm=${radius}` : null);
  const [assignTo, setAssignTo] = useState<Candidate | null>(null);
  const [note, setNote] = useState('');
  const [statusOpen, setStatusOpen] = useState(false);
  const [newStatus, setNewStatus] = useState<EnquiryStatus>('pending_assignment');
  const [statusNote, setStatusNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  if (loading && !e) return <PageSkeleton />;
  if (error || !e) return <ErrorState message={error?.message} onRetry={reload} />;

  const manage = can('enquiries.manage');
  const closed = ['completed', 'cancelled'].includes(e.status);

  async function act(key: string, fn: () => Promise<unknown>, msg: string) {
    setBusy(key);
    try {
      await fn();
      toast(msg);
      void reload();
      void nearby.reload();
      return true;
    } catch (err) {
      toast((err as Error).message, 'error');
      return false;
    } finally {
      setBusy(null);
    }
  }

  const markers: MapMarker[] = [];
  if (e.property.location) markers.push({ id: 'p', position: e.property.location, kind: 'property', title: 'Property' });
  for (const c of nearby.data || []) markers.push({ id: c.agentId, position: c.location, kind: c.current ? 'agent' : 'candidate', title: `${c.name} · ${c.distanceKm} km`, onClick: () => manage && !c.current && setAssignTo(c) });
  if (e.tracking.location) markers.push({ id: 'live', position: e.tracking.location, kind: 'agent-live', title: 'Agent (live)' });

  return (
    <div className="space-y-5">
      <Link href="/admin/enquiries" className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Enquiries
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-bold">
            {e.enquiryId} <StatusBadge status={e.status} />
          </h1>
          <p className="mt-1 text-sm text-slate-500">Created {relative(e.createdAt)} · assignment {e.assignment.mode || 'auto'} · round {e.assignment.round || 0}</p>
        </div>
        {manage && (
          <div className="flex flex-wrap gap-2">
            {OPEN.includes(e.status) && (
              <Button variant="outline" loading={busy === 'restart'} onClick={() => act('restart', () => api(`/api/enquiries/${id}/status`, { body: { status: 'pending_assignment', note: 'Restart automatic assignment' } }), 'Automatic assignment restarted')}>
                <RefreshCcw className="size-4" /> Restart auto-assign
              </Button>
            )}
            {!closed && (
              <Button variant="outline" onClick={() => { setNewStatus(e.status); setStatusOpen(true); }}>
                Change status
              </Button>
            )}
            {!closed && (
              <Button
                variant="danger"
                loading={busy === 'cancel'}
                onClick={async () => {
                  const r = await confirm({ title: `Cancel ${e.enquiryId}?`, body: 'Customer and assigned agent will be notified.', confirmLabel: 'Cancel enquiry', danger: true, reason: { label: 'Reason', required: true } });
                  if (r.ok) await act('cancel', () => api(`/api/enquiries/${id}/cancel`, { body: { reason: r.reason } }), 'Enquiry cancelled');
                }}
              >
                <Ban className="size-4" /> Cancel
              </Button>
            )}
          </div>
        )}
      </div>

      <Card>
        <ProgressTracker status={e.status} />
        {e.assignment.note && <p className="mt-3 text-sm text-slate-500">Assignment note: {e.assignment.note}</p>}
      </Card>

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-5">
          {/* Map + nearby agents */}
          <Card
            title={manage && !closed ? 'Location & nearby agents' : 'Location'}
            action={
              manage && !closed ? (
                <select className="input w-auto py-1.5 text-sm" value={radius} onChange={(x) => setRadius(Number(x.target.value))} aria-label="Search radius">
                  {[5, 10, 15, 25, 50, 100].map((r) => <option key={r} value={r}>{r} km</option>)}
                </select>
              ) : undefined
            }
          >
            {e.tracking.active && e.tracking.location ? (
              <TrackingPanel enquiryId={e.id} property={e.property.location} live={e.tracking.location} trackingActive updatedAt={e.tracking.updatedAt} eta={e.eta} directionsUrl={null} showRoute pollKey={e.tracking.updatedAt} />
            ) : (
              <>
                <MapView className="h-80" markers={markers} />
                <MapLegend items={[{ kind: 'property', label: 'Property' }, { kind: 'candidate', label: 'Nearby agent' }, { kind: 'agent', label: 'Assigned agent' }]} />
              </>
            )}
            {e.tracking.active && !e.tracking.location && <p className="mt-2 text-xs text-slate-500">Agent is sharing location; your role cannot view live positions.</p>}
            {manage && !closed && (
              <div className="mt-4">
                {nearby.loading && !nearby.data ? (
                  <p className="text-sm text-slate-500">Finding agents…</p>
                ) : nearby.error ? (
                  <p className="text-sm text-rose-600">{nearby.error.message}</p>
                ) : !nearby.data?.length ? (
                  <EmptyState title={`No approved agents within ${radius} km`} body="Increase the radius or onboard agents in this area." />
                ) : (
                  <div className="table-wrap -mx-5">
                    <table className="data-table">
                      <thead><tr><th>Agent</th><th>Distance / ETA</th><th>Status</th><th>Area</th><th /></tr></thead>
                      <tbody>
                        {nearby.data.map((c) => (
                          <tr key={c.agentId} className={cx(c.current && 'bg-brand-50/60')}>
                            <td><Link href={`/admin/agents/${c.agentId}`} className="font-semibold hover:underline">{c.name}</Link><span className="block text-xs text-slate-500">{c.mobile} · priority {c.priority}</span></td>
                            <td className="whitespace-nowrap">{c.drivingDistanceKm ?? c.distanceKm} km{c.etaMinutes ? ` · ${c.etaSource === 'estimate' ? '~' : ''}${c.etaMinutes} min` : ''}</td>
                            <td><Badge tone={c.availability === 'available' ? 'green' : c.availability === 'busy' ? 'amber' : 'slate'}>{c.availability}</Badge></td>
                            <td>{c.areaMatch ? <Badge tone="brand">In area</Badge> : <span className="text-xs text-slate-400">—</span>}</td>
                            <td className="text-right">
                              {c.current ? (
                                <Badge tone="blue">Assigned</Badge>
                              ) : (
                                <Button size="sm" variant={c.availability === 'available' ? 'primary' : 'outline'} disabled={c.availability !== 'available'} title={c.availability !== 'available' ? 'Only available agents can be assigned' : ''} onClick={() => setAssignTo(c)}>
                                  <UserPlus className="size-3.5" /> {e.agent ? 'Reassign' : 'Assign'}
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </Card>

          {/* Offer history */}
          <Card title={<span className="flex items-center gap-2"><Route className="size-4" /> Assignment history</span>} padded={false}>
            {e.assignment.offers.length ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Round</th><th>Agent</th><th>Distance</th><th>Response</th><th>When</th></tr></thead>
                  <tbody>
                    {[...e.assignment.offers].reverse().map((o, i) => (
                      <tr key={i}>
                        <td>{o.round}</td>
                        <td>{o.agentName}</td>
                        <td>{o.distanceKm != null ? `${o.distanceKm} km` : '—'}{o.etaMinutes ? ` · ${o.etaMinutes} min` : ''}</td>
                        <td>
                          <Badge tone={o.response === 'accepted' ? 'green' : o.response === 'rejected' ? 'red' : o.response === 'pending' ? 'amber' : 'slate'}>{o.response}</Badge>
                          {o.reason && <span className="block text-xs text-slate-500">{o.reason}</span>}
                        </td>
                        <td className="text-slate-500">{relative(o.respondedAt || o.offeredAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="No offers sent yet" />
            )}
          </Card>

          {['arrived', 'in_progress', 'agreement_prepared', 'signed', 'completed'].includes(e.status) && (
            <Card title="Agreement details">
              <AgreementEditor enquiryId={e.id} editable={manage && ['arrived', 'in_progress', 'agreement_prepared'].includes(e.status) && !['signed', 'e_stamped', 'registered'].includes(e.agreement?.stage || '')} canGenerate={manage && ['in_progress', 'agreement_prepared'].includes(e.status)} onChanged={reload} />
            </Card>
          )}

          <Card title="Agreement status">
            <AgreementStages agreement={e.agreement} />
          </Card>

          <Card title="Documents">
            <DocumentList docs={e.documents} canDelete={() => manage} onDeleted={reload} />
            {manage && !closed && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <DocumentUpload enquiryId={e.id} kinds={['owner_id_proof', 'tenant_id_proof', 'property_proof', 'signed_agreement', 'e_stamp_certificate', 'registration_receipt', 'other']} onUploaded={reload} />
              </div>
            )}
          </Card>

          <Card title="Full activity (including internal)">
            <Timeline items={e.activity} />
          </Card>
        </div>

        <aside className="min-w-0 space-y-5">
          <Card title="Customer">
            <DL cols={1} items={[
              ['Name', <Link key="c" href={`/admin/customers/${e.customerId}`} className="font-semibold text-brand-700 hover:underline">{e.customer.name}</Link>],
              ['Mobile', e.customer.mobile],
              ['Email', e.customer.email],
              ['Role', e.customerRole ? titleCase(e.customerRole) : '—'],
            ]} />
          </Card>
          <Card title="Assigned agent">
            {e.agent ? (
              <DL cols={1} items={[
                ['Name', <Link key="a" href={`/admin/agents/${e.agent.id}`} className="font-semibold text-brand-700 hover:underline">{e.agent.name}</Link>],
                ['Mobile', e.agent.mobile],
                ['Availability', e.agent.availability],
                ['Live location', e.tracking.active ? `Sharing · ${relative(e.tracking.updatedAt)}` : 'Not sharing'],
                ['ETA', e.eta?.minutes != null ? `${e.eta.source === 'estimate' ? '~' : ''}${e.eta.minutes} min · ${e.eta.distanceKm} km` : '—'],
              ]} />
            ) : (
              <p className="text-sm text-slate-500">No agent assigned.</p>
            )}
          </Card>
          <Card title="Property & terms">
            <DL cols={1} items={[
              ['Address', e.property.address],
              ['Locality', `${[e.property.area, e.property.city].filter(Boolean).join(', ')} – ${e.property.pinCode}`],
              ['Type', PROPERTY_TYPE_LABELS[e.property.type]],
              ['Location source', e.property.locationSource ? titleCase(e.property.locationSource) : '—'],
              ['Visit', `${date(e.preferredVisit.date)} · ${VISIT_SLOT_LABELS[e.preferredVisit.slot]}`],
              ['Rent / deposit', `${inr(e.terms.monthlyRent)} · ${inr(e.terms.securityDeposit)}`],
              ['Term', `${e.terms.durationMonths} months from ${date(e.terms.startDate)}`],
              ['Owner', [e.owner?.name, e.owner?.mobile].filter(Boolean).join(' · ')],
              ['Tenant', [e.tenant?.name, e.tenant?.mobile].filter(Boolean).join(' · ')],
              ['Instructions', e.instructions],
            ]} />
          </Card>
          <Card title="Money">
            <DL cols={1} items={[
              ['Services', e.pricing?.items?.map((p) => `${p.name} (${inr(p.price)})`).join(', ') || '—'],
              ['Total', inr(e.pricing?.total || 0)],
              ['Payment', `${titleCase(e.payment?.status || 'unpaid')}${e.payment?.amount != null ? ` · ${inr(e.payment.amount)}` : ''}${e.payment?.method ? ` · ${titleCase(e.payment.method)}` : ''}`],
              ['Commission', e.commission?.amount != null ? `${inr(e.commission.amount)} (${e.commission.ratePercent}%)` : '—'],
            ]} />
            {manage && e.status !== 'cancelled' && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => act('pay', () => api(`/api/enquiries/${id}/payment`, { body: { status: 'paid' } }), 'Marked paid')}>Mark paid</Button>
                <Button size="sm" variant="outline" onClick={() => act('pay', () => api(`/api/enquiries/${id}/payment`, { body: { status: 'waived' } }), 'Fee waived')}>Waive fee</Button>
              </div>
            )}
          </Card>
          {e.feedback?.rating && (
            <Card title="Customer feedback">
              <p className="font-semibold">{e.feedback.rating}/5</p>
              {e.feedback.comment && <p className="mt-1 text-sm text-slate-600">{e.feedback.comment}</p>}
            </Card>
          )}
          {e.cancellation?.reason && (
            <Card title="Cancellation">
              <p className="text-sm">{e.cancellation.reason}</p>
              <p className="mt-1 text-xs text-slate-500">by {e.cancellation.by} · {relative(e.cancellation.at)}</p>
            </Card>
          )}
        </aside>
      </div>

      <Modal
        open={Boolean(assignTo)}
        onClose={() => setAssignTo(null)}
        title={e.agent ? 'Reassign enquiry' : 'Assign enquiry'}
        footer={
          <>
            <Button variant="outline" onClick={() => setAssignTo(null)}>Cancel</Button>
            <Button loading={busy === 'assign'} onClick={async () => { if (assignTo && (await act('assign', () => api(`/api/enquiries/${id}/assign`, { body: { agentId: assignTo.agentId, note: note || undefined } }), `Assigned to ${assignTo.name}`))) { setAssignTo(null); setNote(''); } }}>
              Confirm
            </Button>
          </>
        }
      >
        {assignTo && (
          <div className="space-y-3 text-sm">
            <p>
              Assign <strong>{e.enquiryId}</strong> to <strong>{assignTo.name}</strong> ({assignTo.distanceKm} km away)?
            </p>
            {e.agent && <p className="text-amber-700">{e.agent.name} will be removed from this enquiry and notified.</p>}
            <Textarea label="Note (optional)" value={note} onChange={(x) => setNote(x.target.value)} maxLength={300} />
          </div>
        )}
      </Modal>

      <Modal
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        title="Change status"
        footer={
          <>
            <Button variant="outline" onClick={() => setStatusOpen(false)}>Cancel</Button>
            <Button loading={busy === 'status'} disabled={statusNote.trim().length < 3} onClick={async () => { if (await act('status', () => api(`/api/enquiries/${id}/status`, { body: { status: newStatus, note: statusNote } }), 'Status updated')) { setStatusOpen(false); setStatusNote(''); } }}>
              Update
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select label="New status" value={newStatus} onChange={(x) => setNewStatus(x.target.value as EnquiryStatus)}>
            {ENQUIRY_STATUSES.filter((s) => s !== 'cancelled').map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </Select>
          <Input label="Reason (required, recorded in audit log)" value={statusNote} onChange={(x) => setStatusNote(x.target.value)} />
          <p className="text-xs text-slate-500">Only valid transitions are accepted. “Agreement prepared” requires a generated PDF; “Signed” and “Completed” require an uploaded signed agreement.</p>
        </div>
      </Modal>
    </div>
  );
}
