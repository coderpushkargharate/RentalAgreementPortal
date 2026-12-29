'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { relative } from '@/lib/format';
import { cx } from '../ui';

type Data = { unread: number; items: { id: string; title: string; body: string; link?: string; readAt?: string; createdAt: string }[] };

export function NotificationBell({ align = 'right', light }: { align?: 'right' | 'left'; light?: boolean }) {
  const { data, reload } = useApi<Data>('/api/notifications?limit=15', { pollMs: 30_000 });
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);
  const markAll = async () => {
    await api('/api/notifications', { body: { all: true } }).catch(() => null);
    void reload();
  };
  const unread = data?.unread || 0;
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className={cx('relative rounded-xl p-2', light ? 'text-white hover:bg-white/10' : 'text-slate-600 hover:bg-slate-100')} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open}>
        <Bell className="size-5" />
        {unread > 0 && <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className={cx('absolute z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] animate-slide-up overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-pop', align === 'right' ? 'right-0' : 'left-0')}>
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-semibold">Notifications</p>
            {unread > 0 && (
              <button onClick={markAll} className="text-xs font-semibold text-brand-700 hover:underline">
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {!data?.items.length && <li className="px-4 py-8 text-center text-sm text-slate-500">No notifications yet.</li>}
            {data?.items.map((n) => {
              const body = (
                <div className={cx('px-4 py-3', !n.readAt && 'bg-brand-50/50')}>
                  <p className="text-sm font-medium text-slate-800">{n.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{n.body}</p>
                  <p className="mt-1 text-[11px] text-slate-400">{relative(n.createdAt)}</p>
                </div>
              );
              return (
                <li key={n.id} className="border-b border-slate-50 last:border-0">
                  {n.link ? (
                    <Link href={n.link} onClick={() => { setOpen(false); void api('/api/notifications', { body: { ids: [n.id] } }).then(reload).catch(() => null); }} className="block hover:bg-slate-50">
                      {body}
                    </Link>
                  ) : (
                    body
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
