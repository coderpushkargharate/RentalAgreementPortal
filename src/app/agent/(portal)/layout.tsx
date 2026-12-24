import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { serverSession } from '@/lib/auth/server';
import { AgentShell } from '@/components/layout/AgentShell';

export const dynamic = 'force-dynamic';

export default async function AgentPortalLayout({ children }: { children: ReactNode }) {
  const s = await serverSession();
  if (!s || s.role !== 'agent') redirect('/agent/login');
  return <AgentShell name={s.name}>{children}</AgentShell>;
}
