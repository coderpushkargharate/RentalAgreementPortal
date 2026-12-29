import { z } from 'zod';
import { Types } from 'mongoose';
import { route, ok, notFound, parseJson } from '@/lib/http';
import { requireAdmin } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { attendanceMonth } from '@/lib/attendance';
import { istDay, istMonthStart } from '@/lib/dates';
import { ensureEmployeeId } from '@/lib/executives';
import { payoutBalance } from '@/lib/payouts';
import { EXECUTIVE_DOC_KINDS, EXECUTIVE_DOC_LABELS, EXECUTIVE_ROLES } from '@/lib/constants';
import { optionalMobile } from '@/lib/validation';
import { AgentProfile } from '@/models/AgentProfile';
import { Enquiry } from '@/models/Enquiry';
import { AuditLog, DocumentFile } from '@/models/misc';
import { User } from '@/models/User';

export const dynamic = 'force-dynamic';

async function load(id: string) {
  const p = Types.ObjectId.isValid(id) ? await AgentProfile.findById(id).lean() : null;
  if (!p) throw notFound('Executive not found.');
  return p;
}

// Personnel record: needs agents.manage (support staff must not see KYC or bank data).
export const GET = route<{ id: string }>(async (req, { id }) => {
  await requireAdmin(req, 'agents.manage');
  const p = await load(id);
  const month = istMonthStart();
  const inMonth = (field: string) => ({ $gte: [`$${field}`, month] });
  const [employeeId, attendance, balance, docs, history, perf] = await Promise.all([
    ensureEmployeeId(p),
    attendanceMonth(id, istDay(new Date()).slice(0, 7)),
    payoutBalance(id),
    DocumentFile.find({ ownerUserId: p.userId, kind: { $in: EXECUTIVE_DOC_KINDS }, deletedAt: null }).sort({ createdAt: -1 }).lean(),
    AuditLog.find({ entity: 'agent', entityId: id }).sort({ createdAt: -1 }).limit(20).lean(),
    Enquiry.aggregate<Record<string, number>>([
      { $match: { assignedAgentId: p._id } },
      {
        $group: {
          _id: null,
          drafts: { $sum: { $cond: [inMonth('timeline.preparedAt'), 1, 0] } },
          visits: { $sum: { $cond: [inMonth('timeline.arrivedAt'), 1, 0] } },
          completed: { $sum: { $cond: [inMonth('timeline.completedAt'), 1, 0] } },
          submitted: { $sum: { $cond: [inMonth('backOffice.submittedAt'), 1, 0] } },
          earnings: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'completed'] }, inMonth('timeline.completedAt')] }, { $ifNull: ['$commission.amount', 0] }, 0] } },
          rating: { $avg: { $cond: [{ $eq: ['$feedback.byRole', 'customer'] }, '$feedback.rating', null] } },
        },
      },
    ]),
  ]);
  const actors = await User.find({ _id: { $in: history.map((h) => h.actorId).filter(Boolean) } }, { name: 1 }).lean();
  const m = perf[0];
  return ok({
    employeeId,
    hr: p.hr || {},
    kyc: p.kyc || {},
    bank: p.bank || {},
    assets: p.assets || [],
    attendance,
    balance,
    month: { drafts: m?.drafts || 0, visits: m?.visits || 0, completed: m?.completed || 0, submitted: m?.submitted || 0, earnings: m?.earnings || 0, rating: m?.rating != null ? Math.round(m.rating * 10) / 10 : null },
    documents: EXECUTIVE_DOC_KINDS.map((k) => {
      const d = docs.find((x) => x.kind === k);
      return { kind: k, label: EXECUTIVE_DOC_LABELS[k], file: d ? { id: String(d._id), name: d.originalName, at: (d as unknown as { createdAt: Date }).createdAt } : null };
    }),
    history: history.map((h) => ({ action: h.action, at: (h as unknown as { createdAt: Date }).createdAt, by: actors.find((a) => String(a._id) === String(h.actorId))?.name || 'System' })),
  });
});

const day = z.union([z.literal('').transform(() => undefined), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date').transform((v) => new Date(`${v}T00:00:00.000Z`))]).optional();
const t = (max: number) => z.string().trim().max(max).optional();
const pick = <T extends readonly [string, ...string[]]>(v: T) => z.union([z.literal('').transform(() => undefined), z.enum(v)]).optional();
const last4 = (rx: RegExp, msg: string) => z.string().trim().toUpperCase().refine((v) => v === '' || rx.test(v), msg).optional();

const Body = z.object({
  hr: z.object({ role: pick(EXECUTIVE_ROLES), branch: t(80), reportsTo: t(120), joiningDate: day, employmentType: pick(['full_time', 'part_time', 'freelance'] as const), dateOfBirth: day, bloodGroup: t(5), emergencyName: t(120), emergencyMobile: optionalMobile, permanentAddress: t(500) }).optional(),
  kyc: z.object({ aadhaarLast4: last4(/^\d{4}$/, 'Enter only the last 4 digits'), panLast4: last4(/^\d{3}[A-Z]$/, 'Enter only the last 4 characters, for example 234F'), aadhaarVerified: z.boolean().optional(), panVerified: z.boolean().optional(), bankVerified: z.boolean().optional(), policeVerified: z.boolean().optional() }).optional(),
  bank: z.object({ holder: t(120), bankName: t(120), accountLast4: last4(/^\d{4}$/, 'Enter only the last 4 digits'), ifsc: last4(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid IFSC'), upiId: z.string().trim().max(100).refine((v) => v === '' || /^[\w.-]+@[\w.-]+$/.test(v), 'Enter a valid UPI ID').optional(), monthlySalary: z.union([z.literal('').transform(() => undefined), z.coerce.number().min(0).max(10_000_000)]).optional() }).optional(),
  assets: z.array(z.object({ name: z.string().trim().min(2, 'Enter the item').max(80), serial: t(80), issuedAt: day, returnedAt: day })).max(30).optional(),
});

// Each section is saved as a whole; sections not sent stay as they are.
export const PUT = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireAdmin(req, 'agents.manage');
  const body = await parseJson(req, Body);
  const p = await load(id);
  const set = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
  if (Object.keys(set).length) {
    await AgentProfile.updateOne({ _id: p._id }, { $set: set });
    await audit(actor, 'agent_hr_updated', 'agent', id, { sections: Object.keys(set) }, req); // names only: the log must not copy personal data
  }
  return ok({ updated: true });
});
