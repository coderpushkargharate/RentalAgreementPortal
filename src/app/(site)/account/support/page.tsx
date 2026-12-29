import type { Metadata } from 'next';
import { Mail, Phone } from 'lucide-react';
import { Card, Notice, PageHeader } from '@/components/ui';
import { publicData } from '@/lib/public-data';

export const metadata: Metadata = { title: 'Support' };

export default async function SupportPage() {
  const { content: c } = await publicData();
  const row = 'flex items-center gap-3 rounded-xl border border-slate-200 p-4 font-semibold text-slate-900 hover:border-brand-400';
  return (
    <>
      <PageHeader title="Support" subtitle="Keep your booking ID ready so we can help faster." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Contact us">
          <div className="space-y-3">
            {c.supportPhone && <a className={row} href={`tel:${c.supportPhone}`}><Phone className="size-5 text-brand-600" /> {c.supportPhone}</a>}
            {c.supportEmail && <a className={row} href={`mailto:${c.supportEmail}`}><Mail className="size-5 text-brand-600" /> {c.supportEmail}</a>}
            {!c.supportPhone && !c.supportEmail && <Notice>Support contact details will be added shortly. Until then, please call the executive from your booking page.</Notice>}
          </div>
        </Card>
        {c.faq.length > 0 && <Card title="Common questions"><div className="divide-y divide-slate-100">{c.faq.map((f) => <details key={f.q} className="py-3"><summary className="cursor-pointer font-semibold text-slate-900">{f.q}</summary><p className="mt-2 text-sm whitespace-pre-line text-slate-600">{f.a}</p></details>)}</div></Card>}
      </div>
    </>
  );
}
