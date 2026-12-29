import { route, ok } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { rateLimit } from '@/lib/rate-limit';
import { createOrder } from '@/lib/payments/razorpay';

// Start an online payment for the amount the executive shared.
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req, ['customer']);
  await rateLimit('pay', actor.id, 30, 3600);
  return ok(await createOrder(id, actor));
});
