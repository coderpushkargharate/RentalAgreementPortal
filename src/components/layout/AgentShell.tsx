'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarCheck, ChartColumn, ChevronDown, ClipboardList, FileCog, FileText, House, MapPin, UserRound, WalletCards } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { Logo } from './Brand';
import { NotificationBell } from './NotificationBell';
import { LogoutButton } from './LogoutButton';
import { Avatar, Toggle, cx, useAction } from '../ui';

const NAV = [
  { href: '/agent', label: 'Dashboard', icon: House },
  { href: '/agent/requests', label: 'New Requests', icon: FileText, badge: true },
  { href: '/agent/enquiries', label: 'My Jobs', icon: ClipboardList },
  { href: '/agent/processing', label: 'Agreement Processing', icon: FileCog },
  { href: '/agent/earnings', label: 'My Earnings', icon: WalletCards },
  { href: '/agent/attendance', label: 'Attendance', icon: CalendarCheck },
  { href: '/agent/performance', label: 'Reports', icon: ChartColumn },
  { href: '/agent/profile', label: 'My Profile', icon: UserRound },
];
const TABS = [
  { href: '/agent', label: 'Home', icon: House },
  { href: '/agent/enquiries', label: 'Jobs', icon: ClipboardList },
  { href: '/agent/map', label: 'Map', icon: MapPin },
  { href: '/agent/earnings', label: 'Earnings', icon: WalletCards },
  { href: '/agent/profile', label: 'Profile', icon: UserRound },
];
const isOn = (href: string, path: string) => (href === '/agent' ? path === href : path.startsWith(href));

type Me = { verificationStatus: string; availability: 'available' | 'busy' | 'offline'; photoUrl?: string | null; stats?: { newOffers: number } } | null;

/** Sidebar on large screens; header plus bottom tabs on phones, where executives mostly work. */
export function AgentShell({ children, name }: { children: ReactNode; name: string }) {
  const path = usePathname();
  const { data, reload } = useApi<Me>('/api/agent/dashboard', { pollMs: 30_000 });
  const { busy, run } = useAction();
  const online = data?.availability !== 'offline';
  const offers = data?.stats?.newOffers || 0;
  return (
    <div className="min-h-dvh bg-gradient-to-b from-brand-50 to-slate-100 pb-24 lg:pb-0 lg:pl-60 print:bg-white print:p-0">
      <header className="sticky top-0 z-30 bg-navy-950 text-white lg:-ml-60 print:hidden">
        <div className="flex h-16 items-center gap-3 px-4">
          <Logo href="/agent" light gold />
          <p className="ml-4 hidden border-l border-white/20 pl-6 text-lg font-semibold md:block">Field Executive Portal</p>
          <div className="ml-auto flex items-center gap-2 sm:gap-4">
            {data?.verificationStatus === 'approved' && (
              <span className={cx('flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold', online ? 'bg-emerald-800' : 'bg-slate-700')}>
                {online ? (data.availability === 'busy' ? 'Busy' : 'Online') : 'Offline'}
                <Toggle label="Online" checked={online} disabled={busy === 'avail'} onChange={(v) => void run('avail', () => api('/api/agent/me', { method: 'PATCH', body: { availability: v ? 'available' : 'offline' } }).then(reload), v ? 'You are online' : 'You are offline')} />
              </span>
            )}
            <NotificationBell light />
            <UserMenu name={name} photo={data?.photoUrl} />
          </div>
        </div>
      </header>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col bg-navy-950 pt-20 lg:flex print:hidden">
        <nav className="flex-1 space-y-1 overflow-y-auto px-2" aria-label="Executive">
          {NAV.map((n) => {
            const on = isOn(n.href, path);
            return (
              <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined} className={cx('flex items-center gap-3 rounded-lg px-4 py-3 font-medium', on ? 'bg-brand-600 text-white' : 'text-slate-200 hover:bg-white/10')}>
                <n.icon className="size-5 shrink-0" /> <span className="flex-1">{n.label}</span>
                {n.badge && offers > 0 && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">{offers}</span>}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-white/10 p-2"><LogoutButton to="/agent/login" label="Logout" dark className="w-full" /></div>
      </aside>
      <main className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden" aria-label="Agent tabs">
        <div className="mx-auto grid max-w-2xl grid-cols-5">
          {TABS.map((t) => {
            const on = isOn(t.href, path);
            return (
              <Link key={t.href} href={t.href} className={cx('flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold', on ? 'text-brand-600' : 'text-slate-600')} aria-current={on ? 'page' : undefined}>
                <t.icon className="size-5" /> {t.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function UserMenu({ name, photo }: { name: string; photo?: string | null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);
  const row = 'block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100';
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Account menu" className="flex items-center gap-2.5 rounded-xl p-1 text-left hover:bg-white/10">
        <Avatar name={name} src={photo} />
        <span className="hidden sm:block"><span className="block max-w-36 truncate text-sm font-semibold text-white">{name}</span><span className="block text-xs text-slate-300">Field Executive</span></span>
        <ChevronDown className="hidden size-4 sm:block" />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-pop" onClick={() => setOpen(false)}>
          <Link className={row} href="/agent/profile">My Profile</Link>
          <Link className={row} href="/agent/attendance">Attendance</Link>
          <Link className={row} href="/agent/schedule">Schedule</Link>
          <Link className={row} href="/agent/wallet">Payout & Wallet</Link>
          <Link className={row} href="/agent/support">Help & Support</Link>
          <LogoutButton to="/agent/login" label="Logout" className="w-full" />
        </div>
      )}
    </div>
  );
}
