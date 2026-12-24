import Link from 'next/link';
import { cx } from '@/lib/cx';

export function Logo({ className, light, href = '/' }: { className?: string; light?: boolean; href?: string }) {
  return (
    <Link href={href} className={cx('inline-flex items-center gap-2', className)} aria-label="RentSetu home">
      <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-sm shadow-brand-900/20">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 11.5 12 4l9 7.5" />
          <path d="M5 10v10h14V10" />
          <path d="M9 15h6M9 18h4" />
        </svg>
      </span>
      <span className={cx('font-display text-lg font-extrabold tracking-tight', light ? 'text-white' : 'text-slate-900')}>
        Rent<span className={light ? 'text-accent-300' : 'text-brand-600'}>Setu</span>
      </span>
    </Link>
  );
}
