import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { AuthCard } from '@/components/auth/AuthCard';
import { LoginForm } from '@/components/auth/AuthForms';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  return (
    <AuthCard
      portal="customer"
      title="Customer sign in"
      subtitle="Sign in to track your agreement enquiries."
      footer={
        <>
          New here?{' '}
          <Link href="/register" className="font-semibold text-brand-700 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <Suspense>
        <LoginForm portal="customer" />
      </Suspense>
    </AuthCard>
  );
}
