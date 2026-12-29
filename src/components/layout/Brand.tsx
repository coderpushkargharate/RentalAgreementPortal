import Link from 'next/link';
import { cx } from '@/lib/cx';

export const BRAND = 'Legalwing';

export function Logo({ className, light, gold, href = '/', sub }: { className?: string; light?: boolean; gold?: boolean; href?: string; sub?: string }) {
  return (
    <Link href={href} className={cx('inline-flex items-center gap-2.5', className)} aria-label={`${BRAND} home`}>
      <svg viewBox="0 0 48 44" className={cx('h-9 w-10 shrink-0', gold ? 'text-accent-300' : light ? 'text-white' : 'text-brand-600')} fill="currentColor" aria-hidden>
        <path d="M2 3c9 7 22 7 32 11 8 3 12 9 11 16-6-8-15-9-24-12C11 15 4 11 2 3Z" />
        <path d="M6 17c7 6 16 6 24 9 6 2 10 6 10 11-6-5-12-5-19-7-8-3-13-7-15-13Z" opacity=".85" />
        <path d="M14 30c5 3 10 3 15 5 3 1 5 3 5 6-9 1-17-3-20-11Z" opacity=".7" />
      </svg>
      <span className="leading-none">
        <span className={cx('block font-display text-xl font-extrabold tracking-tight', light ? 'text-white' : 'text-slate-900')}>{BRAND}</span>
        {sub && <span className={cx('mt-1 block text-xs font-semibold', light ? 'text-slate-200' : 'text-slate-500')}>{sub}</span>}
      </span>
    </Link>
  );
}
