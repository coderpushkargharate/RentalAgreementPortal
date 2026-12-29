'use client';

import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { inr } from '@/lib/format';
import { Badge, Button, Card, Checkbox, EmptyState, ErrorState, Input, Modal, PageHeader, Skeleton, Textarea, useUi } from '@/components/ui';

type Item = { id: string; code: string; name: string; description?: string; price: number; mrp?: number; priceNote?: string; active: boolean; sortOrder: number };
const blank = { code: '', name: '', description: '', price: '', mrp: '', priceNote: '', active: true, sortOrder: '0' };

export default function Pricing() {
  const { toast } = useUi();
  const { data, error, loading, reload } = useApi<Item[]>('/api/admin/pricing');
  const [edit, setEdit] = useState<{ id?: string; f: typeof blank } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!edit) return;
    setBusy(true);
    setErrors({});
    const f = edit.f;
    const body = { name: f.name, description: f.description, price: Number(f.price), mrp: Number(f.mrp || 0), priceNote: f.priceNote, active: f.active, sortOrder: Number(f.sortOrder) };
    try {
      if (edit.id) await api(`/api/admin/pricing/${edit.id}`, { method: 'PATCH', body });
      else await api('/api/admin/pricing', { body: { ...body, code: f.code } });
      toast('Pricing saved. Applies to new enquiries.');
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

  const set = (p: Partial<typeof blank>) => edit && setEdit({ ...edit, f: { ...edit.f, ...p } });

  return (
    <>
      <PageHeader title="Service pricing" subtitle="Services customers can select. Each enquiry keeps the price shown at booking." actions={<Button onClick={() => setEdit({ f: { ...blank } })}><Plus className="size-4" /> Add service</Button>} />
      <Card padded={false}>
        {loading && !data ? (
          <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : error ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : !data?.length ? (
          <EmptyState title="No services yet" body="Add the services you offer (e.g. agreement drafting, e-stamping, registration assistance)." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Service</th><th>Code</th><th>Price</th><th>Status</th><th>Order</th><th /></tr></thead>
              <tbody>
                {data.map((p) => (
                  <tr key={p.id}>
                    <td><span className="font-semibold">{p.name}</span><span className="block max-w-md truncate text-xs text-slate-500">{p.description}</span></td>
                    <td><code className="text-xs">{p.code}</code></td>
                    <td>{inr(p.price)}{p.mrp && p.mrp > p.price ? <s className="ml-1.5 text-xs text-slate-500">{inr(p.mrp)}</s> : null}<span className="block text-xs text-slate-500">{p.priceNote}</span></td>
                    <td><Badge tone={p.active ? 'green' : 'slate'}>{p.active ? 'active' : 'hidden'}</Badge></td>
                    <td>{p.sortOrder}</td>
                    <td className="text-right">
                      <Button size="sm" variant="ghost" onClick={() => setEdit({ id: p.id, f: { code: p.code, name: p.name, description: p.description || '', price: String(p.price), mrp: p.mrp ? String(p.mrp) : '', priceNote: p.priceNote || '', active: p.active, sortOrder: String(p.sortOrder) } })}>
                        <Pencil className="size-3.5" /> Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? 'Edit service' : 'Add service'} footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></>}>
        {edit && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Code" required disabled={Boolean(edit.id)} hint="Permanent id, e.g. drafting" value={edit.f.code} onChange={(e) => set({ code: e.target.value })} error={errors.code} />
            <Input label="Name" required value={edit.f.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} />
            <Textarea className="sm:col-span-2" label="Description" value={edit.f.description} onChange={(e) => set({ description: e.target.value })} />
            <Input label="Price (₹)" required type="number" min={0} value={edit.f.price} onChange={(e) => set({ price: e.target.value })} error={errors.price} />
            <Input label="Original price (₹, optional)" type="number" min={0} hint="Shown struck through. Use only a price you really charged." value={edit.f.mrp} onChange={(e) => set({ mrp: e.target.value })} error={errors.mrp} />
            <Input label="Sort order" type="number" value={edit.f.sortOrder} onChange={(e) => set({ sortOrder: e.target.value })} />
            <Input className="sm:col-span-2" label="Price note" placeholder="e.g. Govt. stamp duty extra at actuals" value={edit.f.priceNote} onChange={(e) => set({ priceNote: e.target.value })} />
            <div className="sm:col-span-2"><Checkbox checked={edit.f.active} onChange={(v) => set({ active: v })} label="Visible to customers" /></div>
          </div>
        )}
      </Modal>
    </>
  );
}
