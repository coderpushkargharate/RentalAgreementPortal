'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3, Bell, ClipboardList, FileText, FolderOpen, LayoutDashboard, Menu, Settings, ShieldCheck, Tag, Users, UserCog, X, Globe, History,
} from 'lucide-react';
import type { Permission } from '@/lib/auth/permissions';
import { Logo } from './Brand';
import { NotificationBell } from './NotificationBell';
import { LogoutButton } from './LogoutButton';
import { cx } from '../ui';

const NAV: { href: string; label: string; icon: typeof LayoutDashboard; perm: Permission }[] = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard.view' },
  { href: '/admin/enquiries', label: 'Enquiries', icon: ClipboardList, perm: 'enquiries.view' },
  { href: '/admin/agents', label: 'Agents', icon: ShieldCheck, perm: 'agents.view' },
  { href: '/admin/customers', label: 'Customers', icon: Users, perm: 'customers.view' },
  { href: '/admin/reports', label: 'Reports', icon: BarChart3, perm: 'reports.view' },
  { href: '/admin/pricing', label: 'Service pricing', icon: Tag, perm: 'pricing.manage' },
  { href: '/admin/templates', label: 'Agreement templates', icon: FileText, perm: 'templates.manage' },
  { href: '/admin/documents', label: 'Documents', icon: FolderOpen, perm: 'documents.view' },
  { href: '/admin/notifications', label: 'Notifications', icon: Bell, perm: 'notifications.view' },
  { href: '/admin/content', label: 'Website content', icon: Globe, perm: 'content.manage' },
  { href: '/admin/users', label: 'Admin users', icon: UserCog, perm: 'users.manage' },
  { href: '/admin/settings', label: 'Settings', icon: Settings, perm: 'settings.manage' },
  { href: '/admin/audit', label: 'Audit log', icon: History, perm: 'audit.view' },
];

export function AdminShell({ children, name, role, permissions }: { children: ReactNode; name: string; role: string; permissions: Permission[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const items = NAV.filter((n) => permissions.includes(n.perm));
  const active = (href: string) => (href === '/admin' ? path === '/admin' : path.startsWith(href));
  const nav = (
    <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4" aria-label="Admin">
      {items.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          onClick={() => setOpen(false)}
          className={cx(
            'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
            active(n.href) ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-300 hover:bg-white/5 hover:text-white',
          )}
          aria-current={active(n.href) ? 'page' : undefined}
        >
          <n.icon className="size-[18px] shrink-0" />
          {n.label}
        </Link>
      ))}
    </nav>
  );
  const side = (
    <div className="flex h-full flex-col bg-slate-900">
      <div className="flex h-16 items-center border-b border-white/5 px-5">
        <Logo light href="/admin" />
      </div>
      {nav}
      <div className="border-t border-white/5 p-4 text-xs text-slate-400">
        <p className="truncate font-semibold text-slate-200">{name}</p>
        <p className="capitalize">{role.replace('_', ' ')}</p>
      </div>
    </div>
  );
  return (
    <div className="min-h-dvh lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{side}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 animate-slide-up">{side}</aside>
        </div>
      )}
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200/70 bg-white/90 px-4 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-2">
          <button onClick={() => setOpen(true)} className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Open menu">
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <span className="text-sm font-semibold text-slate-500">Admin console</span>
        </div>
        <div className="flex items-center gap-1">
          <NotificationBell />
          <LogoutButton to="/admin/login" />
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
    </div>
  );
}
