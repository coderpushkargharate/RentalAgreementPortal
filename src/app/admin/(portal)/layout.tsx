import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { serverSession } from '@/lib/auth/server';
import { permissionsFor } from '@/lib/auth/permissions';
import { AdminShell } from '@/components/layout/AdminShell';
import { AdminProvider } from '@/components/admin/AdminContext';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: { default: 'Admin', template: '%s · Legalwing Admin' }, robots: { index: false } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const s = await serverSession();
  if (!s || s.role !== 'admin') redirect('/admin/login');
  // UI hint only: every admin API re-checks the permission against the database.
  const permissions = permissionsFor(s.adminRole);
  return (
    <AdminShell name={s.name} role={s.adminRole || 'support'} permissions={permissions}>
      <AdminProvider permissions={permissions}>{children}</AdminProvider>
    </AdminShell>
  );
}
