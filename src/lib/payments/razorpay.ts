import { createHmac, timingSafeEqual } from 'node:crypto';
import { Enquiry, type EnquiryDoc } from '@/models/Enquiry';
import type { Actor } from '../auth/guard';
import { env } from '../env';
import { ApiError, badRequest, conflict, forbidden } from '../http';
import { inr } from '../format';
import { logActivity } from '../enquiry/activity';
import { loadForActor } from '../enquiry/service';
import { adminRecipients, notify } from '../notifications/service';

// Razorpay Standard Checkout (optional). The amount always comes from the bill in
// our database, and "paid" is written only after Razorpay itself confirms the
// payment: a signed callback plus a server-to-server look-up.

type RzpPayment = { id: string; order_id: string; status: string; amount: number; method?: string };

async function rzp<T>(path: string, body?: unknown): Promise<T> {
  const auth = Buffer.from(`${env.razorpay.keyId}:${env.razorpay.keySecret}`).toString('base64');
  let res: Response;
  try {
    res = await fetch(`https://api.razorpay.com/v1${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    console.error('[razorpay] request failed', (e as Error).message);
    throw new ApiError(502, 'payment_provider', 'The payment service is not responding. Please try again.');
  }
  if (!res.ok) {
    console.error('[razorpay]', path, res.status, (await res.text()).slice(0, 300));
    throw new ApiError(502, 'payment_provider', 'The payment service refused the request. Please try again or pay the executive.');
  }
  return (await res.json()) as T;
}

export function validSignature(orderId: string, paymentId: string, signature: string, secret: string): boolean {
  const want = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest();
  const got = /^[a-f\d]{64}$/i.test(signature) ? Buffer.from(signature, 'hex') : Buffer.alloc(0);
  return got.length === want.length && timingSafeEqual(got, want);
}

async function payable(id: string, actor: Actor): Promise<EnquiryDoc> {
  if (!env.razorpay.configured) throw new ApiError(409, 'not_configured', 'Online payment is not available. Please pay the executive.');
  const { enq, relation } = await loadForActor(id, actor);
  if (relation !== 'customer') throw forbidden();
  return enq;
}

const METHODS: Record<string, string> = { upi: 'upi', card: 'card', netbanking: 'bank_transfer' };

async function markPaid(enq: EnquiryDoc, p: RzpPayment): Promise<void> {
  const amount = p.amount / 100;
  const r = await Enquiry.updateOne(
    { _id: enq._id, 'payment.status': { $ne: 'paid' } },
    {
      $set: {
        'gateway.paymentId': p.id,
        payment: { status: 'paid', amount, method: METHODS[p.method || ''] || 'other', reference: p.id, recordedAt: new Date() },
        // Paid after the job was closed: the commission follows the amount received.
        ...(enq.status === 'completed' && enq.commission?.ratePercent != null ? { 'commission.amount': Math.round((Math.max(0, amount - (enq.pricing?.gst || 0)) * enq.commission.ratePercent) / 100) } : {}),
      },
    },
  );
  if (!r.modifiedCount) return;
  await logActivity({ enquiryId: enq._id, actorId: enq.customerId, actorRole: 'customer', action: 'payment', note: `Paid ${inr(amount)} online` });
  await notify({
    event: 'payment_received',
    enquiryId: enq._id,
    title: `Payment received: ${inr(amount)} · ${enq.enquiryId}`,
    body: `${enq.customer.name} paid online.`,
    path: `/admin/enquiries/${enq._id}`,
    recipients: (await adminRecipients()).map((x) => ({ ...x, channels: [] })),
  });
}

/** A payment captured by Razorpay for our order, e.g. when the browser closed before the callback. */
async function reconcile(enq: EnquiryDoc): Promise<boolean> {
  if (!enq.gateway?.orderId) return false;
  const { items } = await rzp<{ items: RzpPayment[] }>(`/orders/${enq.gateway.orderId}/payments`);
  const done = items.find((p) => p.status === 'captured');
  if (done) await markPaid(enq, done);
  return Boolean(done);
}

export async function createOrder(id: string, actor: Actor) {
  const enq = await payable(id, actor);
  if (enq.payment?.status !== 'unpaid' && enq.payment?.status) throw conflict('This booking is already settled.');
  if (!enq.pricing?.sharedAt || !(enq.pricing.total > 0)) throw conflict('The executive has not shared the final amount yet.');
  if (await reconcile(enq)) return { alreadyPaid: true as const };
  const amount = Math.round(enq.pricing.total * 100);
  let orderId = enq.gateway?.amount === amount ? enq.gateway.orderId : undefined;
  if (!orderId) {
    const order = await rzp<{ id: string }>('/orders', { amount, currency: 'INR', receipt: enq.enquiryId });
    orderId = order.id;
    // The bill must still be the one this order was made for.
    const r = await Enquiry.updateOne({ _id: enq._id, 'pricing.total': enq.pricing.total, 'payment.status': { $ne: 'paid' } }, { $set: { gateway: { orderId, amount, createdAt: new Date() } } });
    if (!r.matchedCount) throw conflict('The amount has just changed. Please refresh.');
  }
  return { alreadyPaid: false as const, orderId, amount, keyId: env.razorpay.keyId!, enquiryId: enq.enquiryId, name: enq.customer.name, mobile: enq.customer.mobile, email: enq.customer.email };
}

export async function verifyPayment(id: string, actor: Actor, input: { orderId: string; paymentId: string; signature: string }) {
  const enq = await payable(id, actor);
  if (enq.payment?.status === 'paid') return { paid: true };
  if (enq.gateway?.orderId !== input.orderId || !validSignature(input.orderId, input.paymentId, input.signature, env.razorpay.keySecret!)) throw badRequest('This payment could not be verified. If money was deducted, contact support with your booking number.');
  const p = await rzp<RzpPayment>(`/payments/${encodeURIComponent(input.paymentId)}`);
  if (p.order_id !== input.orderId || p.status !== 'captured') return { paid: false };
  await markPaid(enq, p);
  return { paid: true };
}
