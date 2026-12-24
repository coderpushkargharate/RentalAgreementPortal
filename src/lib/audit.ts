import type { NextRequest } from 'next/server';
import { AuditLog } from '@/models/misc';
import type { Actor } from './auth/guard';
import { clientIp } from './http';

/** Record a security-relevant action. Never throws (audit must not break the action). */
export async function audit(
  actor: Pick<Actor, 'id' | 'role' | 'name'> | null,
  action: string,
  entity: string,
  entityId?: string,
  meta?: Record<string, unknown>,
  req?: NextRequest,
) {
  try {
    await AuditLog.create({
      actorId: actor?.id,
      actorRole: actor?.role || 'system',
      actorName: actor?.name,
      action,
      entity,
      entityId,
      meta,
      ip: req ? clientIp(req) : undefined,
    });
  } catch (e) {
    console.error('[audit] failed to write audit log', e);
  }
}
