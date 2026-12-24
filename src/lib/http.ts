import { NextResponse, type NextRequest } from 'next/server';
import { ZodError, type ZodType } from 'zod';

// Uniform JSON responses: { ok: true, data } | { ok: false, error: { code, message, fields? } }

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, fields?: Record<string, string>) => new ApiError(400, 'bad_request', msg, fields);
export const unauthorized = (msg = 'Please sign in to continue.') => new ApiError(401, 'unauthorized', msg);
export const forbidden = (msg = 'You do not have access to this.') => new ApiError(403, 'forbidden', msg);
export const notFound = (msg = 'Not found.') => new ApiError(404, 'not_found', msg);
export const conflict = (msg: string) => new ApiError(409, 'conflict', msg);
export const tooMany = (retryAfterSec: number) =>
  new ApiError(429, 'rate_limited', `Too many requests. Please try again in ${retryAfterSec > 90 ? `${Math.ceil(retryAfterSec / 60)} minutes` : `${retryAfterSec} seconds`}.`);

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, { ...init, headers: { 'Cache-Control': 'private, no-store', ...(init?.headers || {}) } });
}

export function zodFields(e: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of e.issues) {
    const key = issue.path.join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

export function errorResponse(e: unknown) {
  if (e instanceof ApiError) {
    const headers: Record<string, string> = { 'Cache-Control': 'private, no-store' };
    return NextResponse.json({ ok: false, error: { code: e.code, message: e.message, fields: e.fields } }, { status: e.status, headers });
  }
  if (e instanceof ZodError) {
    const fields = zodFields(e);
    const first = Object.values(fields)[0] || 'Invalid input';
    return NextResponse.json({ ok: false, error: { code: 'validation', message: first, fields } }, { status: 400 });
  }
  const err = e as { code?: number; name?: string; message?: string };
  if (err?.code === 11000) {
    return NextResponse.json({ ok: false, error: { code: 'duplicate', message: 'This record already exists.' } }, { status: 409 });
  }
  console.error('[api] unhandled error:', e);
  return NextResponse.json({ ok: false, error: { code: 'server_error', message: 'Something went wrong. Please try again.' } }, { status: 500 });
}

export type RouteCtx<P extends Record<string, string> = Record<string, string>> = { params: Promise<P> };

/** Wrap a route handler: errors become JSON responses with the right status. */
export function route<P extends Record<string, string> = Record<string, string>>(
  handler: (req: NextRequest, params: P) => Promise<Response>,
) {
  return async (req: NextRequest, ctx: RouteCtx<P>) => {
    try {
      const params = ctx?.params ? await ctx.params : ({} as P);
      return await handler(req, params);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export async function parseJson<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw badRequest('Request body must be valid JSON.');
  }
  return schema.parse(body);
}

export function parseQuery<T>(req: NextRequest, schema: ZodType<T>): T {
  const obj: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((v, k) => {
    obj[k] = v;
  });
  return schema.parse(obj);
}

export function clientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  return (fwd ? fwd.split(',')[0] : req.headers.get('x-real-ip') || 'unknown').trim();
}
