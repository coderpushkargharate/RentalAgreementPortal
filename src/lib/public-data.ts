import 'server-only';
import { connectDb } from './db';
import { DEFAULT_SETTINGS, getSettings, type SystemSettings } from './settings';
import { ServicePricing } from '@/models/misc';

export interface PublicPricing {
  code: string;
  name: string;
  description?: string;
  price: number;
  priceNote?: string;
}

/** Content + pricing for public pages. Falls back to defaults if the database is unreachable. */
export async function publicData(): Promise<{ content: SystemSettings['content']; pricing: PublicPricing[]; dbOk: boolean }> {
  try {
    await connectDb();
    const [settings, pricing] = await Promise.all([getSettings(), ServicePricing.find({ active: true }).sort({ sortOrder: 1, price: 1 }).lean()]);
    return {
      content: settings.content,
      pricing: pricing.map((p) => ({ code: p.code, name: p.name, description: p.description || undefined, price: p.price, priceNote: p.priceNote || undefined })),
      dbOk: true,
    };
  } catch (e) {
    console.error('[public] database unavailable', (e as Error).message);
    return { content: DEFAULT_SETTINGS.content, pricing: [], dbOk: false };
  }
}
