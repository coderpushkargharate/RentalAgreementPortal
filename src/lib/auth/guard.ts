import type { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { connectDb } from '../db';
import { forbidden, unauthorized } from '../http';
import type { AdminRole, Role } from '../constants';
import { User } from '@/models/User';
import { AgentProfile } from '@/models/AgentProfile';
import { sessionTokenFrom, verifySession } from './session';
import { hasPermission, type Permission } from './permissions';

export interface Actor {
  id: string;
  role: Role;
  adminRole?: AdminRole;
  name: string;
  mobile: string;
  email?: string;
  agentProfileId?: string;
  agentVerification?: string;
}

/** Resolve and re-validate the signed-in user against the database. */
export async function getActor(req: NextRequest): Promise<Actor | null> {
  const claims = await verifySession(sessionTokenFrom(req));
  if (!claims) return null;
  await connectDb();
  const user = await User.findOne({ _id: claims.sub, deletedAt: null }).lean();
  if (!user || user.status !== 'active' || (user.tokenVersion || 0) !== claims.tv || user.role !== claims.role) return null;
  const actor: Actor = {
    id: String(user._id),
    role: user.role as Role,
    adminRole: (user.adminRole as AdminRole) || undefined,
    name: user.name,
    mobile: user.mobile,
    email: user.email || undefined,
  };
  if (actor.role === 'agent') {
    const profile = await AgentProfile.findOne({ userId: user._id, deletedAt: null }, { _id: 1, verificationStatus: 1 }).lean();
    if (!profile) return null;
    actor.agentProfileId = String(profile._id);
    actor.agentVerification = profile.verificationStatus;
  }
  return actor;
}

export async function requireUser(req: NextRequest, roles?: Role[]): Promise<Actor> {
  const actor = await getActor(req);
  if (!actor) throw unauthorized();
  if (roles && !roles.includes(actor.role)) throw forbidden();
  return actor;
}

/** Agents must be approved by an admin before they can work on enquiries. */
export async function requireApprovedAgent(req: NextRequest): Promise<Actor & { agentProfileId: string }> {
  const actor = await requireUser(req, ['agent']);
  if (actor.agentVerification !== 'approved') throw forbidden('Your agent account is not approved yet.');
  return actor as Actor & { agentProfileId: string };
}

export async function requireAdmin(req: NextRequest, permission: Permission): Promise<Actor> {
  const actor = await requireUser(req, ['admin']);
  if (!hasPermission(actor.adminRole, permission)) throw forbidden('Your admin role does not allow this action.');
  return actor;
}

export const hashPassword = (p: string) => bcrypt.hash(p, 12);
export const checkPassword = (p: string, hash: string) => bcrypt.compare(p, hash);
