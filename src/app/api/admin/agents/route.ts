import { z } from 'zod';
import { route, ok, parseQuery, conflict } from '@/lib/http';
import { requireAdmin, hashPassword } from '@/lib/auth/guard';
import { AgentRegisterSchema, escapeRegex, normalizeMobile, splitList } from '@/lib/validation';
import { AGENT_AVAILABILITY, AGENT_VERIFICATION } from '@/lib/constants';
import { audit } from '@/lib/audit';
import { toPoint } from '@/lib/geo';
import { User } from '@/models/User';
import { AgentProfile } from '@/models/AgentProfile';
import { Enquiry } from '@/models/Enquiry';

export const dynamic = 'force-dynamic';

const Q = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(AGENT_VERIFICATION).optional(),
  availability: z.enum(AGENT_AVAILABILITY).optional(),
  city: z.string().trim().max(100).optional(),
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
  if (q.q) {
    const m = normalizeMobile(q.q);
    const rx = new RegExp(escapeRegex(q.q), 'i');
    const users = await User.find({ role: 'agent', ...(m ? { mobile: m } : { $or: [{ name: rx }, { email: rx }, { mobile: rx }] }) }, { _id: 1 }).limit(200).lean();
    filter.userId = { $in: users.map((u) => u._id) };
  }
  const [profiles, total] = await Promise.all([
    AgentProfile.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).lean(),
    AgentProfile.countDocuments(filter),
  ]);
  const users = await User.find({ _id: { $in: profiles.map((p) => p.userId) } }, { name: 1, mobile: 1, email: 1, status: 1 }).lean();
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
    items: profiles.map((p) => {
      const u = users.find((x) => String(x._id) === String(p.userId));
      const pf = perf.find((x) => String(x._id) === String(p._id));
      return {
        id: String(p._id),
        userId: String(p.userId),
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

