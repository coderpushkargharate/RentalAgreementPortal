'use client';

import { useRef, useState } from 'react';
import { Check, Download, Eye, FileCheck2, FileText, Landmark, Send, Upload } from 'lucide-react';
import { api } from '@/lib/client/api';
import { BACK_OFFICE_KINDS, BACK_OFFICE_MAX_MB, BACK_OFFICE_STATUSES, DOCUMENT_KIND_LABELS, isBackOfficeKind, type BackOfficeKind, type EnquiryStatus } from '@/lib/constants';
import { bytes, date } from '@/lib/format';
import { Button, Notice, cx, useAction, useUi } from '../ui';
import type { DocItem } from './parts';

export type Delivery = { sentAt?: string; acknowledgedAt?: string; outForDeliveryAt?: string; deliveredAt?: string };
export const backOfficeDocs = (docs: DocItem[]) => BACK_OFFICE_KINDS.map((k) => docs.filter((d) => d.kind === k).pop());

const UPLOAD_HINT: Record<BackOfficeKind, string> = {
  government_challan: 'e-Challan / GRN / Payment Receipt',
  registered_agreement: 'Final Registered PDF with Stamp',
};

export function DeliverySteps({ delivery, docs }: { delivery: Delivery; docs: DocItem[] }) {
  const files = backOfficeDocs(docs);
  const uploaded = files.every(Boolean) ? files.map((d) => d!.createdAt).sort().pop() : undefined;
  const steps: [string, string | undefined][] = [
    ['Challan & Registered Agreement Uploaded', uploaded],
    ['Sent to Agent App', delivery.sentAt],
    ['Agent Acknowledged', delivery.acknowledgedAt],
    ['Out for Delivery', delivery.outForDeliveryAt],
    ['Delivered to Customer', delivery.deliveredAt],
  ];
  const current = steps.findIndex(([, at]) => !at);
  return (
    <ol className="space-y-0">
      {steps.map(([label, at], i) => (
        <li key={label} className="relative flex gap-3 pb-5 last:pb-0" aria-current={i === current ? 'step' : undefined}>
          {i < steps.length - 1 && <span className={cx('absolute top-6 left-3 h-full w-0.5 -translate-x-1/2', at ? 'bg-emerald-600' : 'bg-slate-200')} aria-hidden />}
          <span className={cx('relative z-[1] grid size-6 shrink-0 place-items-center rounded-full', at ? 'bg-emerald-600 text-white' : i === current ? 'border-[6px] border-brand-600 bg-white' : 'border-2 border-slate-300 bg-white')}>{at && <Check className="size-3.5" />}</span>
          <div className="min-w-0 text-sm">
            <p className={cx('font-medium', at ? 'text-slate-900' : i === current ? 'text-brand-700' : 'text-slate-500')}>{label}</p>
            <p className="text-xs text-slate-500">{at ? date(at, true) : i === current ? 'Pending' : '—'}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Back-office step: upload both documents, then send them to the agent's app. */
export function ChallanPanel({ enquiryId, status, docs, delivery, hasAgent, canManage, onChange }: { enquiryId: string; status: EnquiryStatus; docs: DocItem[]; delivery: Delivery; hasAgent: boolean; canManage: boolean; onChange: () => void }) {
  const { busy, run } = useAction();
  const files = backOfficeDocs(docs);
  const ready = files.every(Boolean);
  const unlocked = BACK_OFFICE_STATUSES.includes(status);
  const sent = Boolean(delivery.sentAt);

  return (
    <section className="card p-4 sm:p-5">
      <header className="flex items-start gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700"><Landmark className="size-6" /></span>
        <div>
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold">
            Government Challan & Registration <span className="rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-orange-800">Back Office Process</span>
          </h2>
          <p className="mt-1 text-sm text-slate-600">Upload the Government Challan and Registered Agreement here. They are sent to the assigned agent in the app for delivery to the customer.</p>
        </div>
      </header>

      {!unlocked && <Notice tone="blue" className="mt-4" title="Available after signing">{status === 'cancelled' ? 'This booking is cancelled.' : 'This step opens once the agent uploads the signed agreement.'}</Notice>}

      {unlocked && !sent && canManage && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {BACK_OFFICE_KINDS.map((k, i) => <Dropzone key={k} enquiryId={enquiryId} kind={k} replace={Boolean(files[i])} onUploaded={onChange} />)}
        </div>
      )}

      {files.some(Boolean) && (
        <div className="mt-5">
          <h3 className="rounded-lg bg-slate-50 px-3 py-2 text-[15px] font-bold">Uploaded Documents</h3>
          <ul className="divide-y divide-slate-100">
            {files.map((d) => d && (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-1 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600"><FileText className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{DOCUMENT_KIND_LABELS[d.kind as BackOfficeKind]}</p>
                  <p className="truncate text-xs text-slate-500">{d.name} · {bytes(d.sizeBytes)} · {date(d.createdAt, true)}</p>
                </div>
                <DocButtons doc={d} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {unlocked && ready && (
        <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-600 text-white"><Check className="size-6" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-slate-900">{sent ? 'Documents sent to agent' : 'Documents ready to send to agent'}</p>
            <p className="text-sm text-slate-600">{sent ? `Sent on ${date(delivery.sentAt, true)}.` : hasAgent ? 'Government Challan and Registered Agreement have been uploaded successfully.' : 'Assign an agent before sending.'}</p>
          </div>
          {!sent && canManage && (
            <Button size="lg" loading={busy === 'send'} disabled={!hasAgent} onClick={async () => { await run('send', () => api(`/api/enquiries/${enquiryId}/delivery`, { body: { action: 'send' } }), 'Sent to agent app'); onChange(); }}>
              <Send className="size-4" /> Send to Agent App
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

export function DocButtons({ doc }: { doc: DocItem }) {
  const cls = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-brand-50';
  return (
    <span className="flex gap-2">
      <a className={cls} href={doc.url} target="_blank" rel="noreferrer"><Eye className="size-4" /> View</a>
      <a className={cls} href={`${doc.url}?download=1`}><Download className="size-4" /> Download</a>
    </span>
  );
}

function Dropzone({ enquiryId, kind, replace, onUploaded }: { enquiryId: string; kind: BackOfficeKind; replace: boolean; onUploaded: () => void }) {
  const { toast } = useUi();
  const { busy, run } = useAction();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const max = BACK_OFFICE_MAX_MB[kind];

  async function upload(file?: File) {
    if (!file || busy) return;
    if (file.size > max * 1024 * 1024) return toast(`That file is larger than ${max} MB.`, 'error');
    const form = new FormData();
    form.set('kind', kind);
    form.set('file', file);
    await run('up', () => api(`/api/enquiries/${enquiryId}/documents`, { form }), `${DOCUMENT_KIND_LABELS[kind]} uploaded`);
    onUploaded();
  }
  const Icon = isBackOfficeKind(kind) && kind === 'government_challan' ? FileText : FileCheck2;
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files[0]); }}
      className={cx('flex flex-col items-center rounded-xl border-2 border-dashed p-5 text-center', over ? 'border-brand-500 bg-brand-50' : 'border-slate-300')}
    >
      <Icon className="size-9 text-brand-600" />
      <p className="mt-2 font-bold">Upload {DOCUMENT_KIND_LABELS[kind]} <span className="text-rose-600">*</span></p>
      <p className="text-sm text-slate-600">({UPLOAD_HINT[kind]})</p>
      <Button variant="outline" className="mt-3 border-brand-500 text-brand-700" loading={busy === 'up'} onClick={() => input.current?.click()}>
        <Upload className="size-4" /> {replace ? 'Replace File' : 'Choose File'}
      </Button>
      <input ref={input} type="file" className="hidden" accept="application/pdf,image/jpeg,image/png" aria-label={`Upload ${DOCUMENT_KIND_LABELS[kind]}`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void upload(f); }} />
      <p className="mt-2 text-xs text-slate-500">PDF, JPG, PNG (Max {max} MB)</p>
    </div>
  );
}
