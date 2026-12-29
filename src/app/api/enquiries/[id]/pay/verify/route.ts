import { z } from 'zod';
import { route, ok, parseJson } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { rateLimit } from '@/lib/rate-limit';
import { verifyPayment } from '@/lib/payments/razorpay';

const Body = z.object({ orderId: z.string().min(5).max(60), paymentId: z.string().min(5).max(60), signature: z.string().min(20).max(200) });

export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req, ['customer']);
  await rateLimit('pay', actor.id, 30, 3600);
  return ok(await verifyPayment(id, actor, await parseJson(req, Body)));
});
