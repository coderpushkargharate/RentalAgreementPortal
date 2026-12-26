'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarDays, Check, Clock, MapPin, Navigation, X } from 'lucide-react';
import { api } from '@/lib/client/api';
import { PROPERTY_TYPE_LABELS, VISIT_SLOT_LABELS, type PropertyType } from '@/lib/constants';
import { date, inr } from '@/lib/format';
import { Badge, Button, useUi } from '../ui';
import { shareOnOpen } from './LiveLocation';

export type Offer = {
  id: string;
  enquiryId: string;
  /** The customer picked this agent: full details are visible before accepting. */
  chosen?: boolean;
  address?: string;
  customerMobile?: string;
  customerFirstName: string;
  area?: string;
  city: string;
  pinCode: string;
  propertyType: string;
  visitDate: string;
  visitSlot: 'morning' | 'afternoon' | 'evening';
  monthlyRent: number;
  durationMonths: number;
  requiredServices: string[];
  total: number;
  distanceKm?: number;
  etaMinutes?: number;
  expiresAt?: string;
};

function useCountdown(to?: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!to) return null;
  return Math.max(0, Math.floor((new Date(to).getTime() - now) / 1000));
}

export function OfferCard({ offer, onChange }: { offer: Offer; onChange: () => void }) {
  const router = useRouter();
  const { confirm, toast } = useUi();
  const [busy, setBusy] = useState<'accept' | 'reject' | null>(null);
  const left = useCountdown(offer.expiresAt);
  const expired = left === 0;

  async function accept() {
    setBusy('accept');
    try {
      await api(`/api/enquiries/${offer.id}/accept`, { method: 'POST' });
      shareOnOpen(offer.id);
      toast(`You got ${offer.enquiryId}!`);
      router.push(`/agent/enquiries/${offer.id}`);
    } catch (e) {
      toast((e as Error).message, 'error');
      onChange();
    } finally {
      setBusy(null);
    }
  }
  async function reject() {
    const r = await confirm({ title: `Decline ${offer.enquiryId}?`, body: 'The job will go to the next nearest agent.', confirmLabel: 'Decline', danger: true, reason: { label: 'Reason', required: true } });
    if (!r.ok) return;
    setBusy('reject');
    try {
      await api(`/api/enquiries/${offer.id}/reject`, { body: { reason: r.reason } });
      toast('Offer declined');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(null);
      onChange();
    }
  }

  return (
    <article className="card animate-slide-up overflow-hidden border-slate-200">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
        <span className="text-sm font-bold text-slate-900">{offer.enquiryId} · Rent Agreement</span>
        {left != null && (
          <Badge tone={left < 60 ? 'red' : 'amber'}>
            <Clock className="size-3" /> {expired ? 'Expired' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
          </Badge>
        )}
      </div>
      <div className="space-y-2.5 p-4">
        {offer.chosen && <Badge tone="green">The customer chose you</Badge>}
        <p className="flex items-start gap-2 text-[15px] font-semibold text-slate-900">
          <MapPin className="mt-0.5 size-4 shrink-0 text-brand-600" />
          {[offer.address, offer.area, offer.city].filter(Boolean).join(', ')} – {offer.pinCode}
        </p>
        <div className="flex flex-wrap gap-2 text-sm text-slate-600">
          {offer.distanceKm != null && (
            <Badge tone="brand">
              <Navigation className="size-3" /> {offer.distanceKm} km{offer.etaMinutes ? ` · ~${offer.etaMinutes} min` : ''}
            </Badge>
          )}
          <Badge>{PROPERTY_TYPE_LABELS[offer.propertyType as PropertyType]}</Badge>
          <Badge>
            <CalendarDays className="size-3" /> {date(offer.visitDate)} · {VISIT_SLOT_LABELS[offer.visitSlot]}
          </Badge>
        </div>
        <p className="text-sm text-slate-600">
          {offer.customerFirstName} · Rent {inr(offer.monthlyRent)} · {offer.durationMonths} months
          {offer.total > 0 && <> · Fee {inr(offer.total)}</>}
        </p>
        {offer.chosen ? (
          <p className="flex flex-wrap gap-x-4 text-sm font-semibold text-brand-700">
            {offer.customerMobile && <a href={`tel:+91${offer.customerMobile}`} className="hover:underline">Call {offer.customerMobile}</a>}
            <Link href={`/agent/enquiries/${offer.id}`} className="hover:underline">Full details and map</Link>
          </p>
        ) : (
          <p className="text-xs text-slate-500">Exact address and contact details are shown after you accept.</p>
        )}
        <p className="text-xs text-slate-500">Accepting shares your live location with this customer. You can stop it any time.</p>
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-slate-100 p-3">
        <Button variant="reject" onClick={reject} loading={busy === 'reject'} disabled={Boolean(busy)}>
          <X className="size-4" /> Reject
        </Button>
        <Button variant="success" onClick={accept} loading={busy === 'accept'} disabled={Boolean(busy) || expired}>
          <Check className="size-4" /> Accept
        </Button>
      </div>
    </article>
  );
}
