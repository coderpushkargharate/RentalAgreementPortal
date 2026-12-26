'use client';

import { useState } from 'react';
import { HandCoins, Wallet } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { date, inr, titleCase } from '@/lib/format';
import { ScreenHeader } from '@/components/agent/parts';
import { Badge, Button, Card, EmptyState, ErrorState, Input, Modal, PageSkeleton, useAction } from '@/components/ui';

type Data = { balance: { earned: number; paid: number; requested: number; available: number }; items: { id: string; amount: number; status: string; upiId: string; reference?: string; note?: string; createdAt: string }[] };

export default function WalletPage() {
  const { data, error, reload } = useApi<Data>('/api/agent/payouts');
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  const [upi, setUpi] = useState('');
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const b = data.balance;
  return (
    <>
      <ScreenHeader title="Payout & Wallet" />
      <div className="space-y-4">
        <div className="rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white">
          <div className="flex items-start justify-between"><div><p className="text-sm">Available for Payout</p><p className="font-display text-3xl font-extrabold">{inr(b.available)}</p></div><Wallet className="size-9" /></div>
          <Button variant="outline" className="mt-4 w-full border-white text-brand-700" disabled={b.available < 1 || b.requested > 0} onClick={() => { setUpi(upi || data.items[0]?.upiId || ''); setOpen(true); }}>{b.requested > 0 ? `${inr(b.requested)} requested` : 'Request Payout'}</Button>
        </div>
        <Card title="Earnings Summary" padded={false}>
          <dl className="divide-y divide-slate-100 text-sm">
            {([['Total earned', b.earned], ['Total paid', b.paid], ['Requested', b.requested]] as const).map(([k, v]) => <div key={k} className="flex justify-between px-5 py-3"><dt>{k}</dt><dd className="font-bold">{inr(v)}</dd></div>)}
          </dl>
        </Card>
        <Card title="Payout History" padded={false}>
          {data.items.length ? (
            <ul className="divide-y divide-slate-100">
              {data.items.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <span className="min-w-0 flex-1"><strong className="block text-base">{inr(p.amount)}</strong><span className="text-slate-600">{date(p.createdAt)} · {p.upiId}</span>{(p.reference || p.note) && <span className="block text-slate-600">{p.reference ? `Ref: ${p.reference}` : p.note}</span>}</span>
                  <Badge tone={p.status === 'paid' ? 'green' : p.status === 'requested' ? 'amber' : 'red'}>{titleCase(p.status)}</Badge>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No payouts yet" icon={<HandCoins className="size-6" />} />}
        </Card>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={`Request ${inr(b.available)}`} size="sm" footer={<Button loading={busy === 'req'} disabled={!upi.trim()} onClick={async () => { const r = await run('req', () => api('/api/agent/payouts', { body: { upiId: upi } }), 'Payout requested'); if (r) { setOpen(false); reload(); } }}>Send request</Button>}>
        <Input label="Your UPI ID" placeholder="name@bank" value={upi} onChange={(e) => setUpi(e.target.value)} hint="The Legalwing team transfers the amount to this UPI ID." />
      </Modal>
    </>
  );
}
