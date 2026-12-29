'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Bell, BellRing, CalendarDays, CheckCircle2, ChevronRight, Clock, FileCheck2, FileText, MapPin, Phone, Plus, Route, WalletCards } from 'lucide-react';
import { api } from '@/lib/client/api';
import { VISIT_SLOT_LABELS } from '@/lib/constants';
import { date, inr } from '@/lib/format';
import { hours } from './AttendanceView';
import { shareOnOpen } from './LiveLocation';
import { OfferCard, type Offer } from './OfferCard';
import { Badge, Button, EmptyState, LinkButton, StatusBadge, cx, useUi } from '../ui';

type Assigned = { id: string; enquiryId: string; status: string; customerName: string; area?: string; city: string; address: string; visitDate: string; visitSlot: 'morning' | 'afternoon' | 'evening'; earning: number; documentsReady: boolean };
type Request = Offer & { earning: number; draftReady: boolean };
export type DashData = {
  name: string;
  city: string;
  availability: 'available' | 'busy' | 'offline';
  stats: { newOffers: number; accepted: number; todayVisits: number; completed: number };
  today: { earnings: number };
  month: { earnings: number; visits: number; completed: number; workingDays: number; minutes: number };
  draftCount: number;
  balance: { earned: number; paid: number; requested: number; available: number };
  offers: Request[];
  assigned: Assigned[];
};

function Tile({ icon, tone, value, label, href }: { icon: ReactNode; tone: string; value: ReactNode; label: string; href: string }) {
  return <Link href={href} className={cx('flex items-center gap-3 rounded-2xl p-4 hover:brightness-95', tone)}>{icon}<span><span className="block font-display text-2xl leading-tight font-extrabold text-slate-900">{value}</span><span className="text-sm text-slate-800">{label}</span></span></Link>;
}

export function Dashboard({ data: d, reload }: { data: DashData; reload: () => void }) {
  const router = useRouter();
  const { confirm, toast } = useUi();
  const [busy, setBusy] = useState<string | null>(null);
  const active = d.assigned.filter((a) => !['completed', 'cancelled'].includes(a.status));

  async function accept(o: Request) {
    const r = await confirm({ title: `Accept ${o.enquiryId}?`, body: 'Your live location is shared with this client while you travel. You can stop it any time.', confirmLabel: 'Accept' });
    if (!r.ok) return;
    setBusy(o.id);
    try {
      await api(`/api/enquiries/${o.id}/accept`, { method: 'POST' });
      shareOnOpen(o.id);
      toast(`Job ${o.enquiryId} is assigned to you`);
      router.push(`/agent/enquiries/${o.id}`);
    } catch (e) {
      toast((e as Error).message, 'error');
      reload();
    } finally {
      setBusy(null);
    }
  }
  const line = (label: string, value: ReactNode, dot?: string) => <li key={label} className="flex items-center justify-between gap-3 py-2.5"><span className="flex items-center gap-2 text-slate-700">{dot && <span className={cx('size-3 rounded-full', dot)} />}{label}</span><strong className="text-slate-900">{value}</strong></li>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold sm:text-3xl">Hello, {d.name} 👋</h1><p className="text-slate-700">Field Executive {d.city && <><span className="text-slate-400">|</span> <span className="capitalize">{d.city}</span></>}</p></div>
        <div className="flex flex-wrap gap-3">
          <p className="card flex items-center gap-3 px-4 py-2"><CalendarDays className="size-7 text-brand-600" /><span className="text-sm font-semibold text-slate-900">Today, {date(new Date())}<span className="block font-normal text-slate-600">{new Date().toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'Asia/Kolkata' })}</span></span></p>
          <LinkButton size="lg" href="/agent/drafts"><Plus className="size-5" /> Create Draft Agreement</LinkButton>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Tile href="/agent/requests" tone="bg-sky-100" icon={<FileText className="size-9 text-brand-600" />} value={d.offers.length} label="New Requests" />
        <Tile href="/agent/schedule" tone="bg-emerald-100" icon={<CheckCircle2 className="size-9 text-emerald-700" />} value={d.stats.todayVisits} label="Today's Visits" />
        <Tile href="/agent/earnings" tone="bg-accent-100" icon={<WalletCards className="size-9 text-accent-600" />} value={inr(d.today.earnings)} label="Today's Earnings" />
        <Tile href="/agent/enquiries" tone="bg-violet-100" icon={<Clock className="size-9 text-violet-700" />} value={d.stats.accepted} label="Pending Jobs" />
        <Tile href="/agent/performance" tone="bg-sky-100" icon={<Route className="size-9 text-brand-600" />} value={d.month.visits} label="Total Month Visits" />
        <Tile href="/agent/drafts" tone="bg-violet-100" icon={<FileText className="size-9 text-violet-700" />} value={d.draftCount} label="Draft Count" />
      </div>

      {d.assigned.filter((a) => a.documentsReady).map((x) => (
        <Link key={x.id} href={`/agent/enquiries/${x.id}`} className="flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm hover:bg-brand-100"><FileCheck2 className="size-6 shrink-0 text-brand-700" /><span className="flex-1"><strong>{x.enquiryId}</strong> – registered documents ready to deliver</span><ChevronRight className="size-5 text-slate-600" /></Link>
      ))}

      <div className="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <section className="card overflow-hidden" aria-labelledby="req-h">
            <div className="flex items-center justify-between gap-3 p-4"><h2 id="req-h" className="flex items-center gap-2 text-lg font-bold"><Bell className="size-5 text-brand-600" /> New Client Requests ({d.offers.length})</h2><Link href="/agent/requests" className="flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">View All Requests <ArrowRight className="size-4" /></Link></div>
            {d.offers.length ? (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="data-table [&_td]:px-3 [&_th]:px-3">
                    <thead><tr><th>Request ID</th><th>Client / Property</th><th>Location</th><th>Draft Status</th><th>Earning</th><th>Distance</th><th>Appointment</th><th>Action</th></tr></thead>
                    <tbody>{d.offers.slice(0, 8).map((o) => (
                      <tr key={o.id}>
                        <td className="font-bold whitespace-nowrap text-brand-700">{o.enquiryId}{o.chosen && <Badge tone="green" className="mt-1 block w-fit">Chose you</Badge>}</td>
                        <td><p className="font-semibold text-slate-900">{o.customerFirstName}</p><p className="max-w-48 truncate text-slate-600">{o.address || 'Address after accepting'}</p></td>
                        <td>{o.area}<span className="block text-slate-600">{o.city}</span></td>
                        <td><Badge tone={o.draftReady ? 'green' : 'amber'}>{o.draftReady ? 'Draft Ready' : 'Not Ready'}</Badge></td>
                        <td className="font-semibold">{o.earning ? inr(o.earning) : '—'}</td>
                        <td className="whitespace-nowrap">{o.distanceKm != null ? `${o.distanceKm} km` : '—'}</td>
                        <td className="whitespace-nowrap">{date(o.visitDate)}<span className="block text-slate-600">{VISIT_SLOT_LABELS[o.visitSlot]}</span></td>
                        <td><span className="flex gap-2">{o.customerMobile && <a href={`tel:+91${o.customerMobile}`} className="grid size-9 place-items-center rounded-lg bg-brand-600 text-white" aria-label={`Call ${o.customerFirstName}`}><Phone className="size-4" /></a>}<LinkButton size="sm" variant="outline" href={`/agent/enquiries/${o.id}`}>View</LinkButton><button type="button" disabled={busy === o.id} onClick={() => accept(o)} className="rounded-lg bg-accent-300 px-3 text-sm font-bold text-navy-950 hover:bg-accent-400 disabled:opacity-60">Accept</button></span></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
                <div className="space-y-3 p-3 md:hidden">{d.offers.slice(0, 3).map((o) => <OfferCard key={o.id} offer={o} onChange={reload} />)}</div>
              </>
            ) : <EmptyState title="No new requests right now" body={d.availability === 'offline' ? 'Go Online (top of the page) to start receiving requests.' : 'New nearby requests appear here automatically.'} icon={<BellRing className="size-6" />} />}
          </section>

          <section className="card" aria-labelledby="jobs-h">
            <h2 id="jobs-h" className="p-4 text-lg font-bold">My Ongoing Jobs</h2>
            {active.length ? <ul className="divide-y divide-slate-100 border-t border-slate-100">{active.slice(0, 6).map((a) => (
              <li key={a.id}><Link href={`/agent/enquiries/${a.id}`} className="flex items-center gap-3 p-4 hover:bg-slate-50"><MapPin className="size-5 shrink-0 text-brand-600" /><div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-2 font-semibold">{a.enquiryId} <StatusBadge status={a.status} /></p><p className="truncate text-sm text-slate-600">{a.customerName} · {a.area || a.city} · {date(a.visitDate)}, {VISIT_SLOT_LABELS[a.visitSlot]}</p></div><strong className="text-emerald-700">{a.earning ? inr(a.earning) : ''}</strong><ChevronRight className="size-5 text-slate-500" /></Link></li>
            ))}</ul> : <EmptyState title="No ongoing jobs" body="Requests you accept appear here." />}
          </section>
        </div>

        <aside className="grid items-start gap-5 md:grid-cols-2 2xl:grid-cols-1">
          <section className="card p-4"><h2 className="flex items-center justify-between gap-2 font-bold"><span>My Earnings <span className="text-sm font-normal text-slate-600">(This Month)</span></span><span className="font-display text-xl text-emerald-700">{inr(d.month.earnings)}</span></h2>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">{line('Paid out (total)', inr(d.balance.paid), 'bg-emerald-600')}{line('Payment pending', inr(d.balance.available + d.balance.requested), 'bg-accent-500')}</ul>
            <LinkButton variant="outline" className="mt-3 w-full" href="/agent/earnings">View Earnings & Transactions</LinkButton>
          </section>
          <section className="card p-4"><h2 className="font-bold">Attendance <span className="text-sm font-normal text-slate-600">(This Month)</span></h2>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">{line('Working Days', d.month.workingDays)}{line('Total Hours', hours(d.month.minutes))}{line('Total Visits', d.month.visits)}{line('Completed Agreements', d.month.completed)}</ul>
            <Button variant="ghost" className="mt-2 w-full" onClick={() => router.push('/agent/attendance')}>View attendance</Button>
          </section>
        </aside>
      </div>
    </div>
  );
}
