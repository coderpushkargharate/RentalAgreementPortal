'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';

export function MobileMenu({ links }: { links: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="md:hidden">
      <button onClick={() => setOpen((o) => !o)} className="rounded-xl p-2 text-slate-600 hover:bg-slate-100" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>
      {open && (
        <nav className="absolute inset-x-0 top-16 animate-slide-up border-b border-slate-200 bg-white px-4 py-3 shadow-pop" aria-label="Mobile">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-3 text-[15px] font-medium text-slate-700 hover:bg-slate-50">
              {l.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
