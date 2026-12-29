'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarDays, FileText, FolderOpen, Headset, House, UserRound, WalletCards } from 'lucide-react';
import { cx } from '../ui';

const NAV = [
  { href: '/account', label: 'Dashboard', icon: House },
  { href: '/account/agreements', label: 'My Agreements', icon: FileText },
  { href: '/account/bookings', label: 'Bookings', icon: CalendarDays, also: '/account/enquiries' },
  { href: '/account/payments', label: 'Payments', icon: WalletCards },
  { href: '/account/documents', label: 'Documents', icon: FolderOpen },
  { href: '/account/support', label: 'Support', icon: Headset },
  { href: '/account/profile', label: 'Profile', icon: UserRound },
];

/** Dark sidebar on large screens, a scrolling strip on phones. */
export function AccountNav() {
  const path = usePathname();
  return (
    <nav aria-label="Account" className="flex gap-1.5 overflow-x-auto lg:flex-col">
      {NAV.map((n) => {
        const on = n.href === '/account' ? path === n.href : path.startsWith(n.href) || Boolean(n.also && path.startsWith(n.also));
        return (
          <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined} className={cx('flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold whitespace-nowrap lg:py-3', on ? 'bg-brand-600 text-white' : 'text-slate-200 hover:bg-white/10')}>
            <n.icon className="size-5" /> {n.label}
          </Link>
        );
      })}
    </nav>
  );
}
