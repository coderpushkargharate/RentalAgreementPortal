'use client';

import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { EXPENSE_CATEGORIES } from '@/lib/constants';
import { inr, titleCase } from '@/lib/format';
import { Button, Card, EmptyState, ErrorState, Input, PageHeader, PageSkeleton, Select, StatCard, useUi } from '@/components/ui';

type Data = { month: string; total: number; byCategory: Record<string, number>; items: { id: string; day: string; category: string; amount: number; note?: string; agentName: string | null }[] };
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export default function Expenses() {
  const { toast, confirm } = useUi();
  const [now] = useState(today);
  const [month, setMonth] = useState(now.slice(0, 7));
  const empty = { day: now, category: 'travel', amount: '', note: '', agentId: '' };
  const [f, setF] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { data, error, reload } = useApi<Data>(`/api/admin/expenses?month=${month}`);
  const team = useApi<{ items: { id: string; name?: string }[] }>('/api/admin/agents?pageSize=100');

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await api('/api/admin/expenses', { body: { ...f, amount: Number(f.amount), agentId: f.agentId || undefined, note: f.note || undefined } });
      toast('Expense added');
      setF({ ...empty, day: f.day });
      if (f.day.slice(0, 7) === month) void reload();
      else setMonth(f.day.slice(0, 7));
    } catch (x) {
      setErrors((x as ApiClientError).fields || {});
      toast((x as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string, amount: number) {
    const r = await confirm({ title: `Delete this ${inr(amount)} expense?`, confirmLabel: 'Delete', danger: true });
    if (!r.ok) return;
    try {
      await api(`/api/admin/expenses/${id}`, { method: 'DELETE' });
      void reload();
    } catch (x) {
      toast((x as Error).message, 'error');
    }
  }
  const top = Object.entries(data?.byCategory || {}).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <PageHeader title="Expenses" subtitle="Office and field costs by month." actions={<input type="month" className="input w-auto" aria-label="Month" max={now.slice(0, 7)} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />} />
      <div className="grid items-start gap-5 xl:grid-cols-[340px_1fr]">
        <Card title="Add expense">
          <form onSubmit={add} className="space-y-4">
            <Input label="Date" type="date" required max={now} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} error={errors.day} />
            <Select label="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</Select>
            <Input label="Amount (₹)" type="number" min={1} required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} error={errors.amount} />
            <Select label="Executive (optional)" value={f.agentId} onChange={(e) => setF({ ...f, agentId: e.target.value })}><option value="">Not linked</option>{team.data?.items.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
            <Input label="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} error={errors.note} />
            <Button className="w-full" loading={busy}><Plus className="size-4" /> Add expense</Button>
          </form>
        </Card>
        {error ? <ErrorState message={error.message} onRetry={reload} /> : !data ? <PageSkeleton /> : (
          <div className="min-w-0 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><StatCard label="Total this month" value={inr(data.total)} />{top.slice(0, 3).map(([k, v]) => <StatCard key={k} label={titleCase(k)} value={inr(v)} />)}</div>
            <div className="card overflow-hidden">{data.items.length ? (
              <div className="table-wrap"><table className="data-table"><thead><tr><th>Date</th><th>Category</th><th>Executive</th><th>Note</th><th className="text-right">Amount</th><th /></tr></thead>
                <tbody>{data.items.map((x) => <tr key={x.id}><td className="whitespace-nowrap">{x.day.split('-').reverse().join('/')}</td><td>{titleCase(x.category)}</td><td>{x.agentName || '—'}</td><td>{x.note || '—'}</td><td className="text-right font-semibold">{inr(x.amount)}</td><td><button type="button" className="rounded-lg p-2 text-slate-500 hover:text-rose-600" aria-label="Delete expense" onClick={() => remove(x.id, x.amount)}><Trash2 className="size-4" /></button></td></tr>)}</tbody>
              </table></div>
            ) : <EmptyState title="No expenses this month" />}</div>
          </div>
        )}
      </div>
    </>
  );
}
