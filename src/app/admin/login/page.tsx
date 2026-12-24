import { Suspense } from 'react';
import type { Metadata } from 'next';
import { ShieldCheck } from 'lucide-react';
import { AuthCard } from '@/components/auth/AuthCard';
import { LoginForm } from '@/components/auth/AuthForms';

export const metadata: Metadata = { title: 'Admin sign in', robots: { index: false } };

export default function AdminLoginPage() {
  return (
    <div className="min-h-dvh bg-gradient-to-b from-slate-900 to-brand-950">
      <AuthCard
        logo
        title="Admin console"
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-4 text-brand-600" /> Authorised staff only. Sessions expire after 12 hours.
          </span>
        }
      >
        <Suspense>
          <LoginForm portal="admin" />
        </Suspense>
      </AuthCard>
    </div>
  );
}
