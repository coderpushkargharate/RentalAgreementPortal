'use client';

import { useEffect, useState } from 'react';
import { Check, CircleDot, Download, ExternalLink, FileCheck2, FileText, Image as ImageIcon, Navigation, Radio, Trash2, Upload, X } from 'lucide-react';
import { api } from '@/lib/client/api';
import { PROGRESS_STEPS, progressIndex } from '@/lib/enquiry/status';
import { AGREEMENT_STAGE_LABELS, DOCUMENT_KIND_LABELS, STATUS_LABELS, type AgreementStage, type DocumentKind, type EnquiryStatus } from '@/lib/constants';
import { decodePolyline, type LatLng } from '@/lib/geo';
import { bytes, date, relative, titleCase } from '@/lib/format';
import { MapView, MapLegend, type MapMarker } from '../maps/MapView';
import { Badge, Button, EmptyState, Notice, cx, useUi } from '../ui';

/* ------------------------------ Progress bar ------------------------------ */
export function ProgressTracker({ status }: { status: EnquiryStatus }) {
  if (status === 'cancelled') return <Notice tone="red" title="This enquiry was cancelled" />;
  const idx = progressIndex(status);
  return (
    <ol className="relative grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8 lg:gap-0" aria-label="Enquiry progress">
      {PROGRESS_STEPS.map((s, i) => {
        const done = i < idx || status === 'completed';
        const current = i === idx && status !== 'completed';
        return (
          <li key={s.key} className="relative flex items-center gap-2.5 lg:flex-col lg:gap-1.5 lg:text-center">
            {i > 0 && <span className={cx('absolute top-4 right-1/2 hidden h-0.5 w-full -translate-y-1/2 lg:block', i <= idx ? 'bg-brand-500' : 'bg-slate-200')} aria-hidden />}
            <span
              className={cx(
                'relative z-[1] grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-white',
                done ? 'bg-brand-600 text-white' : current ? 'animate-pulse-ring bg-white text-brand-700 ring-brand-100' : 'bg-slate-100 text-slate-400',
                current && 'border-2 border-brand-600',
              )}
            >
              {done ? <Check className="size-4" /> : <CircleDot className="size-4" />}
            </span>
            <span className={cx('text-xs font-semibold', done || current ? 'text-slate-900' : 'text-slate-400')}>
              {s.label}
              {current && (status === 'offered' || status === 'manual_queue') && <span className="block font-normal text-amber-700">{status === 'offered' ? 'Finding an agent…' : 'Our team is assigning an agent'}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/* --------------------------------- Timeline -------------------------------- */
export type ActivityItem = { id: string; action: string; actorRole?: string; fromStatus?: string; toStatus?: string; note?: string; at?: string };

const ACTION_LABELS: Record<string, string> = {
  created: 'Enquiry submitted',
  offered: 'Nearby agents notified',
  accepted: 'Agent accepted',
  rejected: 'An agent declined',
  manual_queue: 'Moved to manual assignment',
  assigned: 'Agent assigned by our team',
  reassigned: 'Agent reassigned',
  released: 'Agent released the job',
  restart_assignment: 'Assignment restarted',
  status: 'Status updated',
  document_uploaded: 'Document uploaded',
  document_removed: 'Document removed',
  agreement_details: 'Agreement details updated',
  agreement_regenerated: 'Agreement PDF regenerated',
  e_stamped: 'E-stamp recorded',
  registered: 'Registration recorded',
  tracking_on: 'Live location sharing started',
  tracking_off: 'Live location sharing stopped',
  payment: 'Payment updated',
  feedback: 'Feedback received',
  agent_requested: 'Customer chose an agent',
  booked_by_admin: 'Booked by our team',
  delivery_sent: 'Registered documents sent to agent',
  delivery_acknowledged: 'Agent received the registered documents',
  delivery_out: 'Registered documents out for delivery',
  delivery_done: 'Registered documents delivered to customer',
  amount_shared: 'Final amount shared',
  client_called: 'Client called',
  portal_done: 'Government portal entry done',
  biometric_done: 'Biometric completed',
  back_office_verified: 'Details verified by back office',
  challan_prepared: 'Challan and DSC prepared',
  government_submitted: 'Submitted to government',
  government_query: 'Government query received',
  government_query_resolved: 'Government query answered',
};

export function Timeline({ items }: { items: ActivityItem[] }) {
  if (!items.length) return <p className="text-sm text-slate-500">No activity yet.</p>;
  return (
    <ol className="relative space-y-4 border-l-2 border-slate-100 pl-5">
      {[...items].reverse().map((a) => (
        <li key={a.id} className="relative">
          <span className="absolute top-1.5 -left-[27px] size-3 rounded-full border-2 border-white bg-brand-500 ring-2 ring-brand-100" aria-hidden />
          <p className="text-sm font-medium text-slate-800">
            {a.action === 'status' && a.toStatus ? `Status: ${STATUS_LABELS[a.toStatus as EnquiryStatus] || a.toStatus}` : ACTION_LABELS[a.action] || titleCase(a.action)}
            {a.actorRole && <span className="ml-1.5 text-xs font-normal text-slate-400">by {a.actorRole}</span>}
          </p>
          {a.note && <p className="mt-0.5 text-sm break-words text-slate-600">{a.note}</p>}
          <p className="mt-0.5 text-xs text-slate-400" title={date(a.at, true)}>
            {relative(a.at)}
          </p>
        </li>
      ))}
    </ol>
  );
}

/* -------------------------------- Documents -------------------------------- */
export type DocItem = { id: string; kind: string; name: string; mimeType: string; sizeBytes: number; uploadedByRole?: string; createdAt: string; url: string };

export function DocumentList({ docs, canDelete, onDeleted }: { docs: DocItem[]; canDelete?: (d: DocItem) => boolean; onDeleted?: () => void }) {
  const { confirm, toast } = useUi();
  if (!docs.length) return <EmptyState title="No documents yet" icon={<FileText className="size-6" />} />;
  return (
    <ul className="divide-y divide-slate-100">
      {docs.map((d) => (
        <li key={d.id} className="flex items-center gap-3 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500">
            {d.mimeType.startsWith('image/') ? <ImageIcon className="size-5" /> : d.kind === 'signed_agreement' ? <FileCheck2 className="size-5 text-emerald-600" /> : <FileText className="size-5" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-800">{DOCUMENT_KIND_LABELS[d.kind as DocumentKind] || d.kind}</p>
            <p className="truncate text-xs text-slate-500">
              {d.name} · {bytes(d.sizeBytes)} · {relative(d.createdAt)}
              {d.uploadedByRole && ` · ${d.uploadedByRole}`}
            </p>
          </div>
          <a href={d.url} target="_blank" rel="noreferrer" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-brand-700" aria-label={`Open ${d.name}`}>
            <Download className="size-4" />
          </a>
          {canDelete?.(d) && (
            <button
              className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              aria-label={`Delete ${d.name}`}
              onClick={async () => {
                const r = await confirm({ title: 'Delete this document?', body: 'It will be removed from the enquiry. This is recorded in the activity log.', confirmLabel: 'Delete', danger: true });
                if (!r.ok) return;
                try {
                  await api(d.url, { method: 'DELETE' });
                  toast('Document deleted');
                  onDeleted?.();
                } catch (e) {
                  toast((e as Error).message, 'error');
                }
              }}
            >
              <Trash2 className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function DocumentUpload({ enquiryId, kinds, onUploaded }: { enquiryId: string; kinds: DocumentKind[]; onUploaded: () => void }) {
  const { toast } = useUi();
  const [chosen, setKind] = useState<DocumentKind>(kinds[0]);
  // The allowed kinds change with the enquiry status; never keep a stale choice.
  const kind = kinds.includes(chosen) ? chosen : kinds[0];
  const [busy, setBusy] = useState(false);
  async function upload(file: File) {
    if (file.size > 25 * 1024 * 1024) return toast('That file is too large.', 'error');
    setBusy(true);
    const fd = new FormData();
    fd.set('kind', kind);
    fd.set('file', file);
    try {
      await api(`/api/enquiries/${enquiryId}/documents`, { form: fd });
      toast(`${DOCUMENT_KIND_LABELS[kind]} uploaded`);
      onUploaded();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <select className="input sm:w-56" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)} aria-label="Document type">
        {kinds.map((k) => (
          <option key={k} value={k}>
            {DOCUMENT_KIND_LABELS[k]}
          </option>
        ))}
      </select>
      <label className={cx('inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-50 px-4 text-[15px] font-semibold text-brand-800 hover:bg-brand-100', busy && 'pointer-events-none opacity-60')}>
        <Upload className="size-4" /> {busy ? 'Uploading…' : 'Choose file'}
        <input
          type="file"
          className="sr-only"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void upload(f);
          }}
        />
      </label>
    </div>
  );
}

/* ---------------------------- Agreement status ---------------------------- */
export type AgreementInfo = { id: string; stage: AgreementStage; templateLegalStatus?: string; preparedDocId: string | null; signedDocId: string | null; eStampReference?: string; registrationReference?: string } | null;

const STAGE_ORDER: AgreementStage[] = ['draft', 'prepared', 'signed', 'e_stamped', 'registered'];

/** Shows each legal stage separately so "prepared" is never mistaken for "registered". */
export function AgreementStages({ agreement }: { agreement: AgreementInfo }) {
  const stage = agreement?.stage || 'draft';
  const reached = STAGE_ORDER.indexOf(stage);
  const items: { key: AgreementStage; done: boolean; detail?: string }[] = [
    { key: 'prepared', done: reached >= 1 },
    { key: 'signed', done: reached >= 2 },
    { key: 'e_stamped', done: Boolean(agreement?.eStampReference), detail: agreement?.eStampReference ? `Ref: ${agreement.eStampReference}` : 'Only if opted & completed' },
    { key: 'registered', done: Boolean(agreement?.registrationReference), detail: agreement?.registrationReference ? `Ref: ${agreement.registrationReference}` : 'Only if opted & completed' },
  ];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {items.map((i) => (
          <div key={i.key} className={cx('rounded-xl border p-3', i.done ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50')}>
            <p className={cx('flex items-center gap-1.5 text-xs font-semibold', i.done ? 'text-emerald-800' : 'text-slate-500')}>
              {i.done ? <Check className="size-3.5" /> : <X className="size-3.5" />}
              {AGREEMENT_STAGE_LABELS[i.key]}
            </p>
            {i.detail && <p className="mt-1 text-[11px] break-words text-slate-500">{i.detail}</p>}
          </div>
        ))}
      </div>
      {agreement?.templateLegalStatus === 'pending_legal_review' && (
        <p className="text-xs text-amber-700">The agreement template used is pending legal review by our team. Please read the document carefully before signing.</p>
      )}
    </div>
  );
}

/* ------------------------------ Live tracking ----------------------------- */
type RouteInfo = { origin: LatLng; destination: LatLng; distanceKm: number; minutes: number; polyline?: string; source: 'routes_api' | 'estimate' } | null;

export function TrackingPanel({
  enquiryId,
  property,
  live,
  trackingActive,
  updatedAt,
  eta,
  directionsUrl,
  showRoute,
  pollKey,
  hideSummary,
  mapClassName = 'h-72 sm:h-80',
}: {
  enquiryId: string;
  property: LatLng | null;
  live: LatLng | null;
  trackingActive: boolean;
  updatedAt?: string;
  eta?: { minutes?: number; distanceKm?: number; source?: string; computedAt?: string } | null;
  directionsUrl?: string | null;
  showRoute: boolean;
  pollKey?: unknown;
  /** The page already shows distance and freshness above the map. */
  hideSummary?: boolean;
  mapClassName?: string;
}) {
  const [route, setRoute] = useState<RouteInfo>(null);
  useEffect(() => {
    if (!showRoute) return;
    let alive = true;
    api<RouteInfo>(`/api/enquiries/${enquiryId}/route-info`)
      .then((r) => alive && setRoute(r))
      .catch(() => null);
    return () => {
      alive = false;
    };
    // Refresh route at most when the live point moves (pollKey) — server caches for 2 min.
  }, [enquiryId, showRoute, pollKey]);

  const markers: MapMarker[] = [];
  if (property) markers.push({ id: 'property', position: property, kind: 'property', title: 'Property' });
  if (live) markers.push({ id: 'agent', position: live, kind: 'agent-live', title: 'Agent (live)' });
  else if (route?.origin && showRoute) markers.push({ id: 'agent-base', position: route.origin, kind: 'agent', title: 'Agent base' });
  const line = route?.polyline ? decodePolyline(route.polyline) : route && showRoute ? [route.origin, route.destination] : null;
  const minutes = eta?.minutes ?? route?.minutes;
  const km = eta?.distanceKm ?? route?.distanceKm;
  const estimate = (eta?.source || route?.source) === 'estimate';

  return (
    <div className="space-y-3">
      {!hideSummary && <div className="flex flex-wrap items-center gap-2">
        {trackingActive ? (
          <Badge tone="blue">
            <Radio className="size-3 animate-pulse" /> Live · updated {relative(updatedAt)}
          </Badge>
        ) : (
          <Badge tone="slate">Live location not shared</Badge>
        )}
        {minutes != null && showRoute && (
          <Badge tone="brand">
            <Navigation className="size-3" /> {estimate ? '~' : ''}
            {minutes} min{km != null ? ` · ${km} km` : ''}
            {estimate ? ' (estimate)' : ''}
          </Badge>
        )}
        {directionsUrl && (
          <a href={directionsUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
            Open in Google Maps <ExternalLink className="size-3.5" />
          </a>
        )}
      </div>}
      <MapView className={mapClassName} markers={markers} polyline={line} />
      <MapLegend items={[{ kind: 'property', label: 'Property' }, { kind: 'agent-live', label: 'Agent (live)' }, ...(showRoute && !live ? [{ kind: 'agent' as const, label: 'Agent base' }] : [])]} />
    </div>
  );
}

/** Customer's answer to "where is my agent and how far?" */
export function AgentDistance({ name, status, eta, ageSeconds, baseKm }: { name: string; baseKm?: number | null; status: EnquiryStatus; eta: { minutes?: number; distanceKm?: number; source?: string } | null; ageSeconds: number | null }) {
  const sharing = ageSeconds != null;
  const stale = sharing && ageSeconds > 120;
  const km = eta?.distanceKm;
  if (status === 'arrived') return <p className="text-lg font-bold text-emerald-700">{name} has reached your property.</p>;
  if (!sharing)
    return (
      <div>
        {baseKm != null && status === 'accepted' && <p className="font-display text-3xl font-extrabold text-brand-700">About {baseKm} km away</p>}
        <p className="text-lg font-bold text-slate-900">{status === 'on_the_way' ? `${name} is on the way` : `${name} has not started yet`}</p>
        <p className="text-sm text-slate-600">{status === 'on_the_way' ? 'Live location is not being shared right now. You can call the agent to ask where they are.' : 'You will see the distance and live location here once the agent starts and shares it.'}</p>
      </div>
    );
  return (
    <div aria-live="polite">
      {km != null ? (
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-display text-3xl font-extrabold text-brand-700">{km < 0.1 ? 'Less than 100 m' : km < 1 ? `${Math.round(km * 1000)} m` : `${km} km`} away</span>
          {eta?.minutes != null && !stale && <span className="font-semibold text-slate-700">about {Math.max(1, eta.minutes)} min</span>}
        </p>
      ) : (
        <p className="text-lg font-bold text-slate-900">{name} is sharing live location</p>
      )}
      {status === 'accepted' && <p className="text-sm font-medium text-slate-700">{name} has accepted and has not started yet.</p>}
      {status === 'on_the_way' && <p className="text-sm font-medium text-slate-700">{name} is on the way to you.</p>}
      <p className={cx('mt-1 flex items-center gap-1.5 text-sm', stale ? 'text-amber-700' : 'text-slate-600')}>
        <Radio className={cx('size-4', !stale && 'animate-pulse text-emerald-600')} />
        {stale ? `Last known location, ${Math.round(ageSeconds / 60)} min ago. Waiting for a new update.` : `Live · updated ${ageSeconds < 10 ? 'just now' : `${ageSeconds} sec ago`}`}
      </p>
    </div>
  );
}

export function PrimaryDownload({ docId, label = 'Download agreement PDF' }: { docId: string; label?: string }) {
  return (
    <a href={`/api/documents/${docId}`} target="_blank" rel="noreferrer">
      <Button variant="primary" type="button">
        <Download className="size-4" /> {label}
      </Button>
    </a>
  );
}
