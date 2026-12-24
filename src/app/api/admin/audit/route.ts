import { z } from 'zod';
import { route, ok, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { escapeRegex } from '@/lib/validation';
import { AuditLog } from '@/models/misc';

export const dynamic = 'force-dynamic';

const Q = z.object({
  action: z.string().trim().max(60).optional(),
  entity: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(10).max(100).default(50),
});

export const GET = route(async (req) => {
  await requireAdmin(req, 'audit.view');
  const q = parseQuery(req, Q);
  const filter: Record<string, unknown> = {};
  if (q.action) filter.action = new RegExp(escapeRegex(q.action), 'i');
  if (q.entity) filter.entity = q.entity;
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).lean(),
    AuditLog.countDocuments(filter),
  ]);
  return ok({
    total,
    page: q.page,
    pageSize: q.pageSize,
    items: items.map((a) => ({ id: String(a._id), action: a.action, entity: a.entity, entityId: a.entityId, actorName: a.actorName, actorRole: a.actorRole, ip: a.ip, meta: a.meta, createdAt: (a as { createdAt?: Date }).createdAt })),
  });
});
