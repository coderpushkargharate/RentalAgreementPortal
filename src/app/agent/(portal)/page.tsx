'use client';

import Link from 'next/link';
import { BadgeCheck, BellRing, Briefcase, CalendarCheck, ChevronRight, CircleCheck, Hourglass, IndianRupee, Radio, ShieldAlert, XCircle } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { VISIT_SLOT_LABELS } from '@/lib/constants';
import { date, inr } from '@/lib/format';
import { OfferCard, type Offer } from '@/components/agent/OfferCard';
import { Badge, Card, EmptyState, ErrorState, Notice, PageSkeleton, StatCard, StatusBadge, cx, useAction } from '@/components/ui';

type Assigned = { id: string; enquiryId: string; status: string; customerName: string; area?: string; city: string; pinCode: string; propertyType: string; visitDate: string; visitSlot: 'morning' | 'afternoon' | 'evening'; trackingActive: boolean };
type Dash = {
  verificationStatus: 'pending' | 'approved' | 'rejected' | 'suspended';
  verificationNote?: string;
  availability: 'available' | 'busy' | 'offline';
  stats?: { totalAssigned: number; newOffers: number; accepted: number; todayVisits: number; completed: number; cancelled: number; earnings: number };
  offers?: Offer[];
  assigned?: Assigned[];
} | null;

const AVAIL = [
  { key: 'available', label: 'Available', cls: 'bg-emerald-600 text-white' },
  { key: 'busy', label: 'Busy', cls: 'bg-amber-500 text-white' },
  { key: 'offline', label: 'Offline', cls: 'bg-slate-700 text-white' },
] as const;

export default function AgentHome() {
  const { data, error, loading, reload } = useApi<Dash>('/api/agent/dashboard', { pollMs: 15_000 });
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

  return (
    <div className="space-y-5">
      {/* Availability */}
      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <BadgeCheck className="size-6 text-brand-600" />
          <div>
            <p className="font-semibold">Your status</p>
            <p className="text-xs text-slate-500">Only “Available” agents receive new enquiries.</p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Availability">
          {AVAIL.map((a) => (
            <button
              key={a.key}
              role="radio"
              aria-checked={data.availability === a.key}
              disabled={busy === 'avail'}
              onClick={() => run('avail', () => api('/api/agent/me', { method: 'PATCH', body: { availability: a.key } }).then(reload), `You are now ${a.label.toLowerCase()}`)}
              className={cx('rounded-lg px-3 py-2 text-sm font-semibold transition', data.availability === a.key ? a.cls : 'text-slate-600 hover:bg-white')}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      {/* Offers */}
      <section aria-labelledby="offers-h">
        <h2 id="offers-h" className="mb-3 flex items-center gap-2 text-lg font-bold">
          <BellRing className="size-5 text-accent-500" /> New enquiries
          {data.offers!.length > 0 && <Badge tone="amber">{data.offers!.length}</Badge>}
        </h2>
        {data.offers!.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {data.offers!.map((o) => (
              <OfferCard key={o.id} offer={o} onChange={reload} />
            ))}
          </div>
        ) : (
          <div className="card">
            <EmptyState
              title="No new enquiries right now"
              body={data.availability === 'available' ? 'Keep this page open — new nearby enquiries appear here automatically.' : 'Switch to “Available” to start receiving enquiries.'}
              icon={<BellRing className="size-6" />}
            />
          </div>
        )}
      </section>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Today's visits" value={s.todayVisits} icon={<CalendarCheck className="size-5" />} />
        <StatCard label="In progress" value={s.accepted} icon={<Briefcase className="size-5" />} tone="violet" />
        <StatCard label="Completed" value={s.completed} icon={<CircleCheck className="size-5" />} tone="green" />
        <StatCard label="Earnings" value={inr(s.earnings)} icon={<IndianRupee className="size-5" />} tone="amber" hint="Commission on completed jobs" />
      </div>
      <p className="-mt-2 text-xs text-slate-400">
        Total assigned {s.totalAssigned} · Cancelled {s.cancelled} <XCircle className="inline size-3" />
      </p>

      {/* Active jobs */}
      <Card title="Active jobs" action={<Link href="/agent/enquiries" className="text-sm font-semibold text-brand-700 hover:underline">All jobs</Link>} padded={false}>
        {active.length ? (
          <ul className="divide-y divide-slate-100">
            {active.map((a) => (
              <li key={a.id}>
                <Link href={`/agent/enquiries/${a.id}`} className="flex items-center gap-3 px-5 py-4 hover:bg-slate-50">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {a.enquiryId} <StatusBadge status={a.status} />
                      {a.trackingActive && (
                        <Badge tone="blue">
                          <Radio className="size-3" /> Sharing
                        </Badge>
                      )}
                    </p>
                    <p className="mt-1 truncate text-sm text-slate-500">
                      {a.customerName} · {[a.area, a.city].filter(Boolean).join(', ')} · {date(a.visitDate)} {VISIT_SLOT_LABELS[a.visitSlot]}
                    </p>
                  </div>
                  <ChevronRight className="size-5 shrink-0 text-slate-300" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No active jobs" body="Accepted enquiries appear here." />
        )}
      </Card>
    </div>
  );
}
