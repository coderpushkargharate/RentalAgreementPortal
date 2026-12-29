import { z } from 'zod';
import { PROPERTY_TYPES, VISIT_SLOTS, VISIT_TYPES } from './constants';

// Shared input schemas. Every API route parses its input through one of these,
// so request bodies can never smuggle MongoDB operators ({"$gt": ""}) into queries:
// fields are coerced to plain strings / numbers / booleans.

/** Normalise an Indian mobile number to 10 digits, or return null. */
export function normalizeMobile(raw: unknown): string | null {
  const digits = String(raw ?? '').replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

export const mobile = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normalizeMobile(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid 10-digit Indian mobile number' });
      return z.NEVER;
    }
    return n;
  });

export const optionalMobile = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return undefined;
    const n = normalizeMobile(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid 10-digit Indian mobile number' });
      return z.NEVER;
    }
    return n;
  });

export const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(200);
export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(200)
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(z.string().email('Enter a valid email address').optional());

export const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Use letters and at least one number');

export const pinCode = z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code');
export const name = z.string().trim().min(2, 'Enter a name').max(120);
export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
export const lat = z.coerce.number().min(-90).max(90);
export const lng = z.coerce.number().min(-180).max(180);
// India bounding box (with margin): rejects swapped or zero coordinates.
export const latLng = z
  .object({ lat, lng })
  .refine((p) => p.lat > 5 && p.lat < 38 && p.lng > 67 && p.lng < 99, 'Location must be inside India');

const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .transform((v) => new Date(`${v}T00:00:00.000Z`))
  .refine((d) => !Number.isNaN(d.getTime()), 'Invalid date');

const party = z.object({
  name: z.string().trim().max(120).optional().default(''),
  mobile: optionalMobile,
  email: optionalEmail,
  address: z.string().trim().max(500).optional().default(''),
});

export const EnquiryCreateSchema = z
  .object({
    idempotencyKey: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
    customerName: name,
    customerEmail: optionalEmail,
    customerRole: z.enum(['owner', 'tenant', 'agent_of_party']).default('tenant'),
    property: z.object({
      address: z.string().trim().min(5, 'Enter the full property address').max(500),
      area: z.string().trim().max(120).optional().default(''),
      city: z.string().trim().min(2, 'Enter the city').max(120),
      pinCode,
      type: z.enum(PROPERTY_TYPES),
      lat,
      lng,
      locationSource: z.enum(['gps', 'search', 'map', 'manual']).default('map'),
    }),
    owner: party,
    tenant: party,
    terms: z.object({
      durationMonths: z.coerce.number().int().min(1).max(60),
      monthlyRent: z.coerce.number().min(0).max(10_000_000),
      securityDeposit: z.coerce.number().min(0).max(100_000_000),
      startDate: dateStr,
    }),
    requiredServices: z.array(z.string().regex(/^[a-z0-9_]{2,40}$/)).max(20).default([]),
    preferredVisit: z.object({ date: dateStr, slot: z.enum(VISIT_SLOTS) }),
    instructions: z.string().trim().max(2000).optional().default(''),
    visitType: z.enum(VISIT_TYPES).default('my_agreement'),
    // Saved draft (image / voice) whose details start the agreement.
    draftId: objectId.optional(),
    // Agent chosen by the customer; the nearest available one otherwise.
    preferredAgentId: objectId.optional(),
  })
  .superRefine((v, ctx) => {
    const p = latLng.safeParse({ lat: v.property.lat, lng: v.property.lng });
    if (!p.success) ctx.addIssue({ code: 'custom', path: ['property', 'lat'], message: 'Pick the property location on the map (inside India)' });
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    if (v.preferredVisit.date < today) ctx.addIssue({ code: 'custom', path: ['preferredVisit', 'date'], message: 'Visit date cannot be in the past' });
  });
export type EnquiryCreateInput = z.infer<typeof EnquiryCreateSchema>;

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm');

export const AgentProfileInput = z.object({
  address: z.string().trim().min(5).max(500),
  city: z.string().trim().min(2).max(100),
  serviceAreas: z.array(z.string().trim().toLowerCase().min(2).max(80)).max(50).default([]),
  pinCodes: z.array(pinCode).max(100).default([]),
  baseLat: lat,
  baseLng: lng,
  workingHours: z
    .object({ start: hhmm, end: hhmm, days: z.array(z.number().int().min(0).max(6)).max(7) })
    .default({ start: '09:00', end: '19:00', days: [1, 2, 3, 4, 5, 6] }),
});

export const AgentRegisterSchema = AgentProfileInput.extend({
  name,
  mobile,
  email,
  password,
}).superRefine((v, ctx) => {
  if (!latLng.safeParse({ lat: v.baseLat, lng: v.baseLng }).success)
    ctx.addIssue({ code: 'custom', path: ['baseLat'], message: 'Pick your base location on the map (inside India)' });
});

/** Split "a, b; c\nd" into a clean list. */
export function splitList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  return String(v ?? '')
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** Escape user text for use inside a RegExp (search boxes). */
export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
