import type { AdminRole } from '../constants';

// Role-based access for admin staff. super_admin has everything; the other roles
// get a fixed subset. Checked server-side on every admin API call.

export const PERMISSIONS = [
  'dashboard.view',
  'enquiries.view',
  'enquiries.manage', // assign, cancel, change status
  'agents.view',
  'agents.manage', // create, edit, verify, delete, commission
  'agents.location', // see consented live location
  'customers.view',
  'customers.manage',
  'pricing.manage',
  'templates.manage',
  'documents.view',
  'notifications.view',
  'notifications.manage',
  'reports.view',
  'users.manage',
  'content.manage',
  'settings.manage',
  'audit.view',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<AdminRole, readonly Permission[]> = {
  super_admin: PERMISSIONS,
  manager: [
    'dashboard.view',
    'enquiries.view',
    'enquiries.manage',
    'agents.view',
    'agents.manage',
    'agents.location',
    'customers.view',
    'customers.manage',
    'pricing.manage',
    'templates.manage',
    'documents.view',
    'notifications.view',
    'notifications.manage',
    'reports.view',
    'content.manage',
    'audit.view',
  ],
  support: ['dashboard.view', 'enquiries.view', 'agents.view', 'customers.view', 'documents.view', 'notifications.view'],
};

export function hasPermission(adminRole: AdminRole | undefined | null, p: Permission): boolean {
  if (!adminRole) return false;
  return ROLE_PERMISSIONS[adminRole]?.includes(p) ?? false;
}

export function permissionsFor(adminRole: AdminRole | undefined | null): Permission[] {
  return adminRole ? [...(ROLE_PERMISSIONS[adminRole] || [])] : [];
}
