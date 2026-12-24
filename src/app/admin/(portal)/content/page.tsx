'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { useApi, useFormInit } from '@/lib/client/hooks';
import { Button, Card, ErrorState, Input, PageHeader, PageSkeleton, Textarea, useUi } from '@/components/ui';

type Content = { brandName: string; heroTitle: string; heroSubtitle: string; supportPhone: string; supportEmail: string; serviceCities: string; aboutText: string; faq: { q: string; a: string }[]; disclaimer: string };

export default function ContentPage() {
  const { toast } = useUi();
  const { data, error, loading, reload } = useApi<Content>('/api/admin/content');
  const [c, setC] = useFormInit(data, (d) => d);
  const [busy, setBusy] = useState(false);
  if (loading && !c) return <PageSkeleton />;
  if (error || !c) return <ErrorState message={error?.message} onRetry={reload} />;
  const set = (p: Partial<Content>) => setC({ ...c, ...p });

  async function save() {
    setBusy(true);
    try {
      await api('/api/admin/content', { method: 'PUT', body: c });
      toast('Website content published');
    } catch (e) {
      toast((e as ApiClientError).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Website content" subtitle="Edit the public home page text, FAQ and footer." actions={<Button onClick={save} loading={busy}>Publish changes</Button>} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Hero & brand">
          <div className="space-y-4">
            <Input label="Brand name" value={c.brandName} onChange={(e) => set({ brandName: e.target.value })} maxLength={60} />
            <Input label="Headline" value={c.heroTitle} onChange={(e) => set({ heroTitle: e.target.value })} maxLength={160} />
            <Textarea label="Sub-headline" value={c.heroSubtitle} onChange={(e) => set({ heroSubtitle: e.target.value })} maxLength={400} />
            <Input label="Service cities" value={c.serviceCities} onChange={(e) => set({ serviceCities: e.target.value })} placeholder="Pune, Mumbai, Thane" />
          </div>
        </Card>
        <Card title="Contact & legal">
          <div className="space-y-4">
            <Input label="Support phone" value={c.supportPhone} onChange={(e) => set({ supportPhone: e.target.value })} />
            <Input label="Support email" type="email" value={c.supportEmail} onChange={(e) => set({ supportEmail: e.target.value })} />
            <Textarea label="About text" rows={4} value={c.aboutText} onChange={(e) => set({ aboutText: e.target.value })} maxLength={3000} />
            <Textarea label="Footer disclaimer" rows={4} value={c.disclaimer} onChange={(e) => set({ disclaimer: e.target.value })} maxLength={2000} />
          </div>
        </Card>
      </div>
      <Card className="mt-5" title="FAQ" action={<Button size="sm" variant="outline" disabled={c.faq.length >= 30} onClick={() => set({ faq: [...c.faq, { q: '', a: '' }] })}><Plus className="size-4" /> Add question</Button>}>
        <div className="space-y-4">
          {c.faq.map((f, i) => (
            <div key={i} className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-[1fr_auto]">
              <div className="space-y-3">
                <Input label={`Question ${i + 1}`} value={f.q} onChange={(e) => set({ faq: c.faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)) })} />
                <Textarea label="Answer" value={f.a} onChange={(e) => set({ faq: c.faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)) })} />
              </div>
              <button className="self-start rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => set({ faq: c.faq.filter((_, j) => j !== i) })} aria-label={`Remove question ${i + 1}`}>
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
          {!c.faq.length && <p className="text-sm text-slate-500">No FAQ entries.</p>}
        </div>
      </Card>
    </>
  );
}
