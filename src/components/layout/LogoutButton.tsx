'use client';

import { LogOut } from 'lucide-react';
import { api } from '@/lib/client/api';
import { cx } from '../ui';

export function LogoutButton({ to = '/', className, label = 'Sign out', dark }: { to?: string; className?: string; label?: string; dark?: boolean }) {
  return (
    <button
      onClick={async () => {
        await api('/api/auth/logout', { method: 'POST' }).catch(() => null);
        window.location.href = to;
      }}
      className={cx('inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium', dark ? 'text-slate-200 hover:bg-white/10 hover:text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900', className)}
    >
      <LogOut className="size-4" /> {label}
    </button>
  );
}
