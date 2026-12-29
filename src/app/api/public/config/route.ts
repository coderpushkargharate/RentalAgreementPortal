import { connectDb } from '@/lib/db';
import { ok, route } from '@/lib/http';
import { getSettings } from '@/lib/settings';
import { env } from '@/lib/env';
import { otpRequired } from '@/lib/otp';
import { mapsServerConfigured } from '@/lib/maps/google';
import { ServicePricing } from '@/models/misc';
import { AgentProfile } from '@/models/AgentProfile';

export const dynamic = 'force-dynamic';

// Public, non-secret configuration for the customer site.
export const GET = route(async () => {
  await connectDb();
  const settings = await getSettings();
  const areas = ((await AgentProfile.distinct('serviceAreas', { verificationStatus: 'approved', deletedAt: null })) as string[]).filter(Boolean).sort().slice(0, 200);
  const pricing = await ServicePricing.find({ active: true }).sort({ sortOrder: 1, price: 1 }).lean();
  return ok({
    content: settings.content,
    pricing: pricing.map((p) => ({ code: p.code, name: p.name, description: p.description, price: p.price, priceNote: p.priceNote, mrp: p.mrp && p.mrp > p.price ? p.mrp : undefined })),
    maps: { browserKeyConfigured: Boolean(env.googleBrowserKey), serverConfigured: mapsServerConfigured() },
    areas,
    draftAi: Boolean(env.anthropicKey),
    onlinePayments: env.razorpay.configured,
    otpRequired: await otpRequired(),
  });
});
