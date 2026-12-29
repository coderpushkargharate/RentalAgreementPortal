import type { Metadata } from 'next';
import { Overview } from '@/components/account/Overview';
import { serverSession } from '@/lib/auth/server';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function AccountHome() {
  const s = await serverSession();
  return <Overview name={s?.name || 'there'} />;
}
