'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ClipboardList, House, MapPin, UserRound, WalletCards } from 'lucide-react';
import { Logo } from './Brand';
import { NotificationBell } from './NotificationBell';
import { LogoutButton } from './LogoutButton';
import { cx } from '../ui';

const TABS = [
  { href: '/agent', label: 'Home', icon: House },
  { href: '/agent/enquiries', label: 'Jobs', icon: ClipboardList },
  { href: '/agent/map', label: 'Map', icon: MapPin },
  { href: '/agent/earnings', label: 'Earnings', icon: WalletCards },
  { href: '/agent/profile', label: 'Profile', icon: UserRound },
];

// Mobile-first agent app: one column with a bottom tab bar on every screen size.
export function AgentShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="min-h-dvh bg-slate-100 pb-24 print:bg-white print:pb-0">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between gap-2 px-4">
          <Logo href="/agent" sub="Agent App" />
          <div className="flex items-center">
            <NotificationBell />
            <LogoutButton to="/agent/login" label="" className="px-2" />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-5">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] print:hidden" aria-label="Agent tabs">
        <div className="mx-auto grid max-w-2xl grid-cols-5">
          {TABS.map((t) => {
            const on = t.href === '/agent' ? path === t.href : path.startsWith(t.href);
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
