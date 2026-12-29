import Link from 'next/link';
import { ArrowRight, BadgeCheck, CalendarCheck, CalendarDays, CheckCircle2, ClipboardCheck, FilePlus2, FileSignature, MapPinned, Navigation, Route, Scale, ShieldCheck, UserCheck } from 'lucide-react';
import { publicData } from '@/lib/public-data';
import { inr } from '@/lib/format';

export const dynamic = 'force-dynamic';

const STEPS = [
  { icon: MapPinned, title: 'Pin your property', body: 'Share the location with GPS or a quick search, plus basic owner, tenant and rent details.' },
  { icon: UserCheck, title: 'Nearest agent accepts', body: 'Verified agents near you are notified. The first to accept is assigned and you see their details.' },
  { icon: Navigation, title: 'Track the visit live', body: 'Follow your agent on the map with ETA once they start sharing their location.' },
  { icon: FileSignature, title: 'Sign & download', body: 'The agent checks documents, prepares the agreement, helps both parties sign. Download your copy here.' },
];

const PROMISES = [
  { icon: ShieldCheck, title: 'Verified agents', body: 'Every agent is reviewed and approved by our team before they receive enquiries.' },
  { icon: ClipboardCheck, title: 'Clear status at every step', body: 'Prepared, signed, e-stamped and registered are tracked separately — never blurred together.' },
  { icon: BadgeCheck, title: 'Your data, protected', body: 'Your contact details go only to the agent you choose or who accepts your enquiry. ID documents open only after they accept.' },
];

export default async function Home() {
  const { content, pricing } = await publicData();
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-brand-100/70 via-brand-50 to-slate-50">
        <div className="pointer-events-none absolute -top-24 -right-24 size-[28rem] rounded-full bg-brand-200/40 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 -left-24 size-[24rem] rounded-full bg-accent-200/40 blur-3xl" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="animate-slide-up">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-700 shadow-sm ring-1 ring-brand-100">
              <Scale className="size-3.5" /> Rent & Leave-and-License agreements
            </span>
            <h1 className="mt-4 text-4xl leading-[1.1] font-extrabold sm:text-5xl">{content.heroTitle}</h1>
            <p className="mt-4 max-w-xl text-lg text-slate-600">{content.heroSubtitle}</p>
            <div className="mt-7 grid max-w-md gap-3">
              <Link href="/enquiry/new" className="flex h-14 items-center gap-3 rounded-xl bg-brand-600 px-6 text-lg font-semibold text-white shadow-lg shadow-brand-900/15 transition hover:bg-brand-700">
                <CalendarDays className="size-6" /> <span className="flex-1 text-center">Book Appointment</span> <ArrowRight className="size-5" />
              </Link>
              <Link href="/draft" className="flex h-14 items-center gap-3 rounded-xl border-2 border-brand-500 bg-white px-6 text-lg font-semibold text-brand-700 transition hover:bg-brand-50">
                <FilePlus2 className="size-6" /> <span className="flex-1 text-center">Create Draft</span> <ArrowRight className="size-5" />
              </Link>
              <Link href="/account" className="flex h-14 items-center gap-3 rounded-xl border-2 border-brand-500 bg-white px-6 text-lg font-semibold text-brand-700 transition hover:bg-brand-50">
                <Route className="size-6" /> <span className="flex-1 text-center">Track My Enquiry</span> <ArrowRight className="size-5" />
              </Link>
            </div>
            {content.serviceCities && <p className="mt-5 text-sm text-slate-500">Now serving: {content.serviceCities}</p>}
          </div>
          <div className="relative animate-fade-in">
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-5 py-3">
                <p className="text-sm font-semibold text-slate-700">Enquiry RA-0142</p>
                <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-700 ring-1 ring-violet-200">Agent on the way</span>
              </div>
              <div className="relative h-44 bg-[linear-gradient(135deg,#e6f5f2_25%,#f1f8f6_25%,#f1f8f6_50%,#e6f5f2_50%,#e6f5f2_75%,#f1f8f6_75%)] bg-[length:28px_28px]">
                <svg viewBox="0 0 300 170" className="absolute inset-0 size-full" aria-hidden>
                  <path d="M40 140 C 90 120, 110 60, 170 70 S 250 40, 262 34" stroke="#1259f0" strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray="2 10" />
                  <circle cx="40" cy="140" r="9" fill="#2563eb" stroke="#fff" strokeWidth="3" />
                  <circle cx="262" cy="34" r="10" fill="#f57c0b" stroke="#fff" strokeWidth="3" />
                </svg>
                <span className="absolute bottom-3 left-3 rounded-lg bg-white/95 px-2.5 py-1 text-xs font-semibold text-slate-700 shadow">ETA 14 min · 4.2 km</span>
              </div>
              <ol className="space-y-2.5 p-5 text-sm">
                {['Enquiry received', 'Agent assigned', 'On the way', 'Agreement prepared', 'Signed & completed'].map((s, i) => (
                  <li key={s} className="flex items-center gap-2.5">
                    <CheckCircle2 className={i < 3 ? 'size-4 text-brand-600' : 'size-4 text-slate-300'} />
                    <span className={i < 3 ? 'font-medium text-slate-800' : 'text-slate-400'}>{s}</span>
                  </li>
                ))}
              </ol>
            </div>
            <p className="mt-3 text-center text-sm font-semibold text-slate-700">Real-time tracking for your agreement</p>
            <p className="text-center text-xs text-slate-500">Sample view</p>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold tracking-wide text-brand-600 uppercase">How it works</p>
          <h2 className="mt-2 text-3xl font-bold">From booking to signed agreement, without the running around</h2>
        </div>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <div key={s.title} className="card relative p-6">
              <span className="absolute top-5 right-5 font-display text-4xl font-extrabold text-slate-100">{i + 1}</span>
              <div className="grid size-11 place-items-center rounded-xl bg-brand-600 text-white">
                <s.icon className="size-5" />
              </div>
              <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
              <p className="mt-1.5 text-sm text-slate-600">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="scroll-mt-20 bg-white py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold tracking-wide text-brand-600 uppercase">Services & pricing</p>
            <h2 className="mt-2 text-3xl font-bold">Transparent charges, shown before you book</h2>
            <p className="mt-2 text-slate-600">Government stamp duty and registration fees depend on your state and rent, and are charged at actuals where applicable.</p>
          </div>
          {pricing.length ? (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {pricing.map((p) => (
                <div key={p.code} className="card flex flex-col p-6">
                  <h3 className="text-lg font-semibold">{p.name}</h3>
                  {p.description && <p className="mt-1.5 flex-1 text-sm text-slate-600">{p.description}</p>}
                  <p className="mt-4 flex flex-wrap items-baseline gap-2 font-display text-3xl font-extrabold text-slate-900">{inr(p.price)}{p.mrp && <s className="text-base font-medium text-slate-600">{inr(p.mrp)}</s>}</p>
                  {p.priceNote && <p className="mt-1 text-xs text-slate-500">{p.priceNote}</p>}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-8 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Pricing will be published shortly. You can still book — you will see the charges before the visit.</p>
          )}
        </div>
      </section>

      {/* Promises */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid gap-5 md:grid-cols-3">
          {PROMISES.map((p) => (
            <div key={p.title} className="flex gap-4">
              <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-100 text-accent-600">
                <p.icon className="size-5" />
              </div>
              <div>
                <h3 className="font-semibold">{p.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{p.body}</p>
              </div>
            </div>
          ))}
        </div>
        {content.aboutText && <p className="mt-10 max-w-3xl text-slate-600">{content.aboutText}</p>}
      </section>

      {/* FAQ */}
      {content.faq.length > 0 && (
        <section id="faq" className="scroll-mt-20 bg-white py-16">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <h2 className="text-3xl font-bold">Frequently asked questions</h2>
            <div className="mt-8 divide-y divide-slate-200 rounded-2xl border border-slate-200">
              {content.faq.map((f) => (
                <details key={f.q} className="group p-5 [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer items-center justify-between gap-4 font-semibold text-slate-900">
                    {f.q}
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500 transition group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 text-sm whitespace-pre-line text-slate-600">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-gradient-to-br from-brand-600 to-brand-800 p-8 text-white shadow-lg sm:flex-row sm:items-center sm:p-10">
          <div>
            <h2 className="text-2xl font-bold text-white sm:text-3xl">Ready to get your agreement done?</h2>
            <p className="mt-2 text-brand-100">Book in two minutes. An agent near you will confirm the visit.</p>
          </div>
          <Link href="/enquiry/new" className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 font-semibold text-brand-800 hover:bg-brand-50">
            <CalendarCheck className="size-5" /> Book a visit
          </Link>
        </div>
      </section>
    </>
  );
}
