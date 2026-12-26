import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { AuthCard } from '@/components/auth/AuthCard';
import { LoginForm } from '@/components/auth/AuthForms';

export const metadata: Metadata = { title: 'Agent sign in' };

export default function AgentLoginPage() {
  return (
    <div className="min-h-dvh bg-gradient-to-b from-brand-50 to-slate-50">
      <AuthCard
        logo
        portal="agent"
        title="Agent sign in"
        subtitle="Receive nearby rent agreement jobs and manage your visits."
        footer={
          <>
            Not registered yet?{' '}
            <Link href="/agent/register" className="font-semibold text-brand-700 hover:underline">
              Become an agent
            </Link>
          </>
        }
      >
        <Suspense>
          <LoginForm portal="agent" />
        </Suspense>
      </AuthCard>
    </div>
  );
}
