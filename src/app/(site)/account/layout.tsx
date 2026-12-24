import type { ReactNode } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { serverSession } from '@/lib/auth/server';
import { LogoutButton } from '@/components/layout/LogoutButton';

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const s = await serverSession();
  if (!s || s.role !== 'customer') redirect('/login?next=/account');
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-1 rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200" aria-label="Account">
          <Link href="/account" className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            My enquiries
          </Link>
          <Link href="/account/profile" className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            Profile
          </Link>
        </nav>
        <LogoutButton />
      </div>
      {children}
    </div>
  );
}
