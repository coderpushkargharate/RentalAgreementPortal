import type { Types } from 'mongoose';
import { Activity } from '@/models/misc';

export interface ActivityInput {
  enquiryId: Types.ObjectId | string;
  actorId?: Types.ObjectId | string | null;
  actorRole: 'customer' | 'agent' | 'admin' | 'system';
  action: string;
  fromStatus?: string;
  toStatus?: string;
  note?: string;
  internal?: boolean;
}

export async function logActivity(a: ActivityInput) {
  try {
    await Activity.create({ ...a, actorId: a.actorId || undefined });
  } catch (e) {
    console.error('[activity] failed to log', e);
  }
}
