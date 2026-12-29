import { z } from 'zod';
import type { Types } from 'mongoose';
import { route, ok, parseQuery, conflict } from '@/lib/http';
import { requireAdmin, hashPassword } from '@/lib/auth/guard';
import { AgentRegisterSchema, escapeRegex, normalizeMobile, splitList } from '@/lib/validation';
import { AGENT_AVAILABILITY, AGENT_VERIFICATION, EXECUTIVE_ROLES } from '@/lib/constants';
import { audit } from '@/lib/audit';
import { toPoint } from '@/lib/geo';
import { User } from '@/models/User';
import { AgentProfile } from '@/models/AgentProfile';
import { Enquiry } from '@/models/Enquiry';
import { Attendance } from '@/models/misc';
import { csvCell } from '@/lib/csv';
import { istDay } from '@/lib/dates';
import { ensureEmployeeId } from '@/lib/executives';

export const dynamic = 'force-dynamic';

const Q = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(AGENT_VERIFICATION).optional(),
  availability: z.enum(AGENT_AVAILABILITY).optional(),
  city: z.string().trim().max(100).optional(),
  branch: z.string().trim().max(80).optional(),
  role: z.enum(EXECUTIVE_ROLES).optional(),
  account: z.enum(['active', 'inactive', 'on_leave']).optional(),
  format: z.enum(['json', 'csv']).default('json'),
  pinCode: z.string().regex(/^\d{6}$/).optional(),
  includeDeleted: z.enum(['0', '1']).default('0'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});

export const GET = route(async (req) => {
  await requireAdmin(req, 'agents.view');
  const q = parseQuery(req, Q);
  const filter: Record<string, unknown> = {};
  if (q.includeDeleted === '0') filter.deletedAt = null;
  if (q.status) filter.verificationStatus = q.status;
  if (q.availability) filter.availability = q.availability;
  if (q.city) filter.city = new RegExp(`^${escapeRegex(q.city)}`, 'i');
  if (q.pinCode) filter.pinCodes = q.pinCode;
  if (q.branch) filter['hr.branch'] = q.branch;
  if (q.role) filter['hr.role'] = q.role;
  const [disabled, onLeave] = (await Promise.all([User.distinct('_id', { role: 'agent', status: 'disabled' }), Attendance.distinct('agentId', { day: istDay(new Date()), status: 'leave' })])) as Types.ObjectId[][];
  const and: Record<string, unknown>[] = [];
  if (q.account === 'active') and.push({ userId: { $nin: disabled }, verificationStatus: 'approved' });
  if (q.account === 'inactive') and.push({ $or: [{ userId: { $in: disabled } }, { verificationStatus: { $in: ['suspended', 'rejected'] } }] });
  if (q.account === 'on_leave') and.push({ _id: { $in: onLeave } });
  if (and.length) filter.$and = and;
  if (q.q) {
    const m = normalizeMobile(q.q);
    const rx = new RegExp(escapeRegex(q.q), 'i');
    const users = await User.find({ role: 'agent', ...(m ? { mobile: m } : { $or: [{ name: rx }, { email: rx }, { mobile: rx }] }) }, { _id: 1 }).limit(200).lean();
    filter.$or = [{ userId: { $in: users.map((u) => u._id) } }, { employeeId: rx }];
  }
  const csv = q.format === 'csv';
  const alive = { deletedAt: null };
  const [profiles, total, all, active, pending, inactive, leave, branches] = await Promise.all([
    AgentProfile.find(filter).sort({ createdAt: -1 }).skip(csv ? 0 : (q.page - 1) * q.pageSize).limit(csv ? 5000 : q.pageSize).lean(),
    AgentProfile.countDocuments(filter),
    AgentProfile.countDocuments(alive),
    AgentProfile.countDocuments({ ...alive, verificationStatus: 'approved', userId: { $nin: disabled } }),
    AgentProfile.countDocuments({ ...alive, verificationStatus: 'pending' }),
    AgentProfile.countDocuments({ ...alive, $or: [{ userId: { $in: disabled } }, { verificationStatus: { $in: ['suspended', 'rejected'] } }] }),
    AgentProfile.countDocuments({ ...alive, _id: { $in: onLeave } }),
    AgentProfile.distinct('hr.branch', alive),
  ]);
  // One at a time so numbers follow the listing order.
  for (const p of profiles) if (!p.employeeId) p.employeeId = await ensureEmployeeId(p);
  const users = await User.find({ _id: { $in: profiles.map((p) => p.userId) } }, { name: 1, mobile: 1, email: 1, status: 1 }).lean();
  if (csv) {
    const head = ['Employee ID', 'Name', 'Mobile', 'Email', 'City', 'Areas', 'Role', 'Branch', 'Joining date', 'Verification', 'Account'];
    const lines = profiles.map((p) => {
      const u = users.find((x) => String(x._id) === String(p.userId));
      return [p.employeeId, u?.name, u?.mobile, u?.email, p.city, (p.serviceAreas || []).join('; '), p.hr?.role, p.hr?.branch, p.hr?.joiningDate?.toISOString().slice(0, 10), p.verificationStatus, u?.status].map(csvCell).join(',');
    });
    return new Response([head.map(csvCell).join(','), ...lines].join('\r\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="executives-${istDay(new Date())}.csv"`, 'Cache-Control': 'private, no-store' } });
  }
  const perf = await Enquiry.aggregate<{ _id: unknown; total: number; completed: number; cancelled: number; rating: number | null }>([
    { $match: { assignedAgentId: { $in: profiles.map((p) => p._id) } } },
    {
      $group: {
        _id: '$assignedAgentId',
        total: { $sum: 1 },
        completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
        rating: { $avg: '$feedback.rating' },
      },
    },
  ]);
  return ok({
    total,
    page: q.page,
    pageSize: q.pageSize,
    counts: { total: all, active, pending, onLeave: leave, inactive },
    branches: (branches as string[]).filter(Boolean).sort(),
    items: profiles.map((p) => {
      const u = users.find((x) => String(x._id) === String(p.userId));
      const pf = perf.find((x) => String(x._id) === String(p._id));
      return {
        id: String(p._id),
        userId: String(p.userId),
        employeeId: p.employeeId,
        role: p.hr?.role,
        branch: p.hr?.branch,
        joiningDate: p.hr?.joiningDate,
        onLeave: onLeave.some((x) => String(x) === String(p._id)),
        photoUrl: p.photoDocId ? `/api/documents/${p.photoDocId}` : null,
        name: u?.name,
        mobile: u?.mobile,
        email: u?.email,
        userStatus: u?.status,
        city: p.city,
        pinCodes: p.pinCodes,
        serviceAreas: p.serviceAreas,
        availability: p.availability,
        verificationStatus: p.verificationStatus,
        priority: p.priority,
        commissionRatePercent: p.commissionRatePercent,
        deleted: Boolean(p.deletedAt),
        createdAt: (p as { createdAt?: Date }).createdAt,
        performance: { total: pf?.total || 0, completed: pf?.completed || 0, cancelled: pf?.cancelled || 0, rating: pf?.rating ? Math.round(pf.rating * 10) / 10 : null },
      };
    }),
  });
});

const Create = AgentRegisterSchema.and(
  z.object({
    approve: z.boolean().default(true),
    priority: z.coerce.number().int().min(0).max(10).default(0),
    commissionRatePercent: z.coerce.number().min(0).max(100).optional(),
  }),
);

// Admin adds an agent directly (e.g. after offline onboarding).
export const POST = route(async (req) => {
  const actor = await requireAdmin(req, 'agents.manage');
  const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  raw.serviceAreas = splitList(raw.serviceAreas);
  raw.pinCodes = splitList(raw.pinCodes);
  const body = Create.parse(raw);
  if (await User.exists({ role: 'agent', mobile: body.mobile })) throw conflict('An agent with this mobile already exists.');
  if (await User.exists({ role: 'agent', email: body.email })) throw conflict('An agent with this email already exists.');
  const user = await User.create({ role: 'agent', name: body.name, mobile: body.mobile, email: body.email, passwordHash: await hashPassword(body.password), address: body.address });
  try {
    const p = await AgentProfile.create({
      userId: user._id,
      address: body.address,
      city: body.city,
      serviceAreas: body.serviceAreas,
      pinCodes: body.pinCodes,
      baseLocation: toPoint({ lat: body.baseLat, lng: body.baseLng }),
      workingHours: body.workingHours,
      verificationStatus: body.approve ? 'approved' : 'pending',
      verifiedAt: body.approve ? new Date() : undefined,
      verifiedBy: body.approve ? actor.id : undefined,
      priority: body.priority,
      commissionRatePercent: body.commissionRatePercent,
      availability: 'offline',
    });
    await audit(actor, 'agent_created', 'agent', String(p._id), { name: body.name, approved: body.approve }, req);
    return ok({ id: String(p._id) }, { status: 201 });
  } catch (e) {
    await User.deleteOne({ _id: user._id });
    throw e;
  }
});

