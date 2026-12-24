import type { Types } from 'mongoose';
import { Notification } from '@/models/misc';
import { User } from '@/models/User';
import { getSettings } from '../settings';
import { env } from '../env';
import type { Channel, NotificationEvent } from '../constants';
import { hasPermission } from '../auth/permissions';
import { sendEmail, sendSms, sendWhatsApp, type OutboundMessage, type ProviderResult } from './providers';

// Business code calls notify() with an event and recipients; this module decides
// channels, records every attempt in the `notifications` collection and asks the
// provider layer to deliver. Swapping a provider never touches business logic.

export interface Recipient {
  userId?: string | Types.ObjectId | null;
  mobile?: string | null;
  email?: string | null;
  /** Which external channels this recipient should get. In-app always applies when userId is set. */
  channels?: Exclude<Channel, 'in_app'>[];
}

export interface NotifyInput {
  event: NotificationEvent;
  enquiryId?: string | Types.ObjectId | null;
  title: string;
  body: string;
  /** Path inside the portal, e.g. /account/enquiries/abc */
  path?: string;
  recipients: Recipient[];
}

const senders: Record<Exclude<Channel, 'in_app'>, (m: OutboundMessage) => Promise<ProviderResult>> = {
  whatsapp: sendWhatsApp,
  sms: sendSms,
  email: sendEmail,
};

export async function notify(input: NotifyInput): Promise<void> {
  const settings = await getSettings();
  const link = input.path ? `${env.appUrl}${input.path}` : undefined;
  const tasks: Promise<unknown>[] = [];

  for (const r of input.recipients) {
    if (r.userId) {
      tasks.push(
        Notification.create({
          userId: r.userId,
          enquiryId: input.enquiryId || undefined,
          event: input.event,
          channel: 'in_app',
          title: input.title,
          body: input.body,
          link: input.path,
          status: 'delivered',
        }),
      );
    }
    const channels = r.channels || [];
    const deliver = async (ch: Exclude<Channel, 'in_app'>): Promise<ProviderResult | null> => {
      const to = ch === 'email' ? r.email : r.mobile;
      if (!to) return null;
      let result: ProviderResult;
      if (!settings.notifications[ch]) result = { status: 'skipped', error: `${ch} notifications are turned off in settings` };
      else result = await senders[ch]({ to, title: input.title, body: input.body, link });
      await Notification.create({
        userId: r.userId || undefined,
        enquiryId: input.enquiryId || undefined,
        event: input.event,
        channel: ch,
        to,
        title: input.title,
        body: input.body,
        link: input.path,
        status: result.status,
        providerMessageId: result.status === 'sent' ? result.providerMessageId : undefined,
        error: result.status !== 'sent' ? result.error : undefined,
        attempts: result.status === 'skipped' ? 0 : 1,
      });
      return result;
    };
    // WhatsApp first; SMS only as a fallback when WhatsApp was not confirmed sent.
    if (channels.includes('whatsapp')) {
      tasks.push(
        (async () => {
          const wa = await deliver('whatsapp');
          if (channels.includes('sms') && wa?.status !== 'sent') await deliver('sms');
        })(),
      );
    } else if (channels.includes('sms')) tasks.push(deliver('sms'));
    if (channels.includes('email')) tasks.push(deliver('email'));
  }
  const results = await Promise.allSettled(tasks);
  for (const r of results) if (r.status === 'rejected') console.error('[notify] failed to record notification', r.reason);
}

/** Re-send one failed external notification (admin action). */
export async function retryNotification(id: string): Promise<ProviderResult> {
  const n = await Notification.findById(id);
  if (!n || n.channel === 'in_app' || !n.to) return { status: 'failed', error: 'Not a retryable notification' };
  const result = await senders[n.channel as Exclude<Channel, 'in_app'>]({ to: n.to, title: n.title, body: n.body, link: n.link ? `${env.appUrl}${n.link}` : undefined });
  n.status = result.status;
  n.attempts = (n.attempts || 0) + (result.status === 'skipped' ? 0 : 1);
  n.providerMessageId = result.status === 'sent' ? result.providerMessageId : n.providerMessageId;
  n.error = result.status !== 'sent' ? result.error : undefined;
  await n.save();
  return result;
}

/** Admin users who handle enquiries (in-app + email). */
export async function adminRecipients(): Promise<Recipient[]> {
  const admins = await User.find({ role: 'admin', status: 'active', deletedAt: null }, { adminRole: 1, email: 1 }).lean();
  return admins
    .filter((a) => hasPermission(a.adminRole as never, 'enquiries.manage'))
    .map((a): Recipient => ({ userId: a._id, email: a.email, channels: ['email'] }));
}

export const ALL_EXTERNAL: Exclude<Channel, 'in_app'>[] = ['whatsapp', 'sms', 'email'];
