import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { OtpCode } from '@/models/misc';
import { env, otpProviderReady } from './env';
import { getSettings } from './settings';
import { sendSmsOtp, sendWhatsAppOtp } from './notifications/providers';
import { ApiError } from './http';

// Mobile OTP. Enforced only when an OTP provider (SMS or WhatsApp) is fully
// configured AND the admin setting requires it. Until then sign-up works with
// mobile + password, and the account is marked mobileVerified: false.

const TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;

function hash(mobile: string, code: string) {
  return createHmac('sha256', env.authSecret).update(`${mobile}:${code}`).digest('hex');
}

export async function otpRequired(): Promise<boolean> {
  if (!otpProviderReady()) return false;
  return (await getSettings()).otp.requireForCustomers;
}

export async function sendOtp(mobile: string, purpose: 'register' | 'login' | 'enquiry') {
  if (!otpProviderReady()) throw new ApiError(503, 'otp_unavailable', 'OTP verification is not set up yet.');
  const code = String(randomInt(100000, 1000000));
  await OtpCode.deleteMany({ mobile, purpose, verifiedAt: null });
  await OtpCode.create({ mobile, purpose, codeHash: hash(mobile, code), expiresAt: new Date(Date.now() + TTL_MS) });
  const result = env.otpChannel === 'whatsapp' ? await sendWhatsAppOtp(mobile, code) : await sendSmsOtp(mobile, code);
  if (result.status !== 'sent') {
    await OtpCode.deleteMany({ mobile, purpose, verifiedAt: null });
    throw new ApiError(502, 'otp_send_failed', 'Could not send the OTP right now. Please try again in a minute.');
  }
  return { sent: true, expiresInSec: TTL_MS / 1000 };
}

/** Verify a code; on success returns a short-lived proof the register/login call must present. */
export async function verifyOtp(mobile: string, purpose: 'register' | 'login' | 'enquiry', code: string): Promise<string> {
  const rec = await OtpCode.findOne({ mobile, purpose, verifiedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
  if (!rec) throw new ApiError(400, 'otp_expired', 'The OTP has expired. Please request a new one.');
  if (rec.attempts >= MAX_ATTEMPTS) throw new ApiError(429, 'otp_locked', 'Too many wrong attempts. Please request a new OTP.');
  const a = Buffer.from(rec.codeHash, 'hex');
  const b = Buffer.from(hash(mobile, String(code).trim()), 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await OtpCode.updateOne({ _id: rec._id }, { $inc: { attempts: 1 } });
    throw new ApiError(400, 'otp_invalid', 'Incorrect OTP.');
  }
  rec.verifiedAt = new Date();
  rec.expiresAt = new Date(Date.now() + 15 * 60_000); // proof valid 15 min
  await rec.save();
  return String(rec._id);
}

/** Consume an OTP proof (single use). */
export async function consumeOtpProof(mobile: string, purpose: 'register' | 'login' | 'enquiry', proof: string | undefined): Promise<boolean> {
  if (!proof || !/^[a-f\d]{24}$/i.test(proof)) return false;
  const rec = await OtpCode.findOneAndDelete({ _id: proof, mobile, purpose, verifiedAt: { $ne: null }, expiresAt: { $gt: new Date() } });
  return Boolean(rec);
}
