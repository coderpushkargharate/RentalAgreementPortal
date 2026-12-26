import { Suspense } from 'react';
import type { Metadata } from 'next';
import { ShieldCheck } from 'lucide-react';
import { AuthCard } from '@/components/auth/AuthCard';
import { LoginForm } from '@/components/auth/AuthForms';

export const metadata: Metadata = { title: 'Admin sign in', robots: { index: false } };

export default function AdminLoginPage() {
  return (
    <div className="min-h-dvh bg-gradient-to-b from-navy-950 to-navy-800">
      <AuthCard
        dark
        logo
        portal="admin"
        title="Admin sign in"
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
