import Link from 'next/link';
import { BriefcaseBusiness, ShieldCheck, UserRound } from 'lucide-react';
import { cx } from '@/lib/cx';

export type Portal = 'customer' | 'agent' | 'admin';

const TABS = [
  { portal: 'customer', href: '/login', label: 'Customer', icon: UserRound },
  { portal: 'agent', href: '/agent/login', label: 'Agent / Executive', icon: BriefcaseBusiness },
  { portal: 'admin', href: '/admin/login', label: 'Admin', icon: ShieldCheck },
] as const;

/** Switches between the three sign-in pages. */
export function LoginTabs({ current }: { current: Portal }) {
  return (
    <nav className="mb-6 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1" aria-label="Sign in as">
      {TABS.map((t) => {
        const on = t.portal === current;
        return (
          <Link
            key={t.portal}
            href={t.href}
            aria-current={on ? 'page' : undefined}
            className={cx('flex flex-col items-center justify-center gap-1 rounded-lg px-1 py-2.5 text-center text-xs font-semibold sm:text-[13px]', on ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-700 hover:bg-white')}
          >
            <t.icon className="size-5" /> {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
