import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { serverSession } from '@/lib/auth/server';
import { AccountNav } from '@/components/account/AccountNav';
import { LogoutButton } from '@/components/layout/LogoutButton';

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const s = await serverSession();
  if (!s || s.role !== 'customer') redirect('/login?next=/account');
  return (
    <div className="bg-gradient-to-b from-brand-50 to-slate-50 lg:grid lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="bg-navy-950 p-2 lg:rounded-tr-2xl lg:p-3 lg:pt-6">
        <div className="lg:sticky lg:top-20">
          <AccountNav />
          <div className="mt-2 hidden lg:block"><LogoutButton dark className="w-full" /></div>
        </div>
      </aside>
      <div className="mx-auto w-full max-w-7xl min-w-0 px-4 py-6 sm:px-6 sm:py-8">{children}</div>
    </div>
  );
}
