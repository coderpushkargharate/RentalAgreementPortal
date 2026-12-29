import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, parseJson, parseQuery, notFound, conflict } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { attendanceMonth, markLeave } from '@/lib/attendance';
import { istDay } from '@/lib/dates';
import { AgentProfile } from '@/models/AgentProfile';

export const dynamic = 'force-dynamic';

const Q = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() });
async function must(id: string) {
  if (!Types.ObjectId.isValid(id) || !(await AgentProfile.exists({ _id: id }))) throw notFound('Executive not found.');
}

export const GET = route<{ id: string }>(async (req, { id }) => {
  await requireAdmin(req, 'agents.manage');
  await must(id);
  return ok(await attendanceMonth(id, parseQuery(req, Q).month || istDay(new Date()).slice(0, 7)));
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'agents.manage');
  const b = await parseJson(req, z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date'), leave: z.boolean(), note: z.string().trim().max(300).optional() }));
  await must(id);
  if (!(await markLeave(id, b.day, b.leave, b.note))) throw conflict('The executive worked on this day, so it cannot be marked as leave.');
  await audit(actor, b.leave ? 'leave_marked' : 'leave_removed', 'agent', id, { day: b.day }, req);
  return ok({ saved: true });
});
