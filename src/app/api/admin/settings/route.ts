import { route, ok, badRequest } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { getSettings, updateSettings } from '@/lib/settings';
import { env, otpProviderReady } from '@/lib/env';
import { mapsServerConfigured } from '@/lib/maps/google';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/** Which integrations have credentials (never the credentials themselves). */
function integrations() {
  return {
    database: Boolean(env.mongoUri),
    googleMapsBrowser: Boolean(env.googleBrowserKey),
    googleMapsServer: mapsServerConfigured(),
    whatsapp: env.whatsapp.configured,
    whatsappOtp: env.whatsapp.otpConfigured,
    sms: env.sms.configured ? env.sms.provider : null,
    email: env.email.configured,
    otp: otpProviderReady() ? env.otpChannel : null,
    storage: env.storage.driver,
    cron: Boolean(env.cronSecret),
    razorpay: env.razorpay.configured,
    draftAi: Boolean(env.anthropicKey),
  };
}

export const GET = route(async (req) => {
  await requireAdmin(req, 'settings.manage');
  const s = await getSettings(true);
  const { content: _content, ...rest } = s;
  return ok({ settings: rest, integrations: integrations() });
});

// System settings (content is edited separately under /api/admin/content).
export const PUT = route(async (req) => {
  const actor = await requireAdmin(req, 'settings.manage');
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') throw badRequest('Send settings as JSON.');
  delete body.content;
  const before = await getSettings(true);
  const after = await updateSettings(body, actor.id);
  await audit(actor, 'settings_updated', 'settings', 'system', { before: { ...before, content: undefined }, after: { ...after, content: undefined } }, req);
  const { content: _c, ...rest } = after;
  return ok({ settings: rest, integrations: integrations() });
});
