import { Suspense } from 'react';
import type { Metadata } from 'next';
import { AuthCard } from '@/components/auth/AuthCard';
import { RegisterForm } from '@/components/auth/AuthForms';

export const metadata: Metadata = { title: 'Create account' };

export default function RegisterPage() {
  return (
    <AuthCard title="Create your account" subtitle="Book and track rent agreement visits in one place.">
      <Suspense>
        <RegisterForm />
      </Suspense>
    </AuthCard>
  );
}
