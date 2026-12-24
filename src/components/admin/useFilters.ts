'use client';

import { useCallback, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/** Filters stored in the URL so lists are linkable and survive reloads. */
export function useFilters<K extends string>(keys: readonly K[]) {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const values = useMemo(() => Object.fromEntries(keys.map((k) => [k, sp.get(k) || ''])) as Record<K, string>, [sp, keys]);
  const page = Number(sp.get('page') || 1) || 1;
  const set = useCallback(
    (patch: Partial<Record<K | 'page', string | number>>) => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === '' || v == null) next.delete(k);
        else next.set(k, String(v));
      }
      if (!('page' in patch)) next.delete('page');
      router.replace(`${path}?${next.toString()}`, { scroll: false });
    },
    [sp, router, path],
  );
  const query = useMemo(() => {
    const q = new URLSearchParams();
    for (const k of keys) if (values[k]) q.set(k, values[k]);
    q.set('page', String(page));
    return q.toString();
  }, [values, page, keys]);
  return { values, page, set, query };
}
