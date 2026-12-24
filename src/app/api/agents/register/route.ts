import { NextResponse } from 'next/server';
import { connectDb } from '@/lib/db';
import { route, badRequest, conflict, clientIp } from '@/lib/http';
import { AgentRegisterSchema, splitList } from '@/lib/validation';
import { rateLimit } from '@/lib/rate-limit';
import { hashPassword } from '@/lib/auth/guard';
import { signSession, setSessionCookie } from '@/lib/auth/session';
import { uploadAgentPhoto } from '@/lib/documents/service';
import { adminRecipients, notify } from '@/lib/notifications/service';
import { audit } from '@/lib/audit';
import { toPoint } from '@/lib/geo';
import { User } from '@/models/User';
import { AgentProfile } from '@/models/AgentProfile';

// Service-agent self registration (multipart: `data` JSON + optional `photo`).
// The account starts as verificationStatus "pending": no enquiries until an admin approves.
export const POST = route(async (req) => {
  await rateLimit('agent-register', clientIp(req), 5, 3600);
  const form = await req.formData().catch(() => null);
  if (!form) throw badRequest('Send the form as multipart/form-data.');
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(String(form.get('data') || '{}'));
  } catch {
    throw badRequest('Invalid form data.');
  }
  raw.serviceAreas = splitList(raw.serviceAreas);
  raw.pinCodes = splitList(raw.pinCodes);
  const body = AgentRegisterSchema.parse(raw);
  await connectDb();
  if (await User.exists({ role: 'agent', mobile: body.mobile })) throw conflict('An agent account with this mobile already exists. Please sign in.');
  if (await User.exists({ role: 'agent', email: body.email })) throw conflict('An agent account with this email already exists.');

  const user = await User.create({ role: 'agent', name: body.name, mobile: body.mobile, email: body.email, passwordHash: await hashPassword(body.password), address: body.address });
  try {
    const photo = form.get('photo');
    const photoDocId = photo instanceof File && photo.size > 0 ? await uploadAgentPhoto(String(user._id), photo) : undefined;
    await AgentProfile.create({
      userId: user._id,
      photoDocId,
      address: body.address,
      city: body.city,
      serviceAreas: body.serviceAreas,
      pinCodes: body.pinCodes,
      baseLocation: toPoint({ lat: body.baseLat, lng: body.baseLng }),
      workingHours: body.workingHours,
      availability: 'offline',
      verificationStatus: 'pending',
    });
  } catch (e) {
    await User.deleteOne({ _id: user._id }); // never leave a half-created account
    throw e;
  }
  await audit({ id: String(user._id), role: 'agent', name: user.name }, 'agent_registered', 'agent', String(user._id), { city: body.city }, req);
  await notify({
    event: 'agent_registered',
    title: 'New agent registration',
    body: `${body.name} (${body.city}) registered and is waiting for verification.`,
    path: '/admin/agents?status=pending',
    recipients: await adminRecipients(),
  });
  const { token, maxAge } = await signSession({ sub: String(user._id), role: 'agent', name: user.name, tv: 0 });
  const res = NextResponse.json({ ok: true, data: { id: String(user._id), status: 'pending' } }, { status: 201 });
  setSessionCookie(res, token, maxAge);
  return res;
});
