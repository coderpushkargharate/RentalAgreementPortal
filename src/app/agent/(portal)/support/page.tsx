'use client';

import { Headset, Mail, MessageCircle, Phone } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { RowLink, ScreenHeader } from '@/components/agent/parts';
import { Card, ErrorState, Notice, PageSkeleton } from '@/components/ui';

type Config = { content: { supportPhone: string; supportEmail: string; faq: { q: string; a: string }[] } };

export default function Support() {
  const { data, error, reload } = useApi<Config>('/api/public/config');
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const { supportPhone: phone, supportEmail: email, faq } = data.content;
  const digits = phone.replace(/\D/g, '');
  return (
    <>
      <ScreenHeader title="Help & Support" />
      <div className="space-y-3">
        <div className="flex items-center gap-4 rounded-xl bg-brand-50 p-5"><Headset className="size-10 text-brand-600" /><div><p className="text-lg font-bold text-slate-900">Need Help?</p><p className="text-sm text-slate-700">Get support from the Legalwing team</p></div></div>
        {phone && <RowLink external href={`tel:${phone}`} icon={<Phone className="size-5" />} title="Call Support" sub={phone} />}
        {phone && <RowLink external href={`https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`} icon={<MessageCircle className="size-5" />} title="WhatsApp Support" sub="Chat with our team" />}
        {email && <RowLink external href={`mailto:${email}`} icon={<Mail className="size-5" />} title="Email Support" sub={email} />}
        {!phone && !email && <Notice tone="blue">Support contact details have not been added yet.</Notice>}
        {faq.length > 0 && <Card title="FAQs" padded={false}>{faq.map((x) => <details key={x.q} className="border-b border-slate-100 px-5 py-3.5 text-sm last:border-0"><summary className="cursor-pointer font-semibold text-slate-900">{x.q}</summary><p className="mt-2 text-slate-600">{x.a}</p></details>)}</Card>}
      </div>
    </>
  );
}
