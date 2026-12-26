import type { Types } from 'mongoose';
import { AgentProfile } from '@/models/AgentProfile';
import { User } from '@/models/User';

/** AgentProfile id -> display name. */
export async function agentNames(ids: (Types.ObjectId | string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const profiles = await AgentProfile.find({ _id: { $in: unique } }, { userId: 1 }).lean();
  const users = await User.find({ _id: { $in: profiles.map((p) => p.userId) } }, { name: 1 }).lean();
  const byUser = new Map(users.map((u) => [String(u._id), u.name]));
  return new Map(profiles.map((p) => [String(p._id), byUser.get(String(p.userId)) || 'Agent']));
}
