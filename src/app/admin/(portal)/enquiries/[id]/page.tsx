'use client';

import { use, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Ban, CalendarDays, Check, ChevronRight, CircleCheck, ClipboardList, Contact, Download, FileCheck2, FilePen, FileText, FolderOpen, IndianRupee, MapPin, MessageCircle, Phone, RefreshCcw, Route, ScrollText, UserPlus, UserRound, Wallet, Workflow } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { ENQUIRY_STATUSES, PROPERTY_TYPE_LABELS, STATUS_LABELS, VISIT_SLOT_LABELS, type EnquiryStatus, type PropertyType } from '@/lib/constants';
import { termEnd } from '@/lib/dates';
import type { LatLng } from '@/lib/geo';
import { date, inr, relative, titleCase } from '@/lib/format';
import { useCan } from '@/components/admin/AdminContext';
import { AgreementEditor } from '@/components/enquiry/AgreementEditor';
import { AgreementStages, DocumentList, DocumentUpload, Timeline, TrackingPanel, type ActivityItem, type AgreementInfo, type DocItem } from '@/components/enquiry/parts';
import { ChallanPanel, DeliverySteps, type Delivery } from '@/components/enquiry/delivery';
import { MapView, MapLegend, type MapMarker } from '@/components/maps/MapView';
import { Avatar, Badge, Button, Card, DL, EmptyState, ErrorState, Input, Modal, PageSkeleton, Select, StatusBadge, Textarea, cx, useUi } from '@/components/ui';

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
  agent: { id: string; name: string; mobile: string; email?: string; availability: string; photoUrl: string | null } | null;
  timeline?: { arrivedAt?: string; preparedAt?: string };
  delivery: Delivery;
  tracking: { active: boolean; location: LatLng | null; updatedAt?: string };
  eta: { minutes?: number; distanceKm?: number; source?: string } | null;
  documents: DocItem[];
  agreement: AgreementInfo;
  activity: ActivityItem[];
};
type Candidate = { agentId: string; name: string; mobile: string; availability: string; verificationStatus: string; priority: number; areaMatch: boolean; distanceKm: number; drivingDistanceKm?: number; etaMinutes?: number; etaSource?: string; location: LatLng; current: boolean };

const OPEN: EnquiryStatus[] = ['pending_assignment', 'offered', 'manual_queue'];

export default function AdminEnquiry({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const { confirm, toast } = useUi();
  const { data: e, error, loading, reload } = useApi<View>(`/api/enquiries/${id}`, { pollMs: 20_000 });
  const [find, setFind] = useState('');
  const nearby = useApi<Candidate[]>(e && can('enquiries.manage') && !['completed', 'cancelled'].includes(e.status) ? `/api/enquiries/${id}/nearby-agents?all=1` : null);
  const [assignTo, setAssignTo] = useState<Candidate | null>(null);
  const [note, setNote] = useState('');
  const [statusOpen, setStatusOpen] = useState(false);
  const [newStatus, setNewStatus] = useState<EnquiryStatus>('pending_assignment');
  const [statusNote, setStatusNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [regRef, setRegRef] = useState('');
  const [picked, setTab] = useState<Tab | null>(null);

  if (loading && !e) return <PageSkeleton />;
  if (error || !e) return <ErrorState message={error?.message} onRetry={reload} />;

  const manage = can('enquiries.manage');
  const closed = ['completed', 'cancelled'].includes(e.status);
  // Open on what needs doing: finding an agent first, the agreement workflow afterwards.
  const tab: Tab = picked || (OPEN.includes(e.status) ? 'details' : 'workflow');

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

  const canReassign = [...OPEN, 'accepted', 'on_the_way'].includes(e.status);
  const needle = find.trim().toLowerCase();
  const shown = (nearby.data || []).filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.mobile.includes(needle));

  async function assign(c: Candidate) {
    // Approving is a separate, audited step; it only happens after the admin confirmed it.
    if (c.verificationStatus === 'pending') await api(`/api/admin/agents/${c.agentId}/verify`, { body: { action: 'approve', note: `Approved while assigning ${e!.enquiryId}` } });
    await api(`/api/enquiries/${id}/assign`, { body: { agentId: c.agentId, note: note || undefined } });
  }

  const markers: MapMarker[] = [];
  if (e.property.location) markers.push({ id: 'p', position: e.property.location, kind: 'property', title: 'Property' });
  // Far-away agents stay in the list only, so the map keeps its zoom on the property.
  for (const c of (nearby.data || []).filter((x) => x.distanceKm <= 50 || x.current)) markers.push({ id: c.agentId, position: c.location, kind: c.current ? 'agent' : 'candidate', title: `${c.name} · ${c.distanceKm} km`, onClick: () => manage && canReassign && !c.current && (c.verificationStatus !== 'pending' || can('agents.manage')) && setAssignTo(c) });
  if (e.tracking.location) markers.push({ id: 'live', position: e.tracking.location, kind: 'agent-live', title: 'Agent (live)' });

  const has = (k: string) => e.documents.some((d) => d.kind === k);
  const challan = has('government_challan');
  const registered = has('registered_agreement');
  const paid = e.payment?.status === 'paid' || e.payment?.status === 'waived';
  const steps: { label: string; note?: string; done: boolean }[] = [
    { label: 'Booking', note: date(e.createdAt), done: true },
    { label: 'Agent Visit', note: e.timeline?.arrivedAt ? date(e.timeline.arrivedAt) : undefined, done: Boolean(e.timeline?.arrivedAt) },
    { label: 'Documents Collected', done: has('owner_id_proof') && has('tenant_id_proof') },
    { label: 'Draft Ready', note: e.timeline?.preparedAt ? date(e.timeline.preparedAt) : undefined, done: Boolean(e.timeline?.preparedAt) },
    { label: 'Payment', note: e.payment?.status === 'waived' ? 'Waived' : undefined, done: paid },
    { label: 'Government Challan', note: 'Back Office', done: challan },
    { label: 'Registration', done: registered },
    { label: 'Sent to Agent', note: e.delivery.sentAt ? date(e.delivery.sentAt) : undefined, done: Boolean(e.delivery.sentAt) },
  ];
  const TABS: { key: Tab; label: string; icon: typeof FileText; done?: boolean }[] = [
    { key: 'details', label: 'Booking Details', icon: ClipboardList },
    { key: 'workflow', label: 'Agreement Workflow', icon: Workflow, done: Boolean(e.delivery.sentAt) },
    { key: 'customer', label: 'Customer & Property', icon: Contact },
    { key: 'documents', label: 'Documents (Collected)', icon: FolderOpen },
    { key: 'draft', label: 'Agreement Draft', icon: FilePen, done: Boolean(e.timeline?.preparedAt) },
    { key: 'payments', label: 'Payments', icon: Wallet, done: paid },
    { key: 'registration', label: 'Registration Details', icon: FileCheck2, done: Boolean(e.agreement?.registrationReference) },
    { key: 'activity', label: 'Activity Log', icon: ScrollText },
  ];
  const phone = e.agent?.mobile;

  return (
    <div className="space-y-4">
      <nav className="flex items-center gap-1.5 text-sm text-slate-600" aria-label="Breadcrumb">
        <Link href="/admin/enquiries" className="hover:text-brand-700 hover:underline">Bookings</Link> <ChevronRight className="size-4" /> <span className="font-semibold text-slate-900">{e.enquiryId} – Agreement Workflow</span>
      </nav>

      <section className="card flex flex-wrap items-center gap-x-6 gap-y-4 p-4">
        <div className="flex items-center gap-3">
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600"><FileText className="size-7" /></span>
          <div>
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-extrabold sm:text-2xl">{e.enquiryId} <StatusBadge status={e.status} /></h1>
            <p className="text-sm text-slate-600">{e.agreement?.stage === 'registered' ? 'Registered Rent Agreement' : 'Rent Agreement'}</p>
          </div>
        </div>
        <Fact icon={UserRound} label="Customer">{e.customer.name}<br />+91 {e.customer.mobile}</Fact>
        <Fact icon={MapPin} label="Property">{e.property.address}, {[e.property.area, e.property.city].filter(Boolean).join(', ')}</Fact>
        <Fact icon={CalendarDays} label="Agreement Period">{date(e.terms.startDate)} – {date(termEnd(e.terms.startDate, e.terms.durationMonths))}<br />({e.terms.durationMonths} Months)</Fact>
        <Fact icon={IndianRupee} label="Rent">{inr(e.terms.monthlyRent)} / Month</Fact>
        {manage && !closed && (
          <div className="ml-auto flex flex-wrap gap-2">
            {OPEN.includes(e.status) && (
              <Button variant="outline" loading={busy === 'restart'} onClick={() => act('restart', () => api(`/api/enquiries/${id}/status`, { body: { status: 'pending_assignment', note: 'Restart automatic assignment' } }), 'Automatic assignment restarted')}>
                <RefreshCcw className="size-4" /> Auto-assign
              </Button>
            )}
            <Button variant="outline" onClick={() => { setNewStatus(e.status); setStatusOpen(true); }}>Change status</Button>
            <Button
              variant="danger"
              loading={busy === 'cancel'}
              onClick={async () => {
                const r = await confirm({ title: `Cancel ${e.enquiryId}?`, body: 'Customer and assigned agent will be notified.', confirmLabel: 'Cancel booking', danger: true, reason: { label: 'Reason', required: true } });
                if (r.ok) await act('cancel', () => api(`/api/enquiries/${id}/cancel`, { body: { reason: r.reason } }), 'Booking cancelled');
              }}
            >
              <Ban className="size-4" /> Cancel
            </Button>
          </div>
        )}
      </section>

      <WorkflowStepper steps={steps} cancelled={e.status === 'cancelled'} />

      <div className="grid items-start gap-4 lg:grid-cols-[230px_1fr] 2xl:grid-cols-[230px_1fr_320px]">
        <nav className="card flex gap-1 overflow-x-auto p-2 lg:flex-col" aria-label="Booking sections">
          {TABS.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)} aria-current={tab === t.key ? 'page' : undefined} className={cx('flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm whitespace-nowrap', tab === t.key ? 'bg-brand-100 font-bold text-brand-800' : 'font-medium text-slate-700 hover:bg-slate-50')}>
              <t.icon className="size-[18px] shrink-0" /> <span className="flex-1">{t.label}</span> {t.done && <CircleCheck className="size-4 shrink-0 text-emerald-600" aria-label="Done" />}
            </button>
          ))}
        </nav>

        <div className="min-w-0 space-y-4">
          {tab === 'details' && (
            <>
          {/* Map + nearby agents */}
          <Card
            title={manage && !closed ? 'Assign agent' : 'Location'}
            action={
              manage && !closed ? (
                <input className="input w-52 py-1.5 text-sm" placeholder="Agent name or mobile" value={find} onChange={(x) => setFind(x.target.value)} aria-label="Find agent" />
              ) : undefined
            }
          >
            {/* The list comes first: assigning by name is the main job here. */}
            {manage && !closed && (
              <div className="mb-5">
                {nearby.loading && !nearby.data ? (
                  <p className="text-sm text-slate-500">Finding agents…</p>
                ) : nearby.error ? (
                  <p className="text-sm text-rose-600">{nearby.error.message}</p>
                ) : !nearby.data?.length ? (
                  <EmptyState title="No agents yet" body="Add an agent under Agents / Field Executives first." />
                ) : !shown.length ? (
                  <EmptyState title="No agent matches" />
                ) : (
                  <div className="table-wrap -mx-5 -mt-5 max-h-96 overflow-y-auto">
                    <table className="data-table">
                      <thead><tr><th>Agent</th><th>Distance / ETA</th><th>Status</th><th>Area</th><th /></tr></thead>
                      <tbody>
                        {shown.map((c) => (
                          <tr key={c.agentId} className={cx(c.current && 'bg-brand-50/60')}>
                            <td><Link href={`/admin/agents/${c.agentId}`} className="font-semibold hover:underline">{c.name}</Link><span className="block text-xs text-slate-500">{c.mobile} · priority {c.priority}</span></td>
                            <td className="whitespace-nowrap">{c.drivingDistanceKm ?? c.distanceKm} km{c.etaMinutes ? ` · ${c.etaSource === 'estimate' ? '~' : ''}${c.etaMinutes} min` : ''}</td>
                            <td>{c.verificationStatus === 'pending' ? <Badge tone="amber">approval pending</Badge> : <Badge tone={c.availability === 'available' ? 'green' : c.availability === 'busy' ? 'amber' : 'slate'}>{c.availability}</Badge>}</td>
                            <td>{c.areaMatch ? <Badge tone="brand">In area</Badge> : <span className="text-xs text-slate-400">—</span>}</td>
                            <td className="text-right">
                              {c.current ? (
                                <Badge tone="blue">Assigned</Badge>
                              ) : (
                                <Button size="sm" variant={c.verificationStatus === 'pending' ? 'outline' : 'primary'} disabled={!canReassign || (c.verificationStatus === 'pending' && !can('agents.manage'))} title={!canReassign ? 'The visit has started; the agent can no longer be changed' : ''} onClick={() => setAssignTo(c)}>
                                  <UserPlus className="size-3.5" /> {c.verificationStatus === 'pending' ? 'Approve & assign' : e.agent ? 'Reassign' : 'Assign'}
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
            {e.tracking.active && e.tracking.location ? (
              <TrackingPanel enquiryId={e.id} property={e.property.location} live={e.tracking.location} trackingActive updatedAt={e.tracking.updatedAt} eta={e.eta} directionsUrl={null} showRoute pollKey={e.tracking.updatedAt} />
            ) : (
              <>
                <MapView className="h-80" markers={markers} />
                <MapLegend items={[{ kind: 'property', label: 'Property' }, { kind: 'candidate', label: 'Nearby agent' }, { kind: 'agent', label: 'Assigned agent' }]} />
              </>
            )}
            {e.tracking.active && !e.tracking.location && <p className="mt-2 text-xs text-slate-500">Agent is sharing location; your role cannot view live positions.</p>}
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
            </>
          )}
          {tab === 'workflow' && <ChallanPanel enquiryId={e.id} status={e.status} docs={e.documents} delivery={e.delivery} hasAgent={Boolean(e.agent)} canManage={manage} onChange={reload} />}
          {tab === 'customer' && (
            <>
          <Card title="Customer">
            <DL cols={1} items={[
              ['Name', <Link key="c" href={`/admin/customers/${e.customerId}`} className="font-semibold text-brand-700 hover:underline">{e.customer.name}</Link>],
              ['Mobile', e.customer.mobile],
              ['Email', e.customer.email],
              ['Role', e.customerRole ? titleCase(e.customerRole) : '—'],
            ]} />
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
            </>
          )}
          {tab === 'documents' && (
            <>
          <Card title="Documents (Collected)">
            <DocumentList docs={e.documents} canDelete={() => manage} onDeleted={reload} />
            {manage && !closed && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <DocumentUpload enquiryId={e.id} kinds={['owner_id_proof', 'tenant_id_proof', 'property_proof', 'signed_agreement', 'e_stamp_certificate', 'registration_receipt', 'other']} onUploaded={reload} />
              </div>
            )}
          </Card>
            </>
          )}
          {tab === 'draft' && (
            <>
          {['arrived', 'in_progress', 'agreement_prepared', 'signed', 'completed'].includes(e.status) && (
            <Card title="Agreement details">
              <AgreementEditor enquiryId={e.id} editable={manage && ['arrived', 'in_progress', 'agreement_prepared'].includes(e.status) && !['signed', 'e_stamped', 'registered'].includes(e.agreement?.stage || '')} canGenerate={manage && ['in_progress', 'agreement_prepared'].includes(e.status)} onChanged={reload} />
            </Card>
          )}
              {!['arrived', 'in_progress', 'agreement_prepared', 'signed', 'completed'].includes(e.status) && <Card><EmptyState title="Draft not started" body="The draft opens once the agent has arrived at the property." /></Card>}
            </>
          )}
          {tab === 'payments' && (
            <>
          <Card title="Payments">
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
            </>
          )}
          {tab === 'registration' && (
            <Card title="Registration Details">
              <AgreementStages agreement={e.agreement} />
              {manage && ['signed', 'e_stamped'].includes(e.agreement?.stage || '') && (
                <form
                  className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4"
                  onSubmit={async (x) => {
                    x.preventDefault();
                    if (await act('register', () => api(`/api/enquiries/${id}/agreement/statutory`, { body: { step: 'registered', reference: regRef } }), 'Registration recorded')) setRegRef('');
                  }}
                >
                  <Input className="flex-1" label="Registration / document number" hint="Upload the registered agreement first, then enter the number printed on it." value={regRef} onChange={(x) => setRegRef(x.target.value)} />
                  <Button type="submit" className="mb-5.5" loading={busy === 'register'} disabled={regRef.trim().length < 3}>Record</Button>
                </form>
              )}
            </Card>
          )}
          {tab === 'activity' && <Card title="Activity Log (including internal)"><Timeline items={e.activity} /></Card>}
        </div>

        <aside className="min-w-0 space-y-4 lg:col-start-2 2xl:col-start-auto">
          <Card title="Assigned Agent">
            {e.agent ? (
              <div className="flex items-center gap-3">
                <Avatar name={e.agent.name} src={e.agent.photoUrl} className="size-12" />
                <div className="min-w-0 flex-1">
                  <Link href={`/admin/agents/${e.agent.id}`} className="block truncate font-semibold hover:underline">{e.agent.name}</Link>
                  <p className="text-sm text-slate-600">Field Executive</p>
                </div>
                <a href={`tel:+91${phone}`} className="grid size-10 place-items-center rounded-full bg-brand-50 text-brand-700 hover:bg-brand-100" aria-label="Call agent"><Phone className="size-5" /></a>
                <a href={`https://wa.me/91${phone}`} target="_blank" rel="noreferrer" className="grid size-10 place-items-center rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100" aria-label="WhatsApp agent"><MessageCircle className="size-5" /></a>
              </div>
            ) : (
              <div className="text-sm text-slate-600">
                No agent assigned.
                {manage && !closed && <Button size="sm" className="mt-3 w-full" onClick={() => setTab('details')}><UserPlus className="size-4" /> Assign agent</Button>}
              </div>
            )}
          </Card>
          <Card title="Document Delivery Status"><DeliverySteps delivery={e.delivery} docs={e.documents} /></Card>
          {e.delivery.sentAt && (
            <Card title="Agent App View (After Send)">
              <div className="mx-auto max-w-64 rounded-[2rem] border-4 border-slate-900 bg-white p-3 pt-4">
                <p className="text-center font-display text-sm font-extrabold">Legalwing</p>
                <p className="text-center text-[10px] text-slate-500">Agent App</p>
                <div className="mt-3 rounded-lg bg-brand-50 p-2.5 text-xs"><strong className="block">{e.enquiryId}</strong>Registered Documents Ready</div>
                {['Government Challan', 'Registered Agreement'].map((x) => (
                  <div key={x} className="flex items-center gap-2 border-b border-slate-100 p-2.5 text-xs"><FileText className="size-4 text-brand-600" /><span className="flex-1 font-semibold">{x}</span><Download className="size-4 text-brand-600" /></div>
                ))}
                <p className="mt-3 rounded-lg bg-brand-600 py-2 text-center text-xs font-semibold text-white">{e.delivery.deliveredAt ? 'Delivered' : e.delivery.outForDeliveryAt ? 'Mark as Delivered' : e.delivery.acknowledgedAt ? 'Out for Delivery' : 'Acknowledge'}</p>
              </div>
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
            <Button loading={busy === 'assign'} onClick={async () => { if (assignTo && (await act('assign', () => assign(assignTo), `Assigned to ${assignTo.name}`))) { setAssignTo(null); setNote(''); } }}>
              {assignTo?.verificationStatus === 'pending' ? 'Approve & assign' : 'Confirm'}
            </Button>
          </>
        }
      >
        {assignTo && (
          <div className="space-y-3 text-sm">
            <p>
              Assign <strong>{e.enquiryId}</strong> to <strong>{assignTo.name}</strong> ({assignTo.distanceKm} km away)?
            </p>
            {assignTo.verificationStatus === 'pending' && <p className="text-amber-800">This agent is not approved yet. Check their details and ID first: confirming approves the account, so they can also receive other jobs.</p>}
            {assignTo.verificationStatus !== 'pending' && assignTo.availability !== 'available' && <p className="text-amber-800">This agent is {assignTo.availability} right now. Call them to confirm the visit.</p>}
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

type Tab = 'details' | 'workflow' | 'customer' | 'documents' | 'draft' | 'payments' | 'registration' | 'activity';

function Fact({ icon: Icon, label, children }: { icon: typeof FileText; label: string; children: ReactNode }) {
  return (
    <div className="flex max-w-60 items-start gap-2.5 text-sm">
      <Icon className="mt-0.5 size-5 shrink-0 text-slate-700" />
      <div className="min-w-0"><p className="text-xs font-semibold text-slate-900">{label}</p><p className="line-clamp-3 text-slate-700">{children}</p></div>
    </div>
  );
}

function WorkflowStepper({ steps, cancelled }: { steps: { label: string; note?: string; done: boolean }[]; cancelled: boolean }) {
  const current = cancelled ? -1 : steps.findIndex((s) => !s.done);
  return (
    <div className="card overflow-x-auto p-4">
      <ol className="grid min-w-[820px] grid-cols-8" aria-label="Agreement workflow">
        {steps.map((s, i) => (
          <li key={s.label} className="relative flex flex-col items-center text-center" aria-current={i === current ? 'step' : undefined}>
            {i > 0 && <span className={cx('absolute top-4 right-1/2 h-0.5 w-full', s.done && steps[i - 1].done ? 'bg-emerald-600' : i === current ? 'bg-brand-600' : 'bg-slate-300')} aria-hidden />}
            <span className={cx('relative z-[1] grid size-8 place-items-center rounded-full text-sm font-bold ring-4 ring-white', s.done ? 'bg-emerald-600 text-white' : i === current ? 'bg-brand-600 text-white' : 'border-2 border-slate-300 bg-white text-slate-600')}>{s.done ? <Check className="size-4" /> : i + 1}</span>
            <span className={cx('mt-2 text-sm font-semibold', i === current ? 'text-brand-700' : 'text-slate-900')}>{s.label}</span>
            {s.note && <span className={cx('text-xs', i === current ? 'text-brand-700' : 'text-slate-500')}>({s.note})</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
