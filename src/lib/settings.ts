import { z } from 'zod';
import { connectDb } from './db';
import { Settings } from '@/models/misc';

// Admin-editable system settings, stored as one document and validated here.

export const SettingsSchema = z.object({
  assignment: z.object({
    autoAssign: z.boolean(),
    radiusKm: z.number().min(1).max(200),
    maxAgentsPerRound: z.number().int().min(1).max(20),
    acceptTimeoutMinutes: z.number().int().min(1).max(240),
    maxRounds: z.number().int().min(1).max(10),
    // When true an agent must list the enquiry's PIN code or area to be eligible.
    requireAreaMatch: z.boolean(),
    // Use Google Routes API for driving distance / ETA when a server key exists.
    useDrivingDistance: z.boolean(),
    respectWorkingHours: z.boolean(),
  }),
  privacy: z.object({
    // When the customer may see the agent's mobile number.
    agentMobileVisibility: z.enum(['after_accept', 'on_the_way', 'hidden']),
    showAgentEmail: z.boolean(),
    trackingMinIntervalSeconds: z.number().int().min(5).max(300),
  }),
  commission: z.object({
    defaultRatePercent: z.number().min(0).max(100),
  }),
  // Starting values for the executive's final bill; each line stays editable per job.
  charges: z.object({
    portalCharge: z.number().min(0).max(100_000),
    handlingCharge: z.number().min(0).max(100_000),
    gstPercent: z.number().min(0).max(28),
  }),
  notifications: z.object({
    whatsapp: z.boolean(),
    sms: z.boolean(),
    email: z.boolean(),
  }),
  otp: z.object({
    // Only enforced when an OTP provider is configured (lib/env.ts otpProviderReady).
    requireForCustomers: z.boolean(),
  }),
  uploads: z.object({
    maxSizeMb: z.number().min(1).max(25),
  }),
  content: z.object({
    brandName: z.string().min(1).max(60),
    heroTitle: z.string().min(1).max(160),
    heroSubtitle: z.string().max(400),
    supportPhone: z.string().max(30),
    supportEmail: z.string().max(120),
    serviceCities: z.string().max(400),
    aboutText: z.string().max(3000),
    faq: z.array(z.object({ q: z.string().min(1).max(300), a: z.string().min(1).max(2000) })).max(30),
    disclaimer: z.string().max(2000),
  }),
});
export type SystemSettings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: SystemSettings = {
  assignment: {
    autoAssign: true,
    radiusKm: 15,
    maxAgentsPerRound: 3,
    acceptTimeoutMinutes: 10,
    maxRounds: 3,
    requireAreaMatch: false,
    useDrivingDistance: true,
    respectWorkingHours: false,
  },
  privacy: { agentMobileVisibility: 'after_accept', showAgentEmail: false, trackingMinIntervalSeconds: 15 },
  commission: { defaultRatePercent: 20 },
  charges: { portalCharge: 200, handlingCharge: 100, gstPercent: 18 },
  notifications: { whatsapp: true, sms: true, email: true },
  otp: { requireForCustomers: true },
  uploads: { maxSizeMb: 10 },
  content: {
    brandName: 'Legalwing',
    heroTitle: 'Rent agreements, prepared at your doorstep',
    heroSubtitle:
      'Book a verified agreement expert near you. They visit, check your documents, prepare the Leave & License agreement and help both parties sign — you track every step live.',
    supportPhone: '',
    supportEmail: '',
    serviceCities: '',
    aboutText:
      'We connect property owners and tenants with verified local agreement agents. Agents visit the property, verify requirements and prepare the agreement from approved templates.',
    faq: [
      {
        q: 'Is the agreement prepared on this portal registered?',
        a: 'No. The portal prepares the agreement document. E-stamping and registration with the government are separate steps; your agent will tell you what applies in your state, and the agreement status will show each step only once it is actually done.',
      },
      {
        q: 'How is an agent assigned?',
        a: 'We look for approved, available agents nearest to your property and offer them your enquiry. The first agent to accept is assigned, and you see their details and live visit status.',
      },
      {
        q: 'Is my location shared continuously?',
        a: "Your property location is shared only with the agent you choose or who accepts your enquiry. After accepting, the agent's live location is shown to you while they share it for your visit.",
      },
    ],
    disclaimer:
      'Documents prepared here are drafts for the parties to review and sign. They are not legally registered or notarised unless the agreement status explicitly says so.',
  },
};

function deepMerge<T>(base: T, over: unknown): T {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return (over === undefined ? base : over) as T;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  if (over && typeof over === 'object' && !Array.isArray(over)) {
    for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
      if (!(k in out)) continue; // drop unknown keys
      out[k] = deepMerge(out[k], v);
    }
  }
  return out as T;
}

let cached: { value: SystemSettings; at: number } | null = null;
const TTL_MS = 15_000;

export async function getSettings(fresh = false): Promise<SystemSettings> {
  if (!fresh && cached && Date.now() - cached.at < TTL_MS) return cached.value;
  await connectDb();
  const doc = await Settings.findById('system').lean();
  const merged = deepMerge(DEFAULT_SETTINGS, doc?.data || {});
  const parsed = SettingsSchema.safeParse(merged);
  const value = parsed.success ? parsed.data : DEFAULT_SETTINGS;
  cached = { value, at: Date.now() };
  return value;
}

export async function updateSettings(patch: unknown, userId?: string): Promise<SystemSettings> {
  const current = await getSettings(true);
  const merged = deepMerge(current, patch);
  const value = SettingsSchema.parse(merged);
  await Settings.updateOne({ _id: 'system' }, { $set: { data: value, updatedBy: userId } }, { upsert: true });
  cached = { value, at: Date.now() };
  return value;
}

export function clearSettingsCache() {
  cached = null;
}
