import { z } from 'zod';
import { ApiError, ok, parseJson, route } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { rateLimit } from '@/lib/rate-limit';
import { extractDraft } from '@/lib/drafts/extract';
import { parseSpokenDraft } from '@/lib/drafts/parse';
import { env } from '@/lib/env';

export const maxDuration = 120;

// Spoken (or typed) sentences → draft fields. Works without the AI service, with
// simpler matching.
export const POST = route(async (req) => {
  const actor = await requireUser(req);
  await rateLimit('draft-parse', actor.id, 60, 3600);
  const { text, smart } = await parseJson(req, z.object({ text: z.string().trim().min(3, 'Say or type the details first').max(5000), smart: z.boolean().default(false) }));
  const basic = parseSpokenDraft(text);
  if (!smart || !env.anthropicKey) return ok({ fields: basic });
  try {
    return ok({ fields: { ...basic, ...(await extractDraft({ kind: 'text', text })) } });
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    return ok({ fields: basic, message: e.message });
  }
});
