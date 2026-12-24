import Link from 'next/link';
import { serverSession } from '@/lib/auth/server';
import { Logo } from './Brand';
import { NotificationBell } from './NotificationBell';
import { MobileMenu } from './MobileMenu';

// Public site / customer header (server component: knows who is signed in).
export async function SiteHeader() {
  const s = await serverSession();
  const home = s?.role === 'admin' ? '/admin' : s?.role === 'agent' ? '/agent' : '/account';
  const links = [
    { href: '/#how-it-works', label: 'How it works' },
    { href: '/#pricing', label: 'Pricing' },
    { href: '/#faq', label: 'FAQ' },
    { href: '/agent/register', label: 'Become an agent' },
  ];
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1.5">
          {s ? (
            <>
              {s.role === 'customer' && <NotificationBell />}
              <Link href={home} className="hidden rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 sm:inline-flex">
                {s.role === 'customer' ? 'My enquiries' : 'Dashboard'}
              </Link>
            </>
          ) : (
            <Link href="/login" className="hidden rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 sm:inline-flex">
              Sign in
            </Link>
          )}
          <Link href="/enquiry/new" className="inline-flex h-10 items-center rounded-xl bg-brand-600 px-4 text-sm font-semibold whitespace-nowrap text-white shadow-sm hover:bg-brand-700">
            Book now
          </Link>
          <MobileMenu links={[...links, s ? { href: home, label: s.role === 'customer' ? 'My enquiries' : 'Dashboard' } : { href: '/login', label: 'Sign in' }]} />
        </div>
      </div>
    </header>
  );
}
