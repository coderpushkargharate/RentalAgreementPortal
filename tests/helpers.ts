import { randomUUID } from 'node:crypto';
import { User } from '@/models/User';
import { AgentProfile } from '@/models/AgentProfile';
import { ServicePricing } from '@/models/misc';
import { toPoint, type LatLng } from '@/lib/geo';
import type { Actor } from '@/lib/auth/guard';
import { createEnquiry } from '@/lib/enquiry/service';
import { EnquiryCreateSchema } from '@/lib/validation';
import { updateSettings } from '@/lib/settings';

// Pune, Kothrud — the reference point for distance tests.
export const ORIGIN: LatLng = { lat: 18.5074, lng: 73.8077 };

/** Offset a point by roughly `km` to the north. */
export const north = (p: LatLng, km: number): LatLng => ({ lat: p.lat + km / 111.2, lng: p.lng });

let seq = 0;
const mobileN = () => `9${String(100000000 + ++seq).slice(-9)}`;

export async function makeCustomer(): Promise<Actor> {
  const u = await User.create({ role: 'customer', name: `Customer ${seq}`, mobile: mobileN(), passwordHash: 'x' });
  return { id: String(u._id), role: 'customer', name: u.name, mobile: u.mobile };
}

export async function makeAdmin(adminRole: 'super_admin' | 'manager' | 'back_office' | 'support' = 'super_admin'): Promise<Actor> {
  const u = await User.create({ role: 'admin', adminRole, name: `Admin ${seq}`, mobile: mobileN(), email: `admin${++seq}@example.test`, passwordHash: 'x' });
  return { id: String(u._id), role: 'admin', adminRole, name: u.name, mobile: u.mobile, email: u.email || undefined };
}

export async function makeAgent(
  at: LatLng,
  opts: { verification?: 'pending' | 'approved' | 'rejected' | 'suspended'; availability?: 'available' | 'busy' | 'offline'; priority?: number; pinCodes?: string[]; serviceAreas?: string[]; disabled?: boolean; deleted?: boolean; name?: string } = {},
): Promise<Actor & { agentProfileId: string }> {
  const u = await User.create({ role: 'agent', name: opts.name || `Agent ${seq}`, mobile: mobileN(), email: `agent${++seq}@example.test`, passwordHash: 'x', status: opts.disabled ? 'disabled' : 'active' });
  const p = await AgentProfile.create({
    userId: u._id,
    address: 'Test address',
    city: 'Pune',
    baseLocation: toPoint(at),
    availability: opts.availability ?? 'available',
    verificationStatus: opts.verification ?? 'approved',
    priority: opts.priority ?? 0,
    pinCodes: opts.pinCodes ?? [],
    serviceAreas: opts.serviceAreas ?? [],
    deletedAt: opts.deleted ? new Date() : null,
  });
  return { id: String(u._id), role: 'agent', name: u.name, mobile: u.mobile, agentProfileId: String(p._id), agentVerification: p.verificationStatus };
}

export function enquiryInput(at: LatLng = ORIGIN, over: Record<string, unknown> = {}) {
  const future = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
  return EnquiryCreateSchema.parse({
    idempotencyKey: randomUUID(),
    customerName: 'Asha Kulkarni',
    customerRole: 'tenant',
    property: { address: 'Flat 12, Sunshine Apartments, Karve Road', area: 'Kothrud', city: 'Pune', pinCode: '411038', type: '1bhk', lat: at.lat, lng: at.lng, locationSource: 'map' },
    owner: { name: 'Ramesh Patil', mobile: '9822000001', address: 'Baner, Pune' },
    tenant: { name: 'Asha Kulkarni', mobile: '9822000002', address: 'Nashik' },
    terms: { durationMonths: 11, monthlyRent: 18000, securityDeposit: 50000, startDate: future },
    requiredServices: [],
    preferredVisit: { date: future, slot: 'morning' },
    instructions: 'Call before coming',
    ...over,
  });
}

export async function newEnquiry(customer: Actor, at: LatLng = ORIGIN, over: Record<string, unknown> = {}) {
  return createEnquiry(customer, enquiryInput(at, over));
}

export async function setAssignment(patch: Record<string, unknown>) {
  await updateSettings({ assignment: patch });
}

export async function seedPricing() {
  await ServicePricing.updateOne({ code: 'drafting' }, { $set: { name: 'Agreement drafting', price: 999, active: true } }, { upsert: true });
  await ServicePricing.updateOne({ code: 'doorstep' }, { $set: { name: 'Doorstep visit', price: 500, active: true } }, { upsert: true });
}

/** A minimal valid PDF / PNG for upload tests. */
export const tinyPdf = () => new File([Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')], 'signed.pdf', { type: 'application/pdf' });
export const tinyPng = () =>
  new File([Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex')], 'photo.png', { type: 'image/png' });
