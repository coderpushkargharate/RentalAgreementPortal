import { z } from 'zod';
import { route, ok, parseJson, parseQuery } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { Notification } from '@/models/misc';

export const dynamic = 'force-dynamic';

const Q = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) });

// The signed-in user's in-app notifications.
export const GET = route(async (req) => {
  const actor = await requireUser(req);
  const { limit } = parseQuery(req, Q);
  const [items, unread] = await Promise.all([
    Notification.find({ userId: actor.id, channel: 'in_app' }).sort({ createdAt: -1 }).limit(limit).lean(),
    Notification.countDocuments({ userId: actor.id, channel: 'in_app', readAt: null }),
  ]);
  return ok({
    unread,
    items: items.map((n) => ({ id: String(n._id), title: n.title, body: n.body, link: n.link, event: n.event, readAt: n.readAt, createdAt: (n as { createdAt?: Date }).createdAt })),
  });
});

const Body = z.object({ ids: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(100).optional(), all: z.boolean().optional() });

export const POST = route(async (req) => {
  const actor = await requireUser(req);
  const body = await parseJson(req, Body);
  const filter: Record<string, unknown> = { userId: actor.id, channel: 'in_app', readAt: null };
  if (!body.all) filter._id = { $in: body.ids || [] };
  const r = await Notification.updateMany(filter, { $set: { readAt: new Date() } });
  return ok({ marked: r.modifiedCount });
});
