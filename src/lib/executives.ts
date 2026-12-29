import type { Types } from 'mongoose';
import { AgentProfile } from '@/models/AgentProfile';
import { Counter } from '@/models/misc';

/** Give a profile its permanent employee number (LW-EX-1001, 1002, …) if it has none. */
export async function ensureEmployeeId(p: { _id: Types.ObjectId; employeeId?: string | null }): Promise<string> {
  if (p.employeeId) return p.employeeId;
  const c = await Counter.findOneAndUpdate({ _id: 'executive' }, { $inc: { seq: 1 } }, { upsert: true, new: true }).lean();
  const employeeId = `LW-EX-${1000 + c!.seq}`;
  const r = await AgentProfile.updateOne({ _id: p._id, employeeId: null }, { $set: { employeeId } });
  if (r.modifiedCount) return employeeId;
  const now = await AgentProfile.findById(p._id, { employeeId: 1 }).lean();
  return now?.employeeId || employeeId;
}
