import { z } from 'zod';
import { route, ok, parseJson } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { rateLimit } from '@/lib/rate-limit';
import { generateAgreementPdf } from '@/lib/agreements/service';

const Body = z.object({ templateId: z.string().regex(/^[a-f\d]{24}$/i).optional() });

export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req, ['agent', 'admin']);
  await rateLimit('pdf', actor.id, 20, 3600);
  const body = await parseJson(req, Body);
  return ok(await generateAgreementPdf(id, actor, body.templateId));
});
