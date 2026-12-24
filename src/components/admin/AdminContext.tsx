'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { Permission } from '@/lib/auth/permissions';

const Ctx = createContext<Permission[]>([]);

export function AdminProvider({ permissions, children }: { permissions: Permission[]; children: ReactNode }) {
  return <Ctx.Provider value={permissions}>{children}</Ctx.Provider>;
}

/** Whether the signed-in admin's role has a permission (UI only; server enforces). */
export function useCan() {
  const perms = useContext(Ctx);
  return (p: Permission) => perms.includes(p);
}
