import { z } from 'zod';
import { route, ok, badRequest } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { AgentProfileInput, splitList } from '@/lib/validation';
import { uploadAgentPhoto } from '@/lib/documents/service';
import { fromPoint, toPoint } from '@/lib/geo';
import { AGENT_AVAILABILITY } from '@/lib/constants';
import { AgentProfile } from '@/models/AgentProfile';
import { User } from '@/models/User';
import { setOnline } from '@/lib/attendance';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  const actor = await requireUser(req, ['agent']);
  const p = await AgentProfile.findById(actor.agentProfileId).lean();
  const u = await User.findById(actor.id, { name: 1, mobile: 1, email: 1 }).lean();
  if (!p || !u) throw badRequest('Profile not found');
  return ok({
    id: String(p._id),
    name: u.name,
    mobile: u.mobile,
    email: u.email,
    address: p.address,
    city: p.city,
    serviceAreas: p.serviceAreas,
    pinCodes: p.pinCodes,
    baseLocation: fromPoint(p.baseLocation),
    workingHours: p.workingHours,
    availability: p.availability,
    verificationStatus: p.verificationStatus,
    verificationNote: p.verificationNote,
    commissionRatePercent: p.commissionRatePercent,
    photoUrl: p.photoDocId ? `/api/documents/${p.photoDocId}` : null,
  });
});

const Patch = z.object({
  availability: z.enum(AGENT_AVAILABILITY).optional(),
  profile: AgentProfileInput.partial().optional(),
});

// Agents update availability and their own service details. Verification,
// priority and commission are admin-only and cannot be set here.
export const PATCH = route(async (req) => {
  const actor = await requireUser(req, ['agent']);
  const ct = req.headers.get('content-type') || '';
  if (ct.includes('multipart/form-data')) {
    const form = await req.formData();
    const photo = form.get('photo');
    if (!(photo instanceof File)) throw badRequest('Attach a photo.');
    const id = await uploadAgentPhoto(actor.id, photo);
    await AgentProfile.updateOne({ _id: actor.agentProfileId }, { $set: { photoDocId: id } });
    return ok({ photoUrl: `/api/documents/${id}` });
  }
  const raw = (await req.json().catch(() => ({}))) as { profile?: Record<string, unknown> };
  if (raw.profile) {
    if ('serviceAreas' in raw.profile) raw.profile.serviceAreas = splitList(raw.profile.serviceAreas);
    if ('pinCodes' in raw.profile) raw.profile.pinCodes = splitList(raw.profile.pinCodes);
  }
  const body = Patch.parse(raw);
  const set: Record<string, unknown> = {};
  if (body.availability) {
    if (actor.agentVerification !== 'approved' && body.availability === 'available') throw badRequest('You can go available once an admin approves your account.');
    set.availability = body.availability;
  }
  const p = body.profile;
  if (p) {
    for (const k of ['address', 'city', 'serviceAreas', 'pinCodes', 'workingHours'] as const) if (p[k] !== undefined) set[k] = p[k];
    if (p.baseLat != null && p.baseLng != null) set.baseLocation = toPoint({ lat: p.baseLat, lng: p.baseLng });
  }
  await AgentProfile.updateOne({ _id: actor.agentProfileId }, { $set: set });
  if (body.availability) await setOnline(actor.agentProfileId!, body.availability !== 'offline');
  return ok({ updated: true });
});
