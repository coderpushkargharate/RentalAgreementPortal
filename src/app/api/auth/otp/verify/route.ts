import { z } from 'zod';
import { connectDb } from '@/lib/db';
import { route, ok, parseJson } from '@/lib/http';
import { mobile } from '@/lib/validation';
import { rateLimit } from '@/lib/rate-limit';
import { verifyOtp } from '@/lib/otp';

const Body = z.object({ mobile, purpose: z.enum(['register', 'login', 'enquiry']).default('register'), code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit OTP') });

export const POST = route(async (req) => {
  const body = await parseJson(req, Body);
  await rateLimit('otp-verify', body.mobile, 10, 600);
  await connectDb();
  return ok({ proof: await verifyOtp(body.mobile, body.purpose, body.code) });
});
