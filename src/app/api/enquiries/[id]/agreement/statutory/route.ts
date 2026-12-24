import { z } from 'zod';
import { route, ok, parseJson } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { recordStatutoryStep } from '@/lib/agreements/service';

const Body = z.object({ step: z.enum(['e_stamped', 'registered']), reference: z.string().trim().min(3).max(120) });

// Record e-stamping / registration — only with the proof document already uploaded.
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req, ['agent', 'admin']);
  const body = await parseJson(req, Body);
  return ok(await recordStatutoryStep(id, actor, body.step, body.reference));
});
