'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Camera, ShieldCheck } from 'lucide-react';
import { ApiClientError } from '@/lib/client/api';
import { Logo } from '@/components/layout/Brand';
import { AgentProfileFields, emptyAgentProfile, profilePayload } from '@/components/agent/ProfileFields';
import { Button, Card, Input, Notice } from '@/components/ui';

export default function AgentRegister() {
  const router = useRouter();
  const [acct, setAcct] = useState({ name: '', mobile: '', email: '', password: '' });
  const [profile, setProfile] = useState(emptyAgentProfile());
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setErrors({});
    if (!profile.base) {
      setErrors({ baseLat: 'Pick your base location' });
      return;
    }
    setBusy(true);
    const fd = new FormData();
    fd.set('data', JSON.stringify({ ...acct, ...profilePayload(profile) }));
    if (photo) fd.set('photo', photo);
    try {
      const res = await fetch('/api/agents/register', { method: 'POST', body: fd, credentials: 'same-origin' });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) throw new ApiClientError(res.status, json?.error?.code || 'error', json?.error?.message || 'Registration failed', json?.error?.fields);
      router.replace('/agent');
      router.refresh();
    } catch (x) {
      const ae = x as ApiClientError;
      setErr(ae.message);
      if (ae.fields) setErrors(ae.fields);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-gradient-to-b from-brand-50 to-slate-50">
      <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>
        <h1 className="text-center text-3xl font-bold">Become a Legalwing agent</h1>
        <p className="mx-auto mt-2 max-w-lg text-center text-slate-500">Get rent agreement jobs near you. Your account is reviewed by our team before you start receiving enquiries.</p>
        <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
          {err && <Notice tone="red">{err}</Notice>}
          <Card title="Account">
            <div className="flex flex-col gap-5 sm:flex-row">
              <label className="group relative grid size-24 shrink-0 cursor-pointer place-items-center self-center overflow-hidden rounded-2xl bg-slate-100 ring-2 ring-slate-200 hover:ring-brand-400 sm:self-start">
                {preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={preview} alt="Selected profile" className="size-full object-cover" />
                ) : (
                  <span className="flex flex-col items-center gap-1 text-xs text-slate-500">
                    <Camera className="size-6" /> Photo
                  </span>
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setPhoto(f);
                    if (preview) URL.revokeObjectURL(preview);
                    setPreview(f ? URL.createObjectURL(f) : null);
                  }}
                />
              </label>
              <div className="grid min-w-0 flex-1 gap-4 sm:grid-cols-2">
                <Input label="Full name" required autoComplete="name" value={acct.name} onChange={(e) => setAcct({ ...acct, name: e.target.value })} error={errors.name} />
                <Input label="Mobile" required type="tel" inputMode="numeric" autoComplete="tel" value={acct.mobile} onChange={(e) => setAcct({ ...acct, mobile: e.target.value })} error={errors.mobile} />
                <Input label="Email" required type="email" autoComplete="email" value={acct.email} onChange={(e) => setAcct({ ...acct, email: e.target.value })} error={errors.email} />
                <Input label="Password" required type="password" autoComplete="new-password" hint="8+ characters with a number" value={acct.password} onChange={(e) => setAcct({ ...acct, password: e.target.value })} error={errors.password} />
              </div>
            </div>
          </Card>
          <Card title="Service details">
            <AgentProfileFields value={profile} onChange={setProfile} errors={errors} />
          </Card>
          <Notice tone="blue" title="What happens next">
            <span className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" /> An admin verifies your details. Once approved you can switch to “Available” and nearby enquiries will reach you.
            </span>
          </Notice>
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            Submit for verification
          </Button>
          <p className="text-center text-sm text-slate-500">
            Already registered?{' '}
            <Link href="/agent/login" className="font-semibold text-brand-700 hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
