import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { serverSession } from '@/lib/auth/server';
import { CustomerDrafts } from './CustomerDrafts';

export const metadata: Metadata = { title: 'Create a Draft Agreement' };
export const dynamic = 'force-dynamic';

// Drafts hold personal details, so they always belong to an account.
export default async function DraftPage() {
  const s = await serverSession();
  if (s?.role === 'agent') redirect('/agent/drafts');
  if (s?.role === 'admin') redirect('/admin/drafts');
  if (!s) redirect('/login?next=/draft');
  return (
    <div className="bg-gradient-to-b from-brand-50 to-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-4xl"><CustomerDrafts /></div>
    </div>
  );
}
