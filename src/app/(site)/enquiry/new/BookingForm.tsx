'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, Calculator, CalendarDays, Crosshair, FileText, House, MapPin, UserRound } from 'lucide-react';
import { api, ApiClientError, uuid } from '@/lib/client/api';
import { PROPERTY_TYPES, PROPERTY_TYPE_LABELS, VISIT_SLOTS, VISIT_SLOT_LABELS, VISIT_TYPES, VISIT_TYPE_LABELS, type VisitType } from '@/lib/constants';
import type { DraftFields } from '@/lib/drafts/fields';
import { inr } from '@/lib/format';
import { getCurrentPosition, geoErrorMessage, LocationPicker, type LocationSource } from '@/components/maps/LocationPicker';
import { LoginForm, RegisterForm } from '@/components/auth/AuthForms';
import { Button, Checkbox, Input, Modal, Notice, PageSkeleton, Select, cx } from '@/components/ui';

type Me = { id: string; role: string; name: string; mobile: string; email?: string } | null;
type Price = { code: string; name: string; description?: string; price: number; mrp?: number; priceNote?: string };
type Config = { pricing: Price[]; areas: string[] };
type Resolved = { formattedAddress?: string; area?: string; city?: string; pinCode?: string };

const day = (n: number) => new Date(Date.now() + 5.5 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);
const MOBILE = /^(\+?91)?[6-9]\d{9}$/;
const cleanMobile = (v: string) => v.replace(/[\s-]/g, '');
const cap = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

function Section({ icon, title, hint, tinted, children }: { icon: ReactNode; title: string; hint: string; tinted?: boolean; children: ReactNode }) {
  return (
    <section className={cx('rounded-2xl px-4 py-5 sm:px-6', tinted ? 'bg-brand-50' : 'border-b border-slate-100 last:border-0')}>
      <div className="mb-4 flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-600">{icon}</span>
        <div>
          <h2 className="text-lg font-bold">{title}</h2>
          <p className="text-sm text-slate-600">{hint}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

/** One-page booking for customers. Guests sign in or register in a dialog on the last step. */
export function BookingForm() {
  const router = useRouter();
  const draftId = useSearchParams().get('draft');
  const [me, setMe] = useState<Me | undefined>(undefined);
  const [config, setConfig] = useState<Config | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [gps, setGps] = useState<{ busy: boolean; msg?: string }>({ busy: false });
  const [auth, setAuth] = useState<'register' | 'login' | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const idem = useRef(uuid());
  const [loc, setLoc] = useState<{ lat: number; lng: number; source: LocationSource } | null>(null);
  const [f, setF] = useState(() => ({
    role: 'tenant' as 'tenant' | 'owner',
    name: '',
    mobile: '',
    otherName: '',
    otherMobile: '',
    address: '',
    area: '',
    city: '',
    pinCode: '',
    type: '1bhk' as (typeof PROPERTY_TYPES)[number],
    rent: '',
    deposit: '',
    months: '',
    startDate: day(7),
    visitDate: day(1),
    slot: 'morning' as (typeof VISIT_SLOTS)[number],
    visitType: 'my_agreement' as VisitType,
    services: [] as string[],
  }));
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  const loadMe = useCallback(async () => {
    const m = await api<Me>('/api/auth/me').catch(() => null);
    setMe(m);
    if (m?.role === 'customer') setF((x) => ({ ...x, name: x.name || m.name, mobile: m.mobile }));
    return m;
  }, []);

  useEffect(() => {
    api<Me>('/api/auth/me')
      .catch(() => null)
      .then((m) => {
        setMe(m);
        if (m?.role === 'customer') setF((x) => ({ ...x, name: x.name || m.name, mobile: m.mobile }));
      });
    api<Config>('/api/public/config')
      .then((c) => {
        setConfig(c);
        // The main service is chosen to start with; it can be changed below.
        setF((x) => ({ ...x, services: x.services.length ? x.services : c.pricing.slice(0, 1).map((p) => p.code) }));
      })
      .catch(() => setConfig({ pricing: [], areas: [] }));
  }, []);

  useEffect(() => {
    if (!draftId) return;
    api<{ id: string; fields: DraftFields; enquiryId: string | null }>(`/api/drafts/${encodeURIComponent(draftId)}`)
      .then((d) => {
        if (d.enquiryId) return setProblem('That draft is already part of a booking.');
        const v = d.fields;
        setDraft(d.id);
        setF((x) => ({
          ...x,
          otherName: v.ownerName || x.otherName,
          otherMobile: v.ownerMobile || x.otherMobile,
          address: v.propertyAddress || x.address,
          area: v.area || x.area,
          city: v.city || x.city,
          pinCode: v.pinCode || x.pinCode,
          rent: v.monthlyRent != null ? String(v.monthlyRent) : x.rent,
          deposit: v.securityDeposit != null ? String(v.securityDeposit) : x.deposit,
          months: v.durationMonths ? String(v.durationMonths) : x.months,
          startDate: v.startDate || x.startDate,
        }));
      })
      .catch((e: Error) => setProblem(e.message));
  }, [draftId]);

  if (me === undefined || !config) return <PageSkeleton />;

  const chosen = config.pricing.filter((p) => f.services.includes(p.code));
  const total = chosen.reduce((s, p) => s + p.price, 0);
  const mrp = chosen.reduce((s, p) => s + Math.max(p.mrp || 0, p.price), 0);
  const signedIn = me?.role === 'customer';
  const other = f.role === 'tenant' ? 'Owner' : 'Tenant';

  const resolved = (a: Resolved) => setF((x) => ({ ...x, address: x.address || a.formattedAddress || '', area: a.area || x.area, city: a.city || x.city, pinCode: a.pinCode || x.pinCode }));

  async function locate() {
    setGps({ busy: true });
    try {
      const p = await getCurrentPosition();
      setLoc({ lat: p.lat, lng: p.lng, source: 'gps' });
      setErrors((e) => ({ ...e, location: '' }));
      setMapOpen(true);
      setGps({ busy: false, msg: 'Location found. Check the pin on the map and drag it to the exact building if needed.' });
      const a = await api<Resolved | null>(`/api/maps/reverse?lat=${p.lat}&lng=${p.lng}`).catch(() => null);
      if (a) resolved(a);
    } catch (e) {
      setMapOpen(true);
      setGps({ busy: false, msg: geoErrorMessage(e as GeolocationPositionError) });
    }
  }

  function validate() {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 2) e.name = 'Enter your full name';
    if (!MOBILE.test(cleanMobile(f.mobile))) e.mobile = 'Enter a valid 10-digit mobile';
    if (f.otherName.trim().length < 2) e.otherName = `Enter the ${other.toLowerCase()}'s name`;
    if (!MOBILE.test(cleanMobile(f.otherMobile))) e.otherMobile = 'Enter a valid 10-digit mobile';
    if (f.address.trim().length < 5) e.address = 'Enter the complete property address';
    if (f.area.trim().length < 2) e.area = 'Select or type the area';
    if (f.city.trim().length < 2) e.city = 'Enter the city';
    if (!/^[1-9]\d{5}$/.test(f.pinCode)) e.pinCode = 'Enter a valid 6-digit PIN code';
    if (!loc) e.location = 'Set the location: use your current location, search, or tap the map. It is needed to find executives near you.';
    if (f.rent === '' || Number(f.rent) <= 0) e.rent = 'Enter the monthly rent';
    if (f.deposit === '' || Number(f.deposit) < 0) e.deposit = 'Enter the deposit (0 if none)';
    if (!f.months) e.months = 'Select the duration';
    if (!f.startDate) e.startDate = 'Choose a start date';
    if (!f.visitDate || f.visitDate < day(0)) e.visitDate = 'Choose today or a later date';
    return e;
  }

  async function book() {
    const e = validate();
    setErrors(e);
    setProblem(null);
    if (e.location) setMapOpen(true);
    if (Object.keys(e).length) {
      setTimeout(() => document.querySelector('[aria-invalid="true"], [role="alert"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }
    if (!signedIn) return setAuth('register');
    await send();
  }

  async function send() {
    setBusy(true);
    const mine = { name: f.name, mobile: f.mobile };
    const theirs = { name: f.otherName, mobile: f.otherMobile };
    try {
      const r = await api<{ id: string }>('/api/enquiries', {
        body: {
          idempotencyKey: idem.current,
          customerName: f.name,
          customerRole: f.role,
          property: { address: f.address, area: f.area, city: f.city, pinCode: f.pinCode, type: f.type, lat: loc!.lat, lng: loc!.lng, locationSource: loc!.source },
          owner: f.role === 'owner' ? mine : theirs,
          tenant: f.role === 'owner' ? theirs : mine,
          terms: { durationMonths: Number(f.months), monthlyRent: Number(f.rent), securityDeposit: Number(f.deposit), startDate: f.startDate },
          requiredServices: f.services,
          preferredVisit: { date: f.visitDate, slot: f.slot },
          visitType: f.visitType,
          draftId: draft || undefined,
        },
      });
      router.push(`/account/enquiries/${r.id}?new=1`);
    } catch (err) {
      const ae = err as ApiClientError;
      setProblem(ae.message);
      const names: Record<string, string> = { customerName: 'name', monthlyRent: 'rent', securityDeposit: 'deposit', durationMonths: 'months', date: 'visitDate' };
      if (ae.fields) setErrors(Object.fromEntries(Object.entries(ae.fields).map(([k, v]) => [names[k.split('.').pop()!] || k.split('.').pop()!, v])));
      setBusy(false);
    }
  }

  async function afterAuth() {
    const m = await loadMe();
    if (m?.role !== 'customer') return;
    setAuth(null);
    await send();
  }

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/" className="inline-flex items-center gap-2 font-semibold text-brand-600 hover:underline"><ArrowLeft className="size-5" /> Back</Link>
      <div className="mt-2 mb-6 text-center">
        <h1 className="flex items-center justify-center gap-3 text-3xl font-extrabold sm:text-4xl"><CalendarDays className="size-9 text-brand-600" /> Book New Agreement</h1>
        <p className="mt-1 text-slate-600">Book an appointment for a registered rent agreement.</p>
      </div>
      {me && me.role !== 'customer' && <Notice tone="amber" className="mb-4">You are signed in as {me.role === 'agent' ? 'an executive' : 'an admin'}. Booking here needs a customer account.</Notice>}
      {draft && <Notice tone="green" className="mb-4">Your draft is attached. Check the details below; you can change anything.</Notice>}

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void book();
        }}
        className="card space-y-2 p-3 sm:p-5"
      >
        <Section icon={<UserRound className="size-6" />} title="Your Details" hint="Enter your basic details to book the appointment.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Full Name" required autoComplete="name" placeholder="Enter full name" value={f.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} />
            <Input label="Mobile Number" required type="tel" inputMode="numeric" autoComplete="tel" placeholder="Enter mobile number" value={f.mobile} disabled={signedIn} hint={signedIn ? 'Your account number' : undefined} onChange={(e) => set({ mobile: e.target.value })} error={errors.mobile} />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm" role="radiogroup" aria-label="You are the">
            <span className="font-medium text-slate-700">You are the</span>
            {(['tenant', 'owner'] as const).map((r) => (
              <button key={r} type="button" role="radio" aria-checked={f.role === r} onClick={() => set({ role: r })} className={cx('rounded-full border px-4 py-1.5 font-semibold', f.role === r ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700')}>
                {r === 'tenant' ? 'Tenant' : 'Owner'}
              </button>
            ))}
          </div>
        </Section>

        <Section tinted icon={f.role === 'tenant' ? <House className="size-6" /> : <UserRound className="size-6" />} title={`${other} Details`} hint={f.role === 'tenant' ? "Enter the property owner's contact details." : "Enter the tenant's contact details."}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label={`${other} Name`} required placeholder={`Enter ${other.toLowerCase()} name`} value={f.otherName} onChange={(e) => set({ otherName: e.target.value })} error={errors.otherName} />
            <Input label={`${other} Mobile Number`} required type="tel" inputMode="numeric" placeholder={`Enter ${other.toLowerCase()} mobile number`} value={f.otherMobile} onChange={(e) => set({ otherMobile: e.target.value })} error={errors.otherMobile} />
          </div>
        </Section>

        <Section icon={<MapPin className="size-6" />} title="Agreement Location" hint="Enter the address where the agreement has to be done.">
          <Input label="Property Address" required placeholder="Enter complete address (Flat No., Building, Road, Landmark, etc.)" value={f.address} onChange={(e) => set({ address: e.target.value })} error={errors.address} />
          <div className="mt-4 grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <Input label="Area" required list="booking-areas" placeholder="Select or type area" value={f.area} onChange={(e) => set({ area: e.target.value })} error={errors.area} />
            <datalist id="booking-areas">{config.areas.map((a) => <option key={a} value={cap(a)} />)}</datalist>
            <span className="justify-self-center rounded-full bg-slate-100 px-3 py-2 text-sm text-slate-600">or</span>
            <Button type="button" variant="outline" size="lg" className="w-full border-brand-500 bg-brand-50 text-brand-700" onClick={locate} loading={gps.busy}>
              {!gps.busy && <Crosshair className="size-5" />} Use Current Location
            </Button>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Input label="City" required value={f.city} onChange={(e) => set({ city: e.target.value })} error={errors.city} />
            <Input label="PIN Code" required inputMode="numeric" maxLength={6} value={f.pinCode} onChange={(e) => set({ pinCode: e.target.value.replace(/\D/g, '') })} error={errors.pinCode} />
            <Select label="Property Type" value={f.type} onChange={(e) => set({ type: e.target.value as typeof f.type })}>
              {PROPERTY_TYPES.map((t) => <option key={t} value={t}>{PROPERTY_TYPE_LABELS[t]}</option>)}
            </Select>
          </div>
          {gps.msg && <Notice className="mt-4" tone={loc ? 'blue' : 'amber'}>{gps.msg}</Notice>}
          {mapOpen ? (
            <div className="mt-4"><LocationPicker value={loc} onChange={(v) => { setLoc(v); setErrors((e) => ({ ...e, location: '' })); }} onResolved={resolved} error={errors.location || undefined} heightClass="h-64" /></div>
          ) : (
            <button type="button" onClick={() => setMapOpen(true)} className="mt-3 text-sm font-semibold text-brand-700 hover:underline">Set the location on a map instead</button>
          )}
        </Section>

        <Section icon={<FileText className="size-6" />} title="Rent & Agreement Details" hint="Enter rent, deposit and agreement duration.">
          <div className="grid gap-4 sm:grid-cols-3">
            <Input label="Monthly Rent (₹)" required type="number" min={0} inputMode="numeric" placeholder="Enter rent amount" value={f.rent} onChange={(e) => set({ rent: e.target.value })} error={errors.rent} />
            <Input label="Deposit Amount (₹)" required type="number" min={0} inputMode="numeric" placeholder="Enter deposit amount" value={f.deposit} onChange={(e) => set({ deposit: e.target.value })} error={errors.deposit} />
            <Select label="Agreement Duration" required value={f.months} onChange={(e) => set({ months: e.target.value })} error={errors.months}>
              <option value="">Select months (1 – 60)</option>
              {Array.from({ length: 60 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m} month{m > 1 ? 's' : ''}</option>)}
            </Select>
            <Input label="Agreement Start Date" required type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} error={errors.startDate} />
          </div>
        </Section>

        <Section icon={<CalendarDays className="size-6" />} title="Visit Time" hint="When should the executive come?">
          <div className="grid gap-4 sm:grid-cols-3">
            <Input label="Visit Date" required type="date" min={day(0)} value={f.visitDate} onChange={(e) => set({ visitDate: e.target.value })} error={errors.visitDate} />
            <Select label="Time" value={f.slot} onChange={(e) => set({ slot: e.target.value as typeof f.slot })}>
              {VISIT_SLOTS.map((s) => <option key={s} value={s}>{VISIT_SLOT_LABELS[s]}</option>)}
            </Select>
            <Select label="Visit Type" value={f.visitType} onChange={(e) => set({ visitType: e.target.value as VisitType, ...(e.target.value === 'instant' ? { visitDate: day(0) } : {}) })}>
              {VISIT_TYPES.map((v) => <option key={v} value={v}>{VISIT_TYPE_LABELS[v]}</option>)}
            </Select>
          </div>
          {config.pricing.length > 1 && (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {config.pricing.map((p) => (
                <Checkbox key={p.code} checked={f.services.includes(p.code)} onChange={(v) => set({ services: v ? [...f.services, p.code] : f.services.filter((c) => c !== p.code) })} label={<span className="flex justify-between gap-2"><span>{p.name}</span><span className="font-semibold">{inr(p.price)}</span></span>} description={[p.description, p.priceNote].filter(Boolean).join(' · ')} />
              ))}
            </div>
          )}
        </Section>

        <div className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-2xl border border-brand-200 bg-brand-50/60 p-4 sm:p-5">
          <div className="flex min-w-56 flex-1 items-center gap-3">
            <Calculator className="size-9 shrink-0 text-brand-600" />
            <div><p className="font-bold text-slate-900">Agreement Charges Calculation</p><p className="text-sm text-slate-600">Based on your selected details</p></div>
          </div>
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <div><dt className="text-slate-600">Rent</dt><dd className="font-bold text-slate-900">{f.rent ? `${inr(Number(f.rent))} / month` : '—'}</dd></div>
            <div><dt className="text-slate-600">Deposit</dt><dd className="font-bold text-slate-900">{f.deposit ? inr(Number(f.deposit)) : '—'}</dd></div>
            <div><dt className="text-slate-600">Duration</dt><dd className="font-bold text-slate-900">{f.months ? `${f.months} Month${f.months === '1' ? '' : 's'}` : '—'}</dd></div>
          </dl>
          <div className="rounded-xl bg-brand-100 px-5 py-3">
            <p className="text-sm font-bold text-slate-900">Agreement Charges</p>
            {total > 0 ? (
              <p className="flex flex-wrap items-center gap-2"><span className="font-display text-3xl font-extrabold text-slate-900">{inr(total)}</span>{mrp > total && <><s className="text-slate-600">{inr(mrp)}</s><span className="rounded-md bg-emerald-100 px-2 py-0.5 text-sm font-semibold text-emerald-800">Save {inr(mrp - total)}</span></>}</p>
            ) : (
              <p className="text-sm text-slate-700">Confirmed by the executive at the visit</p>
            )}
          </div>
          <p className="w-full text-xs text-slate-600">Government stamp duty, registration fees and any extra charges are added at actuals. The executive shares the final breakup before you pay.</p>
        </div>

        {problem && <Notice tone="red">{problem}</Notice>}
        <Button type="submit" size="lg" className="h-14 w-full text-lg" loading={busy}>Book Appointment <ArrowRight className="size-5" /></Button>
      </form>

      <Modal open={Boolean(auth)} onClose={() => setAuth(null)} title="Almost done: your account">
        <p className="mb-4 text-sm text-slate-600">You use it to track the executive and download your agreement. Your booking is sent right after this.</p>
        <div className="mb-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-semibold" role="tablist">
          {(['register', 'login'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={auth === t} onClick={() => setAuth(t)} className={cx('rounded-lg py-2', auth === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600')}>{t === 'register' ? 'New customer' : 'I have an account'}</button>
          ))}
        </div>
        {auth === 'register' && <RegisterForm compact defaults={{ name: f.name, mobile: f.mobile }} onSuccess={afterAuth} />}
        {auth === 'login' && <LoginForm portal="customer" onSuccess={afterAuth} />}
      </Modal>
    </div>
  );
}
