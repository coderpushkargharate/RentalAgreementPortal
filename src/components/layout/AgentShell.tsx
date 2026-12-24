'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, ListChecks, UserRound } from 'lucide-react';
import { Logo } from './Brand';
import { NotificationBell } from './NotificationBell';
import { LogoutButton } from './LogoutButton';
import { cx } from '../ui';

// Mobile-first agent layout: compact top bar + bottom tab bar on phones.
export function AgentShell({ children, name }: { children: ReactNode; name: string }) {
  const path = usePathname();
  const tabs = [
    { href: '/agent', label: 'Home', icon: Home, on: path === '/agent' },
    { href: '/agent/enquiries', label: 'My jobs', icon: ListChecks, on: path.startsWith('/agent/enquiries') },
    { href: '/agent/profile', label: 'Profile', icon: UserRound, on: path.startsWith('/agent/profile') },
  ];
  return (
    <div className="min-h-dvh pb-20 md:pb-0">
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-4">
          <Logo href="/agent" />
          <nav className="hidden items-center gap-1 md:flex" aria-label="Agent">
            {tabs.map((t) => (
              <Link key={t.href} href={t.href} className={cx('rounded-lg px-3 py-2 text-sm font-medium', t.on ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100')}>
                {t.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <span className="hidden max-w-32 truncate text-sm text-slate-500 sm:inline">{name}</span>
            <NotificationBell />
            <LogoutButton to="/agent/login" label="" className="px-2" />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Agent tabs">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} className={cx('flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold', t.on ? 'text-brand-700' : 'text-slate-500')} aria-current={t.on ? 'page' : undefined}>
            <t.icon className="size-5" />
            {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
