import { z } from 'zod';
import { route, ok, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { CHANNELS, NOTIFICATION_EVENTS } from '@/lib/constants';
import { env, otpProviderReady } from '@/lib/env';
import { Notification } from '@/models/misc';

export const dynamic = 'force-dynamic';

const Q = z.object({
  channel: z.enum(CHANNELS).optional(),
  status: z.enum(['sent', 'delivered', 'failed', 'skipped', 'queued']).optional(),
  event: z.enum(NOTIFICATION_EVENTS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(30),
});

const mask = (to?: string | null) => (!to ? null : to.includes('@') ? to.replace(/^(.).*(@.*)$/, '$1***$2') : `******${to.slice(-4)}`);

// Delivery log for every channel, plus which providers are configured.
export const GET = route(async (req) => {
  await requireAdmin(req, 'notifications.view');
  const q = parseQuery(req, Q);
  const filter: Record<string, unknown> = {};
  if (q.channel) filter.channel = q.channel;
  if (q.status) filter.status = q.status;
  if (q.event) filter.event = q.event;
  const [items, total, summary] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).lean(),
    Notification.countDocuments(filter),
    Notification.aggregate([{ $group: { _id: { channel: '$channel', status: '$status' }, n: { $sum: 1 } } }]),
  ]);
  return ok({
    total,
    page: q.page,
    pageSize: q.pageSize,
    providers: {
      whatsapp: env.whatsapp.configured,
      sms: env.sms.configured ? env.sms.provider : false,
      email: env.email.configured,
      otp: otpProviderReady() ? env.otpChannel : false,
    },
    summary: summary.map((s) => ({ channel: s._id.channel, status: s._id.status, count: s.n })),
    items: items.map((n) => ({
      id: String(n._id),
      event: n.event,
      channel: n.channel,
      to: mask(n.to),
      title: n.title,
      status: n.status,
      error: n.error,
      attempts: n.attempts,
      providerMessageId: n.providerMessageId,
      createdAt: (n as { createdAt?: Date }).createdAt,
      enquiryId: n.enquiryId ? String(n.enquiryId) : null,
    })),
  });
});
