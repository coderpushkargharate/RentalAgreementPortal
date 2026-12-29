import { z } from 'zod';
import { route, ok, parseQuery } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { attendanceMonth } from '@/lib/attendance';
import { istDay } from '@/lib/dates';

export const dynamic = 'force-dynamic';

const Q = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() });

export const GET = route(async (req) => {
  const actor = await requireUser(req, ['agent']);
  return ok(await attendanceMonth(actor.agentProfileId!, parseQuery(req, Q).month || istDay(new Date()).slice(0, 7)));
});
