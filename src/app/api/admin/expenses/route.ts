import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, parseJson, parseQuery } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { agentNames } from '@/lib/agents';
import { audit } from '@/lib/audit';
import { EXPENSE_CATEGORIES } from '@/lib/constants';
import { istDay } from '@/lib/dates';
import { Expense } from '@/models/misc';

export const dynamic = 'force-dynamic';

const Q = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() });
const monthRange = (m: string) => {
  const [y, n] = m.split('-').map(Number);
  return { $gte: new Date(Date.UTC(y, n - 1, 1)), $lt: new Date(Date.UTC(y, n, 1)) };
};

export const GET = route(async (req) => {
  await requireAdmin(req, 'expenses.manage');
  const month = parseQuery(req, Q).month || istDay(new Date()).slice(0, 7);
  const rows = await Expense.find({ day: monthRange(month), deletedAt: null }).sort({ day: -1, _id: -1 }).limit(1000).lean();
  const names = await agentNames(rows.map((r) => r.agentId));
  const byCategory: Record<string, number> = {};
  for (const r of rows) byCategory[r.category] = (byCategory[r.category] || 0) + r.amount;
  return ok({
    month,
    total: rows.reduce((s, r) => s + r.amount, 0),
    byCategory,
    items: rows.map((r) => ({ id: String(r._id), day: r.day.toISOString().slice(0, 10), category: r.category, amount: r.amount, note: r.note, agentName: r.agentId ? names.get(String(r.agentId)) : null })),
  });
});

const Body = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date').refine((d) => d <= istDay(new Date()), 'The date cannot be in the future'),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.coerce.number().min(1, 'Enter the amount').max(100_000_000),
  note: z.string().trim().max(300).optional(),
  agentId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

export const POST = route(async (req) => {
  const actor = await requireAdmin(req, 'expenses.manage');
  const b = await parseJson(req, Body);
  const x = await Expense.create({ ...b, day: new Date(`${b.day}T00:00:00.000Z`), agentId: b.agentId ? new Types.ObjectId(b.agentId) : undefined, createdBy: actor.id });
  await audit(actor, 'expense_added', 'expense', String(x._id), { amount: b.amount, category: b.category }, req);
  return ok({ id: String(x._id) }, { status: 201 });
});
