import { z } from 'zod';
import { connectDb } from '@/lib/db';
import { route, ok, parseJson, clientIp } from '@/lib/http';
import { mobile } from '@/lib/validation';
import { rateLimit } from '@/lib/rate-limit';
import { sendOtp } from '@/lib/otp';

const Body = z.object({ mobile, purpose: z.enum(['register', 'login', 'enquiry']).default('register') });

export const POST = route(async (req) => {
  const body = await parseJson(req, Body);
  // OTP rate limits: 3 per mobile per 10 min, 10 per mobile per day, 20 per IP per hour.
  await rateLimit('otp-mobile-10m', body.mobile, 3, 600);
  await rateLimit('otp-mobile-day', body.mobile, 10, 86400);
  await rateLimit('otp-ip', clientIp(req), 20, 3600);
  await connectDb();
  return ok(await sendOtp(body.mobile, body.purpose));
});
