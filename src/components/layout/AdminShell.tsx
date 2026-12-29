'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  BadgeIndianRupee, BriefcaseBusiness, CalendarClock, ChartNoAxesCombined, ChevronDown, ChevronRight, FileCheck2, FilePen, FileText, FolderOpen, Globe, House, Layers, ListChecks, MapPin, Menu, MessageCircle, ReceiptText, ScrollText, Search, Settings, TriangleAlert, UserCog, UserRound, Users, WalletCards, X,
} from 'lucide-react';
import type { Permission } from '@/lib/auth/permissions';
import { useApi } from '@/lib/client/hooks';
import { titleCase } from '@/lib/format';
import { Logo } from './Brand';
import { NotificationBell } from './NotificationBell';
import { LogoutButton } from './LogoutButton';
import { Avatar, cx } from '../ui';

type Item = { href: string; label: string; icon: typeof House; perm: Permission; badge?: boolean };
const NAV: Item[] = [
  { href: '/admin', label: 'Dashboard', icon: House, perm: 'dashboard.view' },
  { href: '/admin/enquiries', label: 'Bookings / Requests', icon: ListChecks, perm: 'enquiries.view', badge: true },
  { href: '/admin/enquiries?statusGroup=active', label: 'Agreement Processing', icon: FileCheck2, perm: 'enquiries.view' },
  { href: '/admin/back-office', label: 'Back Office Queue', icon: Layers, perm: 'backoffice.manage' },
  { href: '/admin/back-office?stage=query', label: 'Government Queries', icon: TriangleAlert, perm: 'backoffice.manage' },
  { href: '/admin/drafts', label: 'Drafts', icon: FilePen, perm: 'enquiries.view' },
  { href: '/admin/customers', label: 'Customers', icon: Users, perm: 'customers.view' },
  { href: '/admin/agents', label: 'Executive Management', icon: UserRound, perm: 'agents.view' },
  { href: '/admin/enquiries?statusGroup=open', label: 'Job Assignment', icon: BriefcaseBusiness, perm: 'enquiries.view' },
  { href: '/admin/documents', label: 'Documents & KYC', icon: FolderOpen, perm: 'documents.view' },
  { href: '/admin/payments', label: 'Payments & Reconciliation', icon: WalletCards, perm: 'reports.view' },
  { href: '/admin/expenses', label: 'Expenses', icon: ReceiptText, perm: 'expenses.manage' },
  { href: '/admin/reports', label: 'Reports & Analytics', icon: ChartNoAxesCombined, perm: 'reports.view' },
  { href: '/admin/notifications', label: 'Communication', icon: MessageCircle, perm: 'notifications.view' },
  { href: '/admin/renewals', label: 'Renewals & Reminders', icon: CalendarClock, perm: 'enquiries.view' },
  { href: '/admin/areas', label: 'Service Areas / Zones', icon: MapPin, perm: 'agents.view' },
  { href: '/admin/pricing', label: 'Pricing & Commission', icon: BadgeIndianRupee, perm: 'pricing.manage' },
  { href: '/admin/templates', label: 'Agreement Templates', icon: FileText, perm: 'templates.manage' },
  { href: '/admin/content', label: 'Website Content', icon: Globe, perm: 'content.manage' },
  { href: '/admin/settings', label: 'Master Settings', icon: Settings, perm: 'settings.manage' },
  { href: '/admin/users', label: 'Users & Roles', icon: UserCog, perm: 'users.manage' },
  { href: '/admin/audit', label: 'Audit Logs', icon: ScrollText, perm: 'audit.view' },
];

/** The most specific item for this URL: filtered booking lists beat the plain list. */
function activeItem(path: string, search: URLSearchParams): Item | undefined {
  const filtered = NAV.find((n) => {
    const [p, q] = n.href.split('?');
    if (!q || p !== path) return false;
    const [k, v] = q.split('=');
    return search.get(k) === v;
  });
  return filtered || NAV.find((n) => !n.href.includes('?') && (n.href === '/admin' ? path === '/admin' : path === n.href || path.startsWith(`${n.href}/`)));
}

export function AdminShell({ children, name, role, permissions }: { children: ReactNode; name: string; role: string; permissions: Permission[] }) {
  const path = usePathname();
  const search = useSearchParams();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const canBook = permissions.includes('enquiries.view');
  const waiting = useApi<{ total: number }>(canBook ? '/api/enquiries?statusGroup=open&pageSize=5' : null, { pollMs: 60_000 });
  const active = activeItem(path, search);
  const items = NAV.filter((n) => permissions.includes(n.perm));

  const side = (
    <div className="flex h-full flex-col bg-gradient-to-b from-navy-900 to-navy-950">
      <div className="flex h-20 shrink-0 items-center justify-between border-b border-white/10 px-5">
        <Logo light gold href="/admin" sub="Admin Panel" />
        <button onClick={() => setOpen(false)} className="rounded-lg p-2 text-slate-300 hover:bg-white/10 lg:hidden" aria-label="Close menu">
          <X className="size-5" />
        </button>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3 [scrollbar-color:#2b4170_transparent] [scrollbar-width:thin]" aria-label="Admin">
        {items.map((n) => {
          const on = n === active;
          return (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setOpen(false)}
              aria-current={on ? 'page' : undefined}
              className={cx('flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition', on ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-200 hover:bg-white/10 hover:text-white')}
            >
              <n.icon className="size-[18px] shrink-0" />
              <span className="min-w-0 flex-1 truncate">{n.label}</span>
              {n.badge && waiting.data?.total ? <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white" title="Waiting for an agent">{waiting.data.total}</span> : !on && n.href !== '/admin' && <ChevronRight className="size-4 shrink-0 text-slate-400" />}
            </Link>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className={cx('min-h-dvh', !collapsed && 'lg:pl-66')}>
      {!collapsed && <aside className="fixed inset-y-0 left-0 z-30 hidden w-66 lg:block">{side}</aside>}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 animate-slide-up">{side}</aside>
        </div>
      )}
      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 bg-navy-950 px-4 text-white sm:px-5">
        <button onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-white/10 lg:hidden" aria-label="Open menu">
          <Menu className="size-6" />
        </button>
        <button onClick={() => setCollapsed((c) => !c)} className="hidden rounded-lg p-2 hover:bg-white/10 lg:block" aria-label={collapsed ? 'Show sidebar' : 'Hide sidebar'} aria-expanded={!collapsed}>
          <Menu className="size-6" />
        </button>
        <p className="min-w-0 flex-1 truncate font-display text-lg font-bold sm:text-xl">{active?.label || 'Admin'}</p>
        {canBook && <GlobalSearch />}
        <NotificationBell light />
        <UserMenu name={name} role={titleCase(role)} />
      </header>
      <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-5">{children}</main>
    </div>
  );
}

function GlobalSearch() {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    router.push(`/admin/enquiries?q=${encodeURIComponent(q.trim())}`);
    setQ('');
    ref.current?.blur();
  }
  return (
    <form onSubmit={submit} role="search" className="relative hidden w-80 md:block">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" />
      <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} className="input py-2 pr-16 pl-9 text-sm" placeholder="Search booking, customer, mobile…" aria-label="Search bookings" />
      <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">Ctrl + K</kbd>
    </form>
  );
}

function UserMenu({ name, role }: { name: string; role: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2.5 rounded-xl p-1.5 text-left hover:bg-white/10" aria-label="Account menu" aria-expanded={open}>
        <Avatar name={name} />
        <span className="hidden sm:block">
          <span className="block max-w-40 truncate text-sm font-semibold text-white">{name}</span>
          <span className="block text-xs text-slate-300">{role}</span>
        </span>
        <ChevronDown className="size-4" />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-48 animate-slide-up rounded-xl border border-slate-200 bg-white p-1.5 shadow-pop">
          <LogoutButton to="/admin/login" className="w-full" />
        </div>
      )}
    </div>
  );
}
