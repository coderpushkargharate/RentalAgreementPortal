'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiClientError } from './api';

type State<T> = { url: string | null; data: T | null; error: ApiClientError | null };

/**
 * Fetch JSON from our API with loading / error state and optional polling.
 * - `data` belongs to the current URL only (never shows another record's data).
 * - A failed background refresh keeps the last good data instead of
 *   replacing the page with an error.
 */
export function useApi<T>(url: string | null, opts: { pollMs?: number } = {}) {
  const [state, setState] = useState<State<T>>({ url: null, data: null, error: null });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    api<T>(url).then(
      (d) => alive && setState({ url, data: d, error: null }),
      (e: ApiClientError) => {
        if (!alive || e.name === 'AbortError') return;
        setState((s) => (s.url === url && s.data !== null ? s : { url, data: null, error: e }));
      },
    );
    return () => {
      alive = false;
    };
  }, [url, tick]);

  useEffect(() => {
    if (!url || !opts.pollMs) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') setTick((n) => n + 1);
    }, opts.pollMs);
    return () => clearInterval(t);
  }, [url, opts.pollMs]);

  const current = state.url === url;
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: Boolean(url) && !current,
    reload,
  };
}

/**
 * Initialise editable form state once from loaded data. Later refreshes of
 * `data` (polling, reload after save) never overwrite what the user is typing.
 */
export function useFormInit<D, F>(data: D | null | undefined, init: (d: D) => F): [F | null, (f: F) => void] {
  const [form, setForm] = useState<F | null>(null);
  if (data && form === null) setForm(init(data));
  return [form, setForm];
}

/** Debounce a changing value. */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
