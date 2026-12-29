import { Types } from 'mongoose';
import { route, ok, notFound } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { Expense } from '@/models/misc';

export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'expenses.manage');
  if (!Types.ObjectId.isValid(id)) throw notFound();
  const x = await Expense.findOneAndUpdate({ _id: id, deletedAt: null }, { $set: { deletedAt: new Date() } }).lean();
  if (!x) throw notFound();
  await audit(actor, 'expense_deleted', 'expense', id, { amount: x.amount }, req);
  return ok({ deleted: true });
});
