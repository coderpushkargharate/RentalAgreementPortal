'use client';

import { useState } from 'react';
import { FileText, Pencil, Plus, ShieldCheck, Star, Trash2 } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { date, relative } from '@/lib/format';
import { Badge, Button, Card, Checkbox, EmptyState, ErrorState, Input, Modal, Notice, PageHeader, Select, Skeleton, Textarea, useUi } from '@/components/ui';

type Tpl = { id: string; name: string; description?: string; state?: string; agreementType: string; body: string; version: number; legalReviewStatus: string; reviewedBy?: string; reviewedAt?: string; active: boolean; isDefault: boolean; updatedAt: string };
const blank = { name: '', description: '', state: '', agreementType: 'leave_and_license', body: '', isDefault: false, active: true };

export default function Templates() {
  const { toast, confirm } = useUi();
  const { data, error, loading, reload } = useApi<{ items: Tpl[]; placeholders: string[] }>('/api/admin/templates');
  const me = useApi<{ adminRole?: string }>('/api/auth/me');
  const [edit, setEdit] = useState<{ id?: string; original?: string; f: typeof blank } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const superAdmin = me.data?.adminRole === 'super_admin';

  async function save() {
    if (!edit) return;
    setBusy(true);
    setErrors({});
    try {
      if (edit.id) await api(`/api/admin/templates/${edit.id}`, { method: 'PATCH', body: { ...edit.f, body: edit.f.body } });
      else await api('/api/admin/templates', { body: edit.f });
      toast(edit.id && edit.original !== edit.f.body ? 'Saved as a new version — pending legal review' : 'Template saved');
      setEdit(null);
      void reload();
    } catch (e) {
      const ae = e as ApiClientError;
      if (ae.fields) setErrors(ae.fields);
      toast(ae.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function review(t: Tpl, status: 'approved' | 'pending_legal_review') {
    const r = await confirm({
      title: status === 'approved' ? `Mark “${t.name}” v${t.version} as legally reviewed?` : 'Revert to pending legal review?',
      body: status === 'approved' ? 'Record who (lawyer / firm) reviewed this exact version. Any later wording change resets it to pending.' : undefined,
      confirmLabel: status === 'approved' ? 'Record review' : 'Revert',
      reason: { label: status === 'approved' ? 'Reviewed by (name of advocate / firm)' : 'Reason', required: true },
    });
    if (!r.ok) return;
    try {
      await api(`/api/admin/templates/${t.id}`, { method: 'PATCH', body: { legalReview: { status, reviewedBy: r.reason } } });
      toast('Legal review status updated');
      void reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  const set = (p: Partial<typeof blank>) => edit && setEdit({ ...edit, f: { ...edit.f, ...p } });

  return (
    <>
      <PageHeader title="Agreement templates" subtitle="Wording used to prepare agreement PDFs. Every template starts as pending legal review." actions={<Button onClick={() => setEdit({ f: { ...blank } })}><Plus className="size-4" /> New template</Button>} />
      <Notice tone="amber" className="mb-5" title="Legal review">
        Template wording must be reviewed by a qualified advocate for each state before being relied upon. Documents generated from a template pending review show that status to agents and customers.
      </Notice>
      {loading && !data ? (
        <Skeleton className="h-40" />
      ) : error ? (
        <Card><ErrorState message={error.message} onRetry={reload} /></Card>
      ) : !data?.items.length ? (
        <Card><EmptyState title="No templates" body="Create a template, or run the base seed script to add the starter template." icon={<FileText className="size-6" />} /></Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.items.map((t) => (
            <Card key={t.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 font-semibold">{t.name} {t.isDefault && <Star className="size-4 fill-accent-400 text-accent-400" aria-label="Default" />}</h3>
                  <p className="text-xs text-slate-500">v{t.version} · {t.agreementType.replace(/_/g, ' ')}{t.state ? ` · ${t.state}` : ''} · updated {relative(t.updatedAt)}</p>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Badge tone={t.legalReviewStatus === 'approved' ? 'green' : 'amber'}>{t.legalReviewStatus === 'approved' ? 'Legally reviewed' : 'Pending legal review'}</Badge>
                  {!t.active && <Badge>inactive</Badge>}
                </div>
              </div>
              {t.description && <p className="mt-2 text-sm text-slate-600">{t.description}</p>}
              {t.reviewedBy && <p className="mt-2 text-xs text-emerald-700">Reviewed by {t.reviewedBy} on {date(t.reviewedAt)}</p>}
              <pre className="mt-3 max-h-40 overflow-auto rounded-xl bg-slate-50 p-3 text-xs whitespace-pre-wrap text-slate-600">{t.body.slice(0, 800)}{t.body.length > 800 ? '…' : ''}</pre>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setEdit({ id: t.id, original: t.body, f: { name: t.name, description: t.description || '', state: t.state || '', agreementType: t.agreementType, body: t.body, isDefault: t.isDefault, active: t.active } })}>
                  <Pencil className="size-3.5" /> Edit
                </Button>
                {superAdmin && t.legalReviewStatus !== 'approved' && <Button size="sm" variant="secondary" onClick={() => review(t, 'approved')}><ShieldCheck className="size-3.5" /> Record legal review</Button>}
                {superAdmin && t.legalReviewStatus === 'approved' && <Button size="sm" variant="ghost" onClick={() => review(t, 'pending_legal_review')}>Revert review</Button>}
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-rose-600"
                  onClick={async () => {
                    const r = await confirm({ title: 'Delete template?', body: 'Existing agreements keep their generated PDFs.', danger: true, confirmLabel: 'Delete' });
                    if (r.ok) api(`/api/admin/templates/${t.id}`, { method: 'DELETE' }).then(() => { toast('Template deleted'); void reload(); }).catch((e) => toast(e.message, 'error'));
                  }}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} size="lg" title={edit?.id ? 'Edit template' : 'New template'} footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></>}>
        {edit && (
          <div className="space-y-4">
            {edit.id && edit.original !== edit.f.body && <Notice tone="amber">Changing the wording creates version {(data?.items.find((t) => t.id === edit.id)?.version || 1) + 1} and resets legal review to pending.</Notice>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Name" required value={edit.f.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} />
              <Input label="State (optional)" placeholder="Maharashtra" value={edit.f.state} onChange={(e) => set({ state: e.target.value })} />
              <Select label="Type" value={edit.f.agreementType} onChange={(e) => set({ agreementType: e.target.value })}>
                <option value="leave_and_license">Leave and License</option>
                <option value="rent_agreement">Rent agreement</option>
              </Select>
              <Input label="Description" value={edit.f.description} onChange={(e) => set({ description: e.target.value })} />
            </div>
            <Textarea label="Template body" rows={16} className="font-mono" value={edit.f.body} onChange={(e) => set({ body: e.target.value })} error={errors.body} hint="Lines starting with “## ” become headings. Use {{placeholders}} below." />
            {data?.placeholders && (
              <div className="flex flex-wrap gap-1">
                {data.placeholders.map((p) => (
                  <button key={p} type="button" onClick={() => set({ body: `${edit.f.body}{{${p}}}` })} className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 hover:bg-brand-100">
                    {`{{${p}}}`}
                  </button>
                ))}
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <Checkbox checked={edit.f.isDefault} onChange={(v) => set({ isDefault: v })} label="Default template" />
              <Checkbox checked={edit.f.active} onChange={(v) => set({ active: v })} label="Active (agents can use it)" />
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
