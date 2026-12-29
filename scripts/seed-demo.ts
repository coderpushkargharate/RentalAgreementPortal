// OPTIONAL demo data for trying the portal locally. Every record is flagged
// isDemo: true and names start with "Demo", so it is never confused with real data.
//
//   DEMO_SEED_PASSWORD=... npm run seed:demo        # create
//   npm run seed:demo:clear                          # remove all demo data
//
// Refuses to run when NODE_ENV=production unless --allow-production is passed.
import { run, flag } from './_shared';
import { User } from '../src/models/User';
import { AgentProfile } from '../src/models/AgentProfile';
import { Enquiry } from '../src/models/Enquiry';
import { Activity, Agreement, Attendance, DocumentFile, Draft, Notification } from '../src/models/misc';
import { hashPassword } from '../src/lib/auth/guard';
import { password as passwordSchema } from '../src/lib/validation';
import { toPoint } from '../src/lib/geo';

// Demo agents around Pune (public locality centroids, not real people).
const AGENTS = [
  { name: 'Demo Agent Kothrud', mobile: '9000000101', city: 'Pune', areas: ['kothrud', 'karve nagar'], pins: ['411038', '411052'], at: { lat: 18.5074, lng: 73.8077 } },
  { name: 'Demo Agent Baner', mobile: '9000000102', city: 'Pune', areas: ['baner', 'aundh'], pins: ['411045', '411007'], at: { lat: 18.559, lng: 73.7868 } },
  { name: 'Demo Agent Hadapsar', mobile: '9000000103', city: 'Pune', areas: ['hadapsar', 'magarpatta'], pins: ['411028', '411013'], at: { lat: 18.5089, lng: 73.926 } },
  { name: 'Demo Agent Wakad (pending)', mobile: '9000000104', city: 'Pune', areas: ['wakad'], pins: ['411057'], at: { lat: 18.5987, lng: 73.7653 }, pending: true },
];
const CUSTOMER = { name: 'Demo Customer', mobile: '9000000201', email: 'demo.customer@example.invalid' };

async function clear() {
  const users = await User.find({ isDemo: true }, { _id: 1 }).lean();
  const enqs = await Enquiry.find({ isDemo: true }, { _id: 1 }).lean();
  const enqIds = enqs.map((e) => e._id);
  const profiles = await AgentProfile.find({ isDemo: true }, { _id: 1 }).lean();
  await Promise.all([
    Draft.deleteMany({ userId: { $in: users.map((u) => u._id) } }),
    Attendance.deleteMany({ agentId: { $in: profiles.map((p) => p._id) } }),
    Activity.deleteMany({ enquiryId: { $in: enqIds } }),
    Agreement.deleteMany({ enquiryId: { $in: enqIds } }),
    DocumentFile.deleteMany({ $or: [{ enquiryId: { $in: enqIds } }, { ownerUserId: { $in: users.map((u) => u._id) } }] }),
    Notification.deleteMany({ $or: [{ enquiryId: { $in: enqIds } }, { userId: { $in: users.map((u) => u._id) } }] }),
  ]);
  const e = await Enquiry.deleteMany({ isDemo: true });
  const p = await AgentProfile.deleteMany({ isDemo: true });
  const u = await User.deleteMany({ isDemo: true });
  console.log(`✓ Removed demo data: ${u.deletedCount} users, ${p.deletedCount} agent profiles, ${e.deletedCount} enquiries (stored demo files, if any, remain in storage)`);
}

void run('seed:demo', async () => {
  if (process.env.NODE_ENV === 'production' && !flag('allow-production')) throw new Error('Refusing to seed demo data with NODE_ENV=production (pass --allow-production to override).');
  if (flag('clear')) return clear();

  const pw = process.env.DEMO_SEED_PASSWORD;
  if (!pw) throw new Error('Set DEMO_SEED_PASSWORD (min 8 chars with a number) — the password for all demo accounts.');
  const passwordHash = await hashPassword(passwordSchema.parse(pw));

  for (const a of AGENTS) {
    if (await User.exists({ role: 'agent', mobile: a.mobile })) continue;
    const u = await User.create({ role: 'agent', name: a.name, mobile: a.mobile, email: `demo.agent.${a.mobile}@example.invalid`, passwordHash, isDemo: true });
    await AgentProfile.create({
      userId: u._id,
      address: `${a.areas[0]} (demo)`,
      city: a.city,
      serviceAreas: a.areas,
      pinCodes: a.pins,
      baseLocation: toPoint(a.at),
      availability: a.pending ? 'offline' : 'available',
      verificationStatus: a.pending ? 'pending' : 'approved',
      verifiedAt: a.pending ? undefined : new Date(),
      isDemo: true,
    });
  }
  if (!(await User.exists({ role: 'customer', mobile: CUSTOMER.mobile }))) await User.create({ role: 'customer', ...CUSTOMER, passwordHash, isDemo: true });

  console.log('✓ Demo data ready (all flagged isDemo):');
  console.log('  Agents (sign in at /agent/login with mobile + DEMO_SEED_PASSWORD):');
  for (const a of AGENTS) console.log(`   - ${a.name}: ${a.mobile}${a.pending ? ' (pending verification)' : ''}`);
  console.log(`  Customer (sign in at /login): ${CUSTOMER.mobile}`);
  console.log('  Remove with: npm run seed:demo:clear');
});
