import { route, ok, badRequest } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { getSettings, updateSettings } from '@/lib/settings';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

// Website content (hero text, support contacts, FAQ, disclaimer). Rendered as
// plain text by React, so admins cannot inject markup or scripts.
export const GET = route(async (req) => {
  await requireAdmin(req, 'content.manage');
  return ok((await getSettings(true)).content);
});

export const PUT = route(async (req) => {
  const actor = await requireAdmin(req, 'content.manage');
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') throw badRequest('Send content as JSON.');
  const after = await updateSettings({ content: body }, actor.id);
  await audit(actor, 'content_updated', 'content', 'system', { keys: Object.keys(body) }, req);
  return ok(after.content);
});
