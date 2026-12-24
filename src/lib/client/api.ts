'use client';

// Browser-side helper for our JSON API ({ ok, data } | { ok: false, error }).

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

type Opts = { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal };

export async function api<T = unknown>(url: string, opts: Opts = {}): Promise<T> {
  const init: RequestInit = { method: opts.method || (opts.body || opts.form ? 'POST' : 'GET'), credentials: 'same-origin', signal: opts.signal, cache: 'no-store' };
  if (opts.form) init.body = opts.form;
  else if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body);
    init.headers = { 'Content-Type': 'application/json' };
  }
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiClientError(0, 'network', 'Network error. Check your internet connection and try again.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    const err = json?.error || {};
    if (res.status === 401 && typeof window !== 'undefined' && !url.startsWith('/api/auth/')) {
      // Session expired: send the user to the right sign-in page.
      const p = window.location.pathname;
      const login = p.startsWith('/admin') ? '/admin/login' : p.startsWith('/agent') ? '/agent/login' : '/login';
      // Full navigation (not client routing) so server layouts re-read the cleared session.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      if (p !== login) window.location.href = `${login}?next=${encodeURIComponent(p)}`;
    }
    throw new ApiClientError(res.status, err.code || 'error', err.message || `Request failed (${res.status})`, err.fields);
  }
  return json.data as T;
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 10)}`;
}
