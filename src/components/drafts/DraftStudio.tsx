'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, FileText, FileUp, Image as ImageIcon, Mic, Square, Trash2 } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import type { DraftFields } from '@/lib/drafts/fields';
import { date } from '@/lib/format';
import { DraftFieldsForm, fromForm, toForm, type DraftForm } from './DraftFieldsForm';
import { Badge, Button, Checkbox, LinkButton, Notice, Textarea, cx, useUi } from '../ui';

export type SavedDraft = { id: string; source: 'image' | 'voice' | 'manual'; fields: DraftFields; transcript?: string; document: { id: string; name: string } | null; enquiryId: string | null; createdAt: string };

// The browser's speech recognition is not in TypeScript's DOM types.
type SpeechEvent = { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> };
type Recognizer = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: SpeechEvent) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };
type SpeechWindow = { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };

const LANGS = [['mr-IN', 'मराठी'], ['hi-IN', 'हिन्दी'], ['en-IN', 'English']] as const;

function OptionCard({ icon, title, body, tags, children }: { icon: ReactNode; title: string; body: string; tags?: ReactNode; children: ReactNode }) {
  return (
    <div className="card flex flex-col items-center p-6 text-center sm:p-8">
      <span className="grid size-20 place-items-center rounded-full bg-brand-50 text-brand-700">{icon}</span>
      <h2 className="mt-4 text-xl font-bold">{title}</h2>
      <p className="mt-2 max-w-sm flex-1 text-sm text-slate-600">{body}</p>
      {tags && <div className="mt-4 flex flex-wrap justify-center gap-2">{tags}</div>}
      <div className="mt-5 w-full">{children}</div>
    </div>
  );
}

function VoiceInput({ ai, onDone, onBack }: { ai: boolean; onDone: (f: DraftFields, transcript: string) => void; onBack: () => void }) {
  const { toast } = useUi();
  const [lang, setLang] = useState<(typeof LANGS)[number][0]>('mr-IN');
  const [text, setText] = useState('');
  const [interim, setInterim] = useState('');
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [smart, setSmart] = useState(ai);
  const [note, setNote] = useState<string | null>(null);
  const rec = useRef<Recognizer | null>(null);
  useEffect(() => () => rec.current?.stop(), []);

  function start() {
    const w = window as unknown as SpeechWindow;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return setNote('This browser cannot listen to speech. Use Chrome, or type the details below.');
    const r = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let done = '';
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const x = e.results[i];
        if (x.isFinal) done += `${x[0].transcript}. `;
        else live += x[0].transcript;
      }
      if (done) setText((t) => `${t}${t && !t.endsWith(' ') ? ' ' : ''}${done}`.slice(0, 5000));
      setInterim(live);
    };
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      setNote(e.error === 'not-allowed' ? 'Allow the microphone in your browser settings, or type the details below.' : 'Listening stopped. Try again or type the details below.');
    };
    r.onend = () => {
      setOn(false);
      setInterim('');
    };
    rec.current = r;
    setNote(null);
    setOn(true);
    r.start();
  }

  async function read() {
    rec.current?.stop();
    setBusy(true);
    try {
      const r = await api<{ fields: DraftFields; message?: string }>('/api/drafts/parse', { body: { text, smart: ai && smart } });
      if (r.message) toast(r.message, 'info');
      onDone(r.fields, text);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card space-y-4 p-5 sm:p-6">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4" /> Back</button>
      <h2 className="text-xl font-bold">Speak the agreement details</h2>
      <p className="text-sm text-slate-600">For example: “Owner name is …, tenant name is …, property address …, rent 25 thousand, deposit 50 thousand, for 11 months.” Do not say Aadhaar or PAN numbers.</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Language">
        {LANGS.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={lang === k} disabled={on} onClick={() => setLang(k)} className={cx('rounded-full border px-4 py-1.5 text-sm font-semibold', lang === k ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700')}>{l}</button>)}
      </div>
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => (on ? rec.current?.stop() : start())} className={cx('grid size-16 place-items-center rounded-full text-white', on ? 'animate-pulse-ring bg-rose-600' : 'bg-brand-600 hover:bg-brand-700')} aria-label={on ? 'Stop listening' : 'Start listening'}>{on ? <Square className="size-6" /> : <Mic className="size-7" />}</button>
        <p className="text-sm text-slate-700" aria-live="polite">{on ? interim || 'Listening…' : 'Tap the microphone and speak.'}</p>
      </div>
      {note && <Notice tone="amber">{note}</Notice>}
      <Textarea label="What you said (you can edit or type here)" rows={6} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} />
      <p className="text-xs text-slate-600">Your browser turns speech into text and may use its maker&apos;s online service for that. We store only the text.</p>
      {ai && <Checkbox checked={smart} onChange={setSmart} label="Use AI to fill the details better" description="The text is sent to Anthropic's Claude AI service." />}
      <Button size="lg" onClick={read} loading={busy} disabled={text.trim().length < 3}>Fill the draft <ArrowRight className="size-4" /></Button>
    </div>
  );
}

/**
 * Create a draft from a paper or by voice, then review it.
 * With `onUse` the reviewed fields go straight to the caller (an ongoing job);
 * otherwise the draft is saved to the person's own list.
 */
export function DraftStudio({ onUse, bookHref, heading = true }: { onUse?: (fields: Record<string, unknown>) => Promise<unknown>; bookHref?: (id: string) => string; heading?: boolean }) {
  const { toast, confirm } = useUi();
  const cfg = useApi<{ draftAi: boolean }>('/api/public/config');
  const list = useApi<SavedDraft[]>('/api/drafts');
  const ai = Boolean(cfg.data?.draftAi);
  const [voice, setVoice] = useState(false);
  const [aiOk, setAiOk] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [edit, setEdit] = useState<{ id: string; form: DraftForm; doc: SavedDraft['document'] } | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const open = (d: SavedDraft) => {
    setErrors({});
    setEdit({ id: d.id, form: toForm(d.fields), doc: d.document });
    top.current?.scrollIntoView({ behavior: 'smooth' });
  };

  async function create(data: Record<string, unknown>, file?: File) {
    const fd = new FormData();
    fd.set('data', JSON.stringify(data));
    if (file) fd.set('file', file);
    const r = await api<{ draft: SavedDraft; message?: string }>('/api/drafts', { form: fd });
    if (r.message) toast(r.message, 'info');
    list.reload();
    open(r.draft);
  }

  async function upload(file: File) {
    setBusy(true);
    try {
      await create({ source: 'image', read: ai && aiOk }, file);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function save(then?: 'use') {
    if (!edit) return;
    setBusy(true);
    setErrors({});
    try {
      const fields = fromForm(edit.form);
      await api(`/api/drafts/${edit.id}`, { method: 'PATCH', body: { fields } });
      if (then === 'use') {
        await onUse!(fields);
        setEdit(null);
      } else toast('Draft saved');
      list.reload();
    } catch (e) {
      const ae = e as ApiClientError;
      if (ae.fields) setErrors(Object.fromEntries(Object.entries(ae.fields).map(([k, v]) => [k.split('.').pop()!, v])));
      toast(ae.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove(d: SavedDraft) {
    const r = await confirm({ title: 'Delete this draft?', body: 'The uploaded paper is removed with it.', confirmLabel: 'Delete', danger: true });
    if (!r.ok) return;
    await api(`/api/drafts/${d.id}`, { method: 'DELETE' }).then(() => toast('Draft deleted'), (e: Error) => toast(e.message, 'error'));
    if (edit?.id === d.id) setEdit(null);
    list.reload();
  }

  return (
    <div ref={top} className="scroll-mt-24 space-y-6">
      {heading && !edit && (
        <div className="text-center"><h1 className="text-3xl font-extrabold sm:text-4xl">Create a Draft Agreement</h1><p className="mt-2 text-slate-600">Choose how you want to create the rent agreement draft.</p></div>
      )}

      {edit ? (
        <div className="card space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold">Check the draft</h2>
            {edit.doc && <a href={`/api/documents/${edit.doc.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"><FileText className="size-4" /> {edit.doc.name}</a>}
          </div>
          <Notice>Check every value against the original paper. Anything left empty is filled in at the visit.</Notice>
          <DraftFieldsForm value={edit.form} onChange={(form) => setEdit({ ...edit, form })} errors={errors} />
          <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-4">
            <Button variant="outline" onClick={() => setEdit(null)}>Close</Button>
            {onUse ? <Button onClick={() => save('use')} loading={busy}>Use this draft <ArrowRight className="size-4" /></Button> : <Button onClick={() => save()} loading={busy}>Save draft</Button>}
            {!onUse && bookHref && <LinkButton href={bookHref(edit.id)} variant="accent">Book Appointment with this draft</LinkButton>}
          </div>
          {!onUse && bookHref && <p className="text-xs text-slate-600">Save your changes before booking.</p>}
        </div>
      ) : voice ? (
        <VoiceInput
          ai={ai}
          onBack={() => setVoice(false)}
          onDone={(fields, transcript) => {
            setVoice(false);
            create({ source: 'voice', fields, transcript }).catch((e: Error) => toast(e.message, 'error'));
          }}
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          <OptionCard icon={<FileUp className="size-9" />} title="Create Draft from Image" body="Upload an image or PDF of a rent agreement, ID proof, or any other document." tags={<><Badge tone="slate"><ImageIcon className="size-3.5" /> Image (JPG, PNG)</Badge><Badge tone="slate"><FileText className="size-3.5" /> PDF</Badge></>}>
            {ai ? <div className="mb-3 text-left"><Checkbox checked={aiOk} onChange={setAiOk} label="Read the details automatically" description="The file is sent to Anthropic's Claude AI service to read it." /></div> : cfg.data && <p className="mb-3 text-xs text-slate-600">The file is saved with your draft; you type the details from it.</p>}
            <label className={cx('flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent-400 px-5 font-bold text-navy-950 hover:bg-accent-300', busy && 'pointer-events-none opacity-60')}>
              {busy ? 'Reading the file…' : <>Upload Image / PDF <ArrowRight className="size-5" /></>}
              <input type="file" className="sr-only" disabled={busy} accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) void upload(x); }} />
            </label>
          </OptionCard>
          <OptionCard icon={<Mic className="size-9" />} title="Create Draft from Voice" body="Speak the agreement details such as property, owner, tenant, rent, deposit and duration. Marathi, Hindi and English work.">
            <button type="button" onClick={() => setVoice(true)} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent-400 px-5 font-bold text-navy-950 hover:bg-accent-300">Start Voice Input <ArrowRight className="size-5" /></button>
          </OptionCard>
        </div>
      )}

      {Boolean(list.data?.length) && !edit && (
        <div className="card p-5">
          <h2 className="mb-2 font-bold">Your drafts</h2>
          <ul className="divide-y divide-slate-100">
            {list.data!.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">{d.source === 'voice' ? <Mic className="size-5" /> : <FileText className="size-5" />}</span>
                <div className="min-w-0 flex-1"><p className="truncate font-semibold text-slate-900">{[d.fields.ownerName, d.fields.tenantName].filter(Boolean).join(' – ') || d.document?.name || 'Untitled draft'}</p><p className="text-sm text-slate-600">{date(d.createdAt, true)}</p></div>
                {d.enquiryId ? <Badge tone="green">Booked</Badge> : <><Button size="sm" variant="outline" onClick={() => open(d)}>{onUse ? 'View & use' : 'Open'}</Button><button type="button" onClick={() => remove(d)} className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete draft"><Trash2 className="size-4" /></button></>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
