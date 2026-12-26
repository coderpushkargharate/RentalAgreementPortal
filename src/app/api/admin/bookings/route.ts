import { randomInt } from 'node:crypto';
import { route, ok, badRequest, conflict, parseJson } from '@/lib/http';
import { z } from 'zod';
import { hashPassword, requireAdmin, type Actor } from '@/lib/auth/guard';
import { audit } from '@/lib/audit';
import { createEnquiry } from '@/lib/enquiry/service';
import { logActivity } from '@/lib/enquiry/activity';
import { EnquiryCreateSchema, mobile } from '@/lib/validation';
import { Enquiry } from '@/models/Enquiry';
import { User } from '@/models/User';

const CHARS = 'abcdefghjkmnpqrstuvwxyz';
const tempPassword = () => Array.from({ length: 8 }, () => CHARS[randomInt(CHARS.length)]).join('') + String(randomInt(1000, 10000));

// Staff book on behalf of a customer (phone / walk-in). A customer account is
// created when the mobile is new; its temporary password is returned only once.
export const POST = route(async (req) => {
  const admin = await requireAdmin(req, 'enquiries.manage');
  const raw = await parseJson(req, z.looseObject({ customerMobile: z.unknown() }));
  const m = mobile.safeParse(raw.customerMobile ?? '');
  if (!m.success) throw badRequest('Enter a valid 10-digit Indian mobile number', { customerMobile: 'Enter a valid 10-digit Indian mobile number' });
  const input = EnquiryCreateSchema.parse(raw);

  let user = await User.findOne({ role: 'customer', mobile: m.data }).lean();
  let password: string | undefined;
  if (user && (user.deletedAt || user.status !== 'active')) throw conflict('This customer account is disabled.');
  if (!user) {
    password = tempPassword();
    const emailTaken = input.customerEmail && (await User.exists({ role: 'customer', email: input.customerEmail }));
    const created = await User.create({ role: 'customer', name: input.customerName, mobile: m.data, email: emailTaken ? undefined : input.customerEmail, passwordHash: await hashPassword(password) });
    user = created.toObject();
  }
  const customer: Actor = { id: String(user._id), role: 'customer', name: user.name, mobile: user.mobile, email: user.email || undefined };
  const { enquiry, created } = await createEnquiry(customer, input).catch(async (e) => {
    // Without a booking the temporary password is never shown, so remove the account just made.
    if (password && !(await Enquiry.exists({ customerId: user._id }))) await User.deleteOne({ _id: user._id });
    throw e;
  });
  if (created) {
    await logActivity({ enquiryId: enquiry._id, actorId: admin.id, actorRole: 'admin', action: 'booked_by_admin', internal: true });
    await audit(admin, 'booking_created', 'enquiry', String(enquiry._id), { newCustomer: Boolean(password) }, req);
  }
  return ok({ id: String(enquiry._id), enquiryId: enquiry.enquiryId, newCustomer: password ? { mobile: user.mobile, password } : null }, { status: created ? 201 : 200 });
});
