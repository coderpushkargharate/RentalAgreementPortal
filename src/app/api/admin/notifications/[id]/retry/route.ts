import { Types } from 'mongoose';
import { route, ok, notFound } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { rateLimit } from '@/lib/rate-limit';
import { retryNotification } from '@/lib/notifications/service';
import { audit } from '@/lib/audit';

export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'notifications.manage');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  await rateLimit('notify-retry', actor.id, 30, 600);
  const r = await retryNotification(id);
  await audit(actor, 'notification_retry', 'notification', id, { result: r.status }, req);
  return ok(r);
});
