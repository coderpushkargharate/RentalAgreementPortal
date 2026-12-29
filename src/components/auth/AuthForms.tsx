'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, Smartphone } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { Button, Input, Notice } from '../ui';

function safeNext(next: string | null, fallback: string, prefix: string) {
  // Only same-site relative paths inside the right area (no open redirects).
  if (next && next.startsWith(prefix) && !next.startsWith('//')) return next;
  return fallback;
}

export function LoginForm({ portal, onSuccess }: { portal: 'customer' | 'agent' | 'admin'; onSuccess?: () => void }) {
  const router = useRouter();
  const params = useSearchParams();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const home = portal === 'admin' ? '/admin' : portal === 'agent' ? '/agent' : '/account';
  const prefix = portal === 'admin' ? '/admin' : portal === 'agent' ? '/agent' : '/';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api('/api/auth/login', { body: { portal, identifier, password } });
      if (onSuccess) onSuccess();
      else {
        router.replace(safeNext(params.get('next'), home, prefix));
        router.refresh();
      }
    } catch (e) {
      const wrong = (e as ApiClientError).code === 'invalid_credentials' && !onSuccess;
      setErr((e as Error).message + (wrong ? ' Also check that the right tab is selected above: Customer, Agent or Admin.' : ''));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {err && <Notice tone="red">{err}</Notice>}
      <Input
        label={portal === 'admin' ? 'Email' : 'Mobile number or email'}
        autoComplete="username"
        inputMode={portal === 'admin' ? 'email' : 'text'}
        value={identifier}
        onChange={(e) => setIdentifier(e.target.value)}
        required
        placeholder={portal === 'admin' ? 'you@company.com' : '98765 43210'}
      />
      <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!identifier || !password}>
        Sign in
      </Button>
    </form>
  );
}

/** Customer sign-up with OTP verification when a provider is configured. */
export function RegisterForm({ onSuccess, compact, defaults }: { onSuccess?: () => void; compact?: boolean; defaults?: { name: string; mobile: string } }) {
  const router = useRouter();
  const params = useSearchParams();
  const [otpRequired, setOtpRequired] = useState<boolean | null>(null);
  const [f, setF] = useState({ name: defaults?.name || '', mobile: defaults?.mobile || '', email: '', password: '' });
  const [otp, setOtp] = useState({ sent: false, code: '', proof: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  useEffect(() => {
    api<{ otpRequired: boolean }>('/api/public/config')
      .then((c) => setOtpRequired(c.otpRequired))
      .catch(() => setOtpRequired(false));
  }, []);

  async function sendOtp() {
    setBusy(true);
    setErr(null);
    try {
      await api('/api/auth/otp/send', { body: { mobile: f.mobile, purpose: 'register' } });
      setOtp((o) => ({ ...o, sent: true }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function verifyOtp() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ proof: string }>('/api/auth/otp/verify', { body: { mobile: f.mobile, purpose: 'register', code: otp.code } });
      setOtp((o) => ({ ...o, proof: r.proof }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setFields({});
    try {
      await api('/api/auth/register', { body: { ...f, email: f.email || undefined, otpProof: otp.proof || undefined } });
      if (onSuccess) onSuccess();
      else {
        router.replace(safeNext(params.get('next'), '/account', '/'));
        router.refresh();
      }
    } catch (e) {
      const ae = e as ApiClientError;
      setErr(ae.message);
      if (ae.fields) setFields(ae.fields);
    } finally {
      setBusy(false);
    }
  }

  const needVerify = otpRequired && !otp.proof;
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {err && <Notice tone="red">{err}</Notice>}
      <div className={compact ? 'grid gap-4 sm:grid-cols-2' : 'space-y-4'}>
        <Input label="Full name" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} error={fields.name} required />
        <Input label="Mobile number" type="tel" inputMode="numeric" autoComplete="tel" placeholder="10-digit mobile" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} error={fields.mobile} required disabled={Boolean(otp.proof)} />
        <Input label="Email (optional)" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} error={fields.email} />
        <Input label="Create password" type="password" autoComplete="new-password" hint="At least 8 characters with a number" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} error={fields.password} required />
      </div>
      {otpRequired && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-700">
            <Smartphone className="size-4 text-brand-600" /> Verify your mobile number
          </p>
          {otp.proof ? (
            <Notice tone="green">Mobile number verified.</Notice>
          ) : !otp.sent ? (
            <Button type="button" variant="secondary" onClick={sendOtp} loading={busy} disabled={f.mobile.replace(/\D/g, '').length < 10}>
              Send OTP
            </Button>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <Input label="6-digit OTP" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp.code} onChange={(e) => setOtp({ ...otp, code: e.target.value.replace(/\D/g, '') })} className="flex-1" />
              <Button type="button" onClick={verifyOtp} loading={busy} disabled={otp.code.length !== 6}>
                <KeyRound className="size-4" /> Verify
              </Button>
              <Button type="button" variant="ghost" onClick={sendOtp} disabled={busy}>
                Resend
              </Button>
            </div>
          )}
        </div>
      )}
      <Button type="submit" size="lg" className="w-full" loading={busy && !needVerify} disabled={Boolean(needVerify) || otpRequired === null}>
        Create account
      </Button>
      {!compact && (
        <p className="text-center text-sm text-slate-500">
          Already registered?{' '}
          <Link href="/login" className="font-semibold text-brand-700 hover:underline">
            Sign in
          </Link>
        </p>
      )}
    </form>
  );
}
