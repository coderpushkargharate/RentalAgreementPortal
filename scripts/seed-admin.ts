// Create the first super admin from YOUR values — nothing is invented.
//
//   ADMIN_SEED_EMAIL=... ADMIN_SEED_PASSWORD=... ADMIN_SEED_NAME=... ADMIN_SEED_MOBILE=... npm run seed:admin
//   or: npm run seed:admin -- --email you@x.com --password '...' --name 'Your Name' --mobile 98xxxxxxxx
//
// Idempotent: if the admin exists nothing changes (pass --reset-password to set
// the given password and sign them out everywhere). Remove ADMIN_SEED_PASSWORD
// from your environment afterwards.
import { run, arg, flag } from './_shared';
import { User } from '../src/models/User';
import { hashPassword } from '../src/lib/auth/guard';
import { email as emailSchema, mobile as mobileSchema, password as passwordSchema, name as nameSchema } from '../src/lib/validation';

void run('seed:admin', async () => {
  const raw = {
    email: arg('email') || process.env.ADMIN_SEED_EMAIL,
    password: arg('password') || process.env.ADMIN_SEED_PASSWORD,
    name: arg('name') || process.env.ADMIN_SEED_NAME,
    mobile: arg('mobile') || process.env.ADMIN_SEED_MOBILE,
  };
  const missing = Object.entries(raw).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new Error(`Missing: ${missing.join(', ')}. Provide ADMIN_SEED_EMAIL / ADMIN_SEED_PASSWORD / ADMIN_SEED_NAME / ADMIN_SEED_MOBILE or --email/--password/--name/--mobile.`);
  const email = emailSchema.parse(raw.email);
  const password = passwordSchema.parse(raw.password);
  const name = nameSchema.parse(raw.name);
  const mobile = mobileSchema.parse(raw.mobile);

  const existing = await User.findOne({ role: 'admin', email });
  if (existing) {
    if (flag('reset-password')) {
      existing.passwordHash = await hashPassword(password);
      existing.tokenVersion = (existing.tokenVersion || 0) + 1;
      existing.status = 'active';
      await existing.save();
      console.log(`✓ Password reset for admin ${email} (other sessions signed out)`);
    } else console.log(`• Admin ${email} already exists — unchanged (use --reset-password to change the password)`);
    return;
  }
  await User.create({ role: 'admin', adminRole: 'super_admin', name, email, mobile, passwordHash: await hashPassword(password), status: 'active' });
  console.log(`✓ Super admin ${email} created. Sign in at /admin/login`);
});
