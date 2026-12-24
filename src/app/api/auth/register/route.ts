import { NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDb } from '@/lib/db';
import { route, parseJson, conflict, ApiError, clientIp } from '@/lib/http';
import { mobile, name, optionalEmail, password } from '@/lib/validation';
import { rateLimit } from '@/lib/rate-limit';
import { hashPassword } from '@/lib/auth/guard';
import { signSession, setSessionCookie } from '@/lib/auth/session';
import { consumeOtpProof, otpRequired } from '@/lib/otp';
import { User } from '@/models/User';

const Body = z.object({ name, mobile, email: optionalEmail, password, otpProof: z.string().optional() });

// Customer sign-up (mobile + password; OTP proof required once a provider is configured).
export const POST = route(async (req) => {
  await rateLimit('register-ip', clientIp(req), 10, 3600);
  const body = await parseJson(req, Body);
  await connectDb();
  const needOtp = await otpRequired();
  if (needOtp && !(await consumeOtpProof(body.mobile, 'register', body.otpProof)))
    throw new ApiError(400, 'otp_required', 'Verify your mobile number with the OTP first.');
  if (await User.exists({ role: 'customer', mobile: body.mobile })) throw conflict('This mobile number is already registered. Please sign in.');
  if (body.email && (await User.exists({ role: 'customer', email: body.email }))) throw conflict('This email is already registered. Please sign in.');
  const user = await User.create({
    role: 'customer',
    name: body.name,
    mobile: body.mobile,
    email: body.email,
    passwordHash: await hashPassword(body.password),
    mobileVerified: needOtp,
    lastLoginAt: new Date(),
  });
  const { token, maxAge } = await signSession({ sub: String(user._id), role: 'customer', name: user.name, tv: 0 });
  const res = NextResponse.json({ ok: true, data: { id: String(user._id), name: user.name, role: 'customer' } }, { status: 201 });
  setSessionCookie(res, token, maxAge);
  return res;
});
