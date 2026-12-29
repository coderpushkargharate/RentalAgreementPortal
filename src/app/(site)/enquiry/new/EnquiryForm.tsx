'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Building2, CalendarDays, Check, FileUp, Home, MapPin, Paperclip, Trash2, Users } from 'lucide-react';
import { api, ApiClientError, uuid } from '@/lib/client/api';
import { PROPERTY_TYPES, PROPERTY_TYPE_LABELS, VISIT_SLOTS, VISIT_SLOT_LABELS, VISIT_TYPES, VISIT_TYPE_LABELS, type VisitType, DOCUMENT_KIND_LABELS, type DocumentKind } from '@/lib/constants';
import { inr } from '@/lib/format';
import { LocationPicker, type LocationSource } from '@/components/maps/LocationPicker';
import { AgentPicker } from '@/components/enquiry/AgentPicker';
import { LoginForm, RegisterForm } from '@/components/auth/AuthForms';
import { Button, Card, Checkbox, Input, Notice, Select, Textarea, cx, PageSkeleton, useUi } from '@/components/ui';

type Me = { id: string; role: string; name: string; mobile: string; email?: string } | null;
type Config = { pricing: { code: string; name: string; description?: string; price: number; priceNote?: string }[]; maps: { browserKeyConfigured: boolean; serverConfigured: boolean } };

const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const addDays = (n: number) => new Date(Date.now() + 5.5 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);

const STEPS = [
  { key: 'property', label: 'Property', icon: MapPin },
  { key: 'parties', label: 'Agreement', icon: Users },
  { key: 'visit', label: 'Services & visit', icon: CalendarDays },
  { key: 'review', label: 'Review', icon: Check },
] as const;

const UPLOAD_KINDS: DocumentKind[] = ['owner_id_proof', 'tenant_id_proof', 'property_proof', 'other'];

/** `staff` = an admin booking on behalf of a customer. */
export function EnquiryForm({ staff = false }: { staff?: boolean }) {
  const router = useRouter();
  const { confirm, toast } = useUi();
  const [customerMobile, setCustomerMobile] = useState('');
  const [me, setMe] = useState<Me | undefined>(undefined);
  const [config, setConfig] = useState<Config | null>(null);
  const [step, setStep] = useState(0);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('register');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const idem = useRef(uuid());

  const [loc, setLoc] = useState<{ lat: number; lng: number; source: LocationSource } | null>(null);
  const [f, setF] = useState({
    customerName: '',
    customerEmail: '',
    customerRole: 'tenant' as 'owner' | 'tenant' | 'agent_of_party',
    address: '',
    area: '',
    city: '',
    pinCode: '',
    type: '1bhk' as (typeof PROPERTY_TYPES)[number],
    ownerName: '',
    ownerMobile: '',
    ownerAddress: '',
    tenantName: '',
    tenantMobile: '',
    tenantAddress: '',
    durationMonths: '11',
    monthlyRent: '',
    securityDeposit: '',
    startDate: addDays(7),
    services: [] as string[],
    visitType: 'my_agreement' as VisitType,
    visitDate: addDays(1),
    visitSlot: 'morning' as (typeof VISIT_SLOTS)[number],
    instructions: '',
  });
  const [agent, setAgent] = useState<{ id: string; name: string } | null>(null);
  const [files, setFiles] = useState<{ file: File; kind: DocumentKind }[]>([]);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  const loadMe = () =>
    api<Me>('/api/auth/me')
      .then((m) => {
        setMe(m);
        if (m?.role === 'customer')
          setF((x) => ({
            ...x,
            customerName: x.customerName || m.name,
            customerEmail: x.customerEmail || m.email || '',
            // Default role is tenant: pre-fill the tenant side with the customer's own details.
            ...(x.customerRole === 'tenant' && !x.tenantName ? { tenantName: m.name, tenantMobile: m.mobile } : {}),
          }));
      })
      .catch(() => setMe(null));

  useEffect(() => {
    void loadMe();
    api<Config>('/api/public/config').then(setConfig).catch(() => setConfig({ pricing: [], maps: { browserKeyConfigured: false, serverConfigured: false } }));
  }, []);

  // Pre-fill the customer's own side (owner or tenant) when it is still empty.
  function chooseRole(role: typeof f.customerRole) {
    const patch: Partial<typeof f> = { customerRole: role };
    const own = staff ? customerMobile : me?.mobile;
    if (own && role === 'tenant' && !f.tenantName) Object.assign(patch, { tenantName: f.customerName, tenantMobile: own });
    if (own && role === 'owner' && !f.ownerName) Object.assign(patch, { ownerName: f.customerName, ownerMobile: own });
    set(patch);
  }

  const total = useMemo(() => (config?.pricing || []).filter((p) => f.services.includes(p.code)).reduce((s, p) => s + p.price, 0), [config, f.services]);

  function validate(s: number): Record<string, string> {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (!loc) e.location = 'Pick the property location (search, GPS or tap the map).';
      if (f.address.trim().length < 5) e.address = 'Enter the full property address';
      if (f.city.trim().length < 2) e.city = 'Enter the city';
      if (!/^[1-9]\d{5}$/.test(f.pinCode.trim())) e.pinCode = 'Enter a valid 6-digit PIN code';
    }
    if (s === 1) {
      if (f.customerName.trim().length < 2) e.customerName = staff ? "Enter the customer's name" : 'Enter your name';
      if (staff && !/^(\+?91)?[6-9]\d{9}$/.test(customerMobile.replace(/[\s-]/g, ''))) e.customerMobile = 'Enter a valid 10-digit mobile';
      if (!f.monthlyRent || Number(f.monthlyRent) < 0) e.monthlyRent = 'Enter the monthly rent';
      if (f.securityDeposit === '' || Number(f.securityDeposit) < 0) e.securityDeposit = 'Enter the security deposit (0 if none)';
      const d = Number(f.durationMonths);
      if (!Number.isInteger(d) || d < 1 || d > 60) e.durationMonths = 'Between 1 and 60 months';
      if (!f.startDate) e.startDate = 'Choose a start date';
      for (const k of ['ownerMobile', 'tenantMobile'] as const) if (f[k] && !/^(\+?91)?[6-9]\d{9}$/.test(f[k].replace(/[\s-]/g, ''))) e[k] = 'Enter a valid 10-digit mobile';
    }
    if (s === 2) {
      if (!f.visitDate || f.visitDate < today()) e.visitDate = 'Choose today or a later date';
    }
    return e;
  }

  function next() {
    const e = validate(step);
    setErrors(e);
    if (Object.keys(e).length) {
      document.querySelector('[aria-invalid="true"], [role="alert"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function submit() {
    for (let s = 0; s < 3; s++) {
      const e = validate(s);
      if (Object.keys(e).length) {
        setErrors(e);
        setStep(s);
        return;
      }
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const body = {
        idempotencyKey: idem.current,
        customerName: f.customerName,
        customerEmail: f.customerEmail || undefined,
        customerRole: f.customerRole,
        property: { address: f.address, area: f.area, city: f.city, pinCode: f.pinCode.trim(), type: f.type, lat: loc!.lat, lng: loc!.lng, locationSource: loc!.source },
        owner: { name: f.ownerName, mobile: f.ownerMobile || undefined, address: f.ownerAddress },
        tenant: { name: f.tenantName, mobile: f.tenantMobile || undefined, address: f.tenantAddress },
        terms: { durationMonths: Number(f.durationMonths), monthlyRent: Number(f.monthlyRent), securityDeposit: Number(f.securityDeposit), startDate: f.startDate },
        requiredServices: f.services,
        visitType: f.visitType,
        preferredVisit: { date: f.visitDate, slot: f.visitSlot },
        instructions: f.instructions,
        preferredAgentId: agent?.id,
      };
      const r = await api<{ id: string; enquiryId: string; newCustomer?: { mobile: string; password: string } | null }>(staff ? '/api/admin/bookings' : '/api/enquiries', { body: staff ? { ...body, customerMobile } : body });
      // Attach documents (each upload is independent; failures are reported on the tracking page).
      let failed = 0;
      for (const x of files) {
        const fd = new FormData();
        fd.set('kind', x.kind);
        fd.set('file', x.file);
        await api(`/api/enquiries/${r.id}/documents`, { form: fd }).catch(() => failed++);
      }
      if (staff) {
        if (failed) toast(`${failed} file(s) could not be uploaded. Add them from the booking page.`, 'error');
        if (r.newCustomer) await confirm({ title: `${r.enquiryId} booked`, body: <>A customer login was created. Share it with the customer now; the password is not shown again.<br /><br />Mobile: <strong>{r.newCustomer.mobile}</strong><br />Temporary password: <strong>{r.newCustomer.password}</strong></>, confirmLabel: 'Open booking' });
        router.push(`/admin/enquiries/${r.id}`);
        return;
      }
      router.push(`/account/enquiries/${r.id}?new=1${failed ? `&uploadFailed=${failed}` : ''}`);
    } catch (e) {
      const ae = e as ApiClientError;
      setSubmitError(ae.message);
      if (ae.fields) {
        const mapped: Record<string, string> = {};
        for (const [k, v] of Object.entries(ae.fields)) mapped[k.split('.').pop()!] = v;
        setErrors(mapped);
      }
      setSubmitting(false);
    }
  }

  if (me === undefined || !config) return <PageSkeleton />;

  if (!staff && (!me || me.role !== 'customer')) {
    return (
      <div className="mx-auto max-w-xl">
        <Card>
          <h2 className="text-xl font-bold">First, your account</h2>
          <p className="mt-1 mb-5 text-sm text-slate-500">You&apos;ll use it to track the agent&apos;s visit and download your agreement.</p>
          {me && me.role !== 'customer' && <Notice tone="amber" className="mb-4">You are signed in as {me.role === 'agent' ? 'an agent' : 'an admin'}. Please sign in with a customer account to book.</Notice>}
          <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-semibold" role="tablist">
            {(['register', 'login'] as const).map((t) => (
              <button key={t} role="tab" aria-selected={authTab === t} onClick={() => setAuthTab(t)} className={cx('rounded-lg py-2 transition', authTab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500')}>
                {t === 'register' ? 'New customer' : 'I have an account'}
              </button>
            ))}
          </div>
          {authTab === 'register' ? <RegisterForm compact onSuccess={loadMe} /> : <LoginForm portal="customer" onSuccess={loadMe} />}
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      {/* Stepper */}
      <ol className="mb-6 grid grid-cols-4 gap-2" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s.key}>
            <button
              type="button"
              onClick={() => i < step && setStep(i)}
              disabled={i > step}
              className={cx('flex w-full flex-col items-center gap-1.5 text-center text-xs font-semibold sm:flex-row sm:text-left sm:text-sm', i <= step ? 'text-brand-700' : 'text-slate-400')}
              aria-current={i === step ? 'step' : undefined}
            >
              <span className={cx('grid size-8 shrink-0 place-items-center rounded-full ring-2', i < step ? 'bg-brand-600 text-white ring-brand-600' : i === step ? 'bg-white ring-brand-600' : 'bg-white ring-slate-200')}>
                {i < step ? <Check className="size-4" /> : <s.icon className="size-4" />}
              </span>
              <span className="truncate">{s.label}</span>
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <Card title="Where is the property?">
          <div className="space-y-5">
            <LocationPicker
              value={loc}
              onChange={(v) => {
                setLoc(v);
                setAgent(null); // the list depends on the location
              }}
              error={errors.location}
              onResolved={(a) =>
                setF((x) => ({
                  ...x,
                  address: x.address || a.formattedAddress || '',
                  area: a.area || x.area,
                  city: a.city || x.city,
                  pinCode: a.pinCode || x.pinCode,
                }))
              }
            />
            <Textarea label="Full property address" required placeholder="Flat / house no., building, street" value={f.address} onChange={(e) => set({ address: e.target.value })} error={errors.address} rows={2} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Input label="Area / locality" value={f.area} onChange={(e) => set({ area: e.target.value })} />
              <Input label="City" required value={f.city} onChange={(e) => set({ city: e.target.value })} error={errors.city} />
              <Input label="PIN code" required inputMode="numeric" maxLength={6} value={f.pinCode} onChange={(e) => set({ pinCode: e.target.value.replace(/\D/g, '') })} error={errors.pinCode} />
            </div>
            <div>
              <p className="label">Property type</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Property type">
                {PROPERTY_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={f.type === t}
                    onClick={() => set({ type: t })}
                    className={cx('inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition', f.type === t ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400')}
                  >
                    {t === 'room' ? <Home className="size-4" /> : <Building2 className="size-4" />}
                    {PROPERTY_TYPE_LABELS[t]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      {step === 1 && (
        <div className="space-y-5">
          <Card title={staff ? 'Customer details' : 'Your details'}>
            <div className="grid gap-4 sm:grid-cols-2">
              {staff && <Input label="Customer mobile" required type="tel" inputMode="numeric" value={customerMobile} onChange={(e) => setCustomerMobile(e.target.value)} error={errors.customerMobile} hint="Used to find or create the customer's account" className="sm:col-span-2" />}
              <Input label={staff ? 'Customer name' : 'Your name'} required value={f.customerName} onChange={(e) => set({ customerName: e.target.value })} error={errors.customerName} />
              <Input label="Email (for the agreement copy)" type="email" value={f.customerEmail} onChange={(e) => set({ customerEmail: e.target.value })} error={errors.customerEmail} />
              <Select label={staff ? 'Customer is the' : 'You are the'} value={f.customerRole} onChange={(e) => chooseRole(e.target.value as typeof f.customerRole)} className="sm:col-span-2">
                <option value="tenant">Tenant (licensee)</option>
                <option value="owner">Owner (licensor)</option>
                <option value="agent_of_party">Booking for someone else</option>
              </Select>
            </div>
          </Card>
          <div className="grid gap-5 md:grid-cols-2">
            <Card title="Owner (Licensor)">
              <div className="space-y-4">
                <Input label="Name" value={f.ownerName} onChange={(e) => set({ ownerName: e.target.value })} />
                <Input label="Mobile" type="tel" inputMode="numeric" value={f.ownerMobile} onChange={(e) => set({ ownerMobile: e.target.value })} error={errors.ownerMobile} />
                <Textarea label="Address" rows={2} value={f.ownerAddress} onChange={(e) => set({ ownerAddress: e.target.value })} />
              </div>
            </Card>
            <Card title="Tenant (Licensee)">
              <div className="space-y-4">
                <Input label="Name" value={f.tenantName} onChange={(e) => set({ tenantName: e.target.value })} />
                <Input label="Mobile" type="tel" inputMode="numeric" value={f.tenantMobile} onChange={(e) => set({ tenantMobile: e.target.value })} error={errors.tenantMobile} />
                <Textarea label="Permanent address" rows={2} value={f.tenantAddress} onChange={(e) => set({ tenantAddress: e.target.value })} />
              </div>
            </Card>
          </div>
          <Card title="Agreement terms">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Monthly rent (₹)" required type="number" min={0} inputMode="numeric" value={f.monthlyRent} onChange={(e) => set({ monthlyRent: e.target.value })} error={errors.monthlyRent} />
              <Input label="Security deposit (₹)" required type="number" min={0} inputMode="numeric" value={f.securityDeposit} onChange={(e) => set({ securityDeposit: e.target.value })} error={errors.securityDeposit} />
              <Select label="Duration" value={f.durationMonths} onChange={(e) => set({ durationMonths: e.target.value })} error={errors.durationMonths} hint="11 months is the most common term">
                {[11, 12, 24, 36, 48, 60, 6, 3].map((m) => (
                  <option key={m} value={m}>
                    {m} months
                  </option>
                ))}
              </Select>
              <Input label="Agreement start date" required type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} error={errors.startDate} />
            </div>
          </Card>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-5">
          <Card title="Services required">
            {config.pricing.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {config.pricing.map((p) => (
                  <Checkbox
                    key={p.code}
                    checked={f.services.includes(p.code)}
                    onChange={(v) => set({ services: v ? [...f.services, p.code] : f.services.filter((c) => c !== p.code) })}
                    label={
                      <span className="flex justify-between gap-2">
                        <span>{p.name}</span>
                        <span className="font-semibold">{inr(p.price)}</span>
                      </span>
                    }
                    description={[p.description, p.priceNote].filter(Boolean).join(' · ')}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">The agent will confirm the services and charges during the visit.</p>
            )}
          </Card>
          <Card title="Preferred visit">
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Visit type" value={f.visitType} onChange={(e) => set({ visitType: e.target.value as VisitType })}>
                {VISIT_TYPES.map((v) => <option key={v} value={v}>{VISIT_TYPE_LABELS[v]}</option>)}
              </Select>
              <Input label="Date" required type="date" min={today()} value={f.visitDate} onChange={(e) => set({ visitDate: e.target.value })} error={errors.visitDate} />
              <Select label="Time slot" value={f.visitSlot} onChange={(e) => set({ visitSlot: e.target.value as typeof f.visitSlot })}>
                {VISIT_SLOTS.map((s) => (
                  <option key={s} value={s}>
                    {VISIT_SLOT_LABELS[s]}
                  </option>
                ))}
              </Select>
              <Textarea className="sm:col-span-2" label="Additional instructions" placeholder="Landmark, parking, gate code, when to call…" value={f.instructions} onChange={(e) => set({ instructions: e.target.value })} maxLength={2000} />
            </div>
          </Card>
          {loc && (
            <Card title={staff ? 'Agent' : 'Choose your agent'}>
              <AgentPicker allowAuto place={{ lat: loc.lat, lng: loc.lng, pinCode: f.pinCode, area: f.area, city: f.city }} value={agent?.id || null} onChange={(id, name) => setAgent(id ? { id, name: name || '' } : null)} />
              <p className="mt-3 text-xs text-slate-500">The agent you choose is asked first and sees your name, mobile number and address. If they cannot come, another nearby agent is found.</p>
            </Card>
          )}
          <Card title="Documents (optional)">
            <p className="mb-3 text-sm text-slate-500">Attach ID proofs or property papers now, or later from your enquiry page. PDF, JPG, PNG or WEBP up to 10 MB each. Only the agent who accepts your enquiry can see them.</p>
            <div className="space-y-2">
              {files.map((x, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-2.5">
                  <Paperclip className="size-4 shrink-0 text-slate-400" />
                  <span className="min-w-0 flex-1 truncate text-sm">{x.file.name}</span>
                  <select className="input w-auto py-1.5 text-sm" value={x.kind} onChange={(e) => setFiles(files.map((y, j) => (j === i ? { ...y, kind: e.target.value as DocumentKind } : y)))} aria-label="Document type">
                    {UPLOAD_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {DOCUMENT_KIND_LABELS[k]}
                      </option>
                    ))}
                  </select>
                  <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove file">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-4 text-sm font-medium text-slate-600 hover:border-brand-400 hover:text-brand-700">
                <FileUp className="size-4" /> Add files
                <input
                  type="file"
                  className="sr-only"
                  multiple
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const all = Array.from(e.target.files || []);
                    const list = all.filter((x) => x.size <= 10 * 1024 * 1024);
                    if (list.length < all.length) toast(`${all.length - list.length} file(s) are larger than 10 MB and were not added.`, 'error');
                    if (files.length + list.length > 8) toast('You can attach up to 8 files here. Add the rest from the booking page.', 'error');
                    setFiles([...files, ...list.map((file) => ({ file, kind: 'other' as DocumentKind }))].slice(0, 8));
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </Card>
        </div>
      )}

      {step === 3 && (
        <Card title="Review and submit">
          <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
            <Row k="Property" v={`${PROPERTY_TYPE_LABELS[f.type]} · ${f.address}`} />
            <Row k="Locality" v={`${f.area ? `${f.area}, ` : ''}${f.city} – ${f.pinCode}`} />
            <Row k="Owner" v={[f.ownerName, f.ownerMobile].filter(Boolean).join(' · ') || 'To be confirmed'} />
            <Row k="Tenant" v={[f.tenantName, f.tenantMobile].filter(Boolean).join(' · ') || 'To be confirmed'} />
            <Row k="Rent / deposit" v={`${inr(Number(f.monthlyRent))} / month · ${inr(Number(f.securityDeposit))} deposit`} />
            <Row k="Term" v={`${f.durationMonths} months from ${f.startDate}`} />
            <Row k="Visit" v={`${f.visitDate} · ${VISIT_SLOT_LABELS[f.visitSlot]}`} />
            <Row k="Agent" v={agent?.name || 'Nearest available agent'} />
            <Row k="Documents" v={files.length ? `${files.length} file(s) to upload` : 'None now'} />
          </dl>
          <div className="mt-5 flex items-center justify-between rounded-xl bg-brand-50 px-4 py-3">
            <span className="text-sm font-medium text-brand-900">Service charges</span>
            <span className="font-display text-xl font-bold text-brand-900">{f.services.length ? inr(total) : 'Confirmed at visit'}</span>
          </div>
          <p className="mt-3 text-xs text-slate-500">Government stamp duty / registration fees are separate and depend on your state. The document prepared is a draft for both parties to review and sign; it is not registered unless the status says so.</p>
          {submitError && <Notice tone="red" className="mt-4">{submitError}</Notice>}
        </Card>
      )}

      <div className="sticky bottom-0 z-10 mt-6 flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/95 py-4 backdrop-blur">
        <Button variant="outline" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || submitting}>
          <ArrowLeft className="size-4" /> Back
        </Button>
        {step < STEPS.length - 1 ? (
          <Button onClick={next}>
            Continue <ArrowRight className="size-4" />
          </Button>
        ) : (
          <Button variant="accent" size="lg" onClick={submit} loading={submitting}>
            {staff ? 'Create booking' : 'Submit enquiry'}
          </Button>
        )}
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">{k}</dt>
      <dd className="mt-0.5 break-words text-slate-900">{v}</dd>
    </div>
  );
}
