'use client';

import Link from 'next/link';
import { BellRing, Briefcase, CalendarCheck, ChartColumn, ChevronRight, FileCheck2, Headset, Hourglass, IndianRupee, ShieldAlert, Wallet } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { VISIT_SLOT_LABELS } from '@/lib/constants';
import { date, inr } from '@/lib/format';
import { OfferCard, type Offer } from '@/components/agent/OfferCard';
import type { AgentStats } from '@/components/agent/parts';
import { Avatar, Badge, Card, EmptyState, ErrorState, Notice, PageSkeleton, StatusBadge, cx, useAction } from '@/components/ui';

type Assigned = { id: string; enquiryId: string; status: string; customerName: string; area?: string; city: string; pinCode: string; propertyType: string; visitDate: string; visitSlot: 'morning' | 'afternoon' | 'evening'; documentsReady: boolean };
type Dash = {
  name?: string;
  photoUrl?: string | null;
  verificationStatus: 'pending' | 'approved' | 'rejected' | 'suspended';
  verificationNote?: string;
  availability: 'available' | 'busy' | 'offline';
  stats?: { totalAssigned: number; newOffers: number; accepted: number; todayVisits: number; completed: number; cancelled: number; earnings: number };
  offers?: Offer[];
  assigned?: Assigned[];
} | null;

const AVAIL = [
  { key: 'available', label: 'Online', cls: 'bg-emerald-700 text-white' },
  { key: 'busy', label: 'Busy', cls: 'bg-amber-700 text-white' },
  { key: 'offline', label: 'Offline', cls: 'bg-slate-700 text-white' },
] as const;

export default function AgentHome() {
  const { data, error, loading, reload } = useApi<Dash>('/api/agent/dashboard', { pollMs: 15_000 });
  const approved = data?.verificationStatus === 'approved';
  const stats = useApi<AgentStats>(approved ? '/api/agent/performance' : null, { pollMs: 60_000 });
  const { busy, run } = useAction();

  if (loading && !data) return <PageSkeleton />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <ErrorState message="Agent profile not found." />;

  if (data.verificationStatus !== 'approved') {
    const pending = data.verificationStatus === 'pending';
    return (
      <Card>
        <div className="flex flex-col items-center py-8 text-center">
          <div className={cx('grid size-14 place-items-center rounded-2xl', pending ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600')}>{pending ? <Hourglass className="size-7" /> : <ShieldAlert className="size-7" />}</div>
          <h1 className="mt-4 text-xl font-bold">{pending ? 'Verification in progress' : data.verificationStatus === 'suspended' ? 'Account suspended' : 'Registration not approved'}</h1>
          <p className="mt-2 max-w-md text-sm text-slate-500">
            {pending ? 'Our team is reviewing your details. You will be notified once approved — then you can go available and receive nearby enquiries.' : 'You cannot receive enquiries right now. Please contact support for details.'}
          </p>
          {data.verificationNote && <Notice tone={pending ? 'blue' : 'red'} className="mt-4 text-left">Note from admin: {data.verificationNote}</Notice>}
          <Link href="/agent/profile" className="mt-5 text-sm font-semibold text-brand-700 hover:underline">
            Review your profile
          </Link>
        </div>
      </Card>
    );
  }

  const s = data.stats!;
  const active = (data.assigned || []).filter((a) => !['completed', 'cancelled'].includes(a.status));
  const deliveries = (data.assigned || []).filter((a) => a.documentsReady);
  const today = stats.data?.earnings.today;
  const tiles = [
    { href: '/agent/requests', value: s.newOffers, label: 'New Jobs' },
    { href: '/agent/enquiries', value: s.accepted, label: 'Ongoing' },
    { href: '/agent/enquiries?group=closed', value: s.completed, label: 'Completed' },
  ];
  const menu = [
    { href: '/agent/enquiries', label: 'My Jobs', icon: Briefcase },
    { href: '/agent/earnings', label: 'Earnings', icon: IndianRupee },
    { href: '/agent/schedule', label: 'Schedule', icon: CalendarCheck },
    { href: '/agent/performance', label: 'Performance', icon: ChartColumn },
    { href: '/agent/support', label: 'Support', icon: Headset },
    { href: '/agent/wallet', label: 'Payout', icon: Wallet },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Avatar name={data.name || 'Agent'} src={data.photoUrl} className="size-14 text-base" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">Hello, {data.name?.split(' ')[0]}! 👋</h1>
          <p className="text-sm text-slate-600">Service Partner</p>
        </div>
        <select
          aria-label="Your availability"
          value={data.availability}
          disabled={busy === 'avail'}
          onChange={(e) => {
            const v = e.target.value;
            void run('avail', () => api('/api/agent/me', { method: 'PATCH', body: { availability: v } }).then(reload), `You are now ${AVAIL.find((a) => a.key === v)!.label.toLowerCase()}`);
          }}
          className={cx('rounded-full px-3 py-2 text-sm font-semibold', AVAIL.find((a) => a.key === data.availability)!.cls)}
        >
          {AVAIL.map((a) => <option key={a.key} value={a.key} className="bg-white text-slate-900">{a.label}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 px-2 py-4 text-center text-white hover:to-brand-700">
            <span className="block font-display text-2xl font-extrabold tabular-nums">{String(t.value).padStart(2, '0')}</span>
            <span className="text-sm font-medium">{t.label}</span>
          </Link>
        ))}
      </div>

      <Link href="/agent/earnings" className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <span>
          <span className="block font-semibold text-slate-900">Today&apos;s Earnings</span>
          <span className="block font-display text-3xl font-extrabold text-emerald-700">{today ? inr(today.amount) : '—'}</span>
          <span className="text-sm text-slate-700">{today?.completed ?? 0} job{today?.completed === 1 ? '' : 's'} completed today</span>
        </span>
        <Wallet className="size-10 text-emerald-700" />
      </Link>

      {deliveries.map((d) => (
        <Link key={d.id} href={`/agent/enquiries/${d.id}`} className="flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm hover:bg-brand-100">
          <FileCheck2 className="size-6 shrink-0 text-brand-700" />
          <span className="flex-1"><strong>{d.enquiryId}</strong> – registered documents ready to deliver</span>
          <ChevronRight className="size-5 text-slate-500" />
        </Link>
      ))}

      <div className="grid grid-cols-3 gap-2.5">
        {menu.map((m) => (
          <Link key={m.href} href={m.href} className="card flex flex-col items-center gap-2 px-2 py-4 text-sm font-semibold text-slate-900 hover:bg-brand-50">
            <m.icon className="size-6 text-brand-600" /> {m.label}
          </Link>
        ))}
      </div>

      <section aria-labelledby="offers-h">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="offers-h" className="flex items-center gap-2 text-lg font-bold">New Job Requests {s.newOffers > 0 && <Badge tone="amber">{s.newOffers}</Badge>}</h2>
          {s.newOffers > 2 && <Link href="/agent/requests" className="text-sm font-semibold text-brand-700 hover:underline">View all</Link>}
        </div>
        {data.offers!.length ? (
          <div className="space-y-3">{data.offers!.slice(0, 2).map((o) => <OfferCard key={o.id} offer={o} onChange={reload} />)}</div>
        ) : (
          <div className="card">
            <EmptyState title="No new jobs right now" body={data.availability === 'available' ? 'New nearby jobs appear here automatically.' : 'Go online to start receiving jobs.'} icon={<BellRing className="size-6" />} />
          </div>
        )}
      </section>

      <Card title="Ongoing jobs" action={<Link href="/agent/enquiries" className="text-sm font-semibold text-brand-700 hover:underline">All jobs</Link>} padded={false}>
        {active.length ? (
          <ul className="divide-y divide-slate-100">
            {active.slice(0, 5).map((a) => (
              <li key={a.id}>
                <Link href={`/agent/enquiries/${a.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">{a.enquiryId} <StatusBadge status={a.status} /></p>
                    <p className="mt-1 truncate text-sm text-slate-600">{a.customerName} · {a.area || a.city} · {date(a.visitDate)}, {VISIT_SLOT_LABELS[a.visitSlot]}</p>
                  </div>
                  <ChevronRight className="size-5 shrink-0 text-slate-500" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No ongoing jobs" body="Jobs you accept appear here." />
        )}
      </Card>
    </div>
  );
}
