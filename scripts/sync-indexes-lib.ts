import { User } from '../src/models/User';
import { AgentProfile } from '../src/models/AgentProfile';
import { Enquiry } from '../src/models/Enquiry';
import * as misc from '../src/models/misc';

/** Create / update every collection's indexes (2dsphere, unique, TTL). */
export async function syncAllIndexes() {
  const all = [User, AgentProfile, Enquiry, ...Object.values(misc).filter((m) => typeof m === 'function' && 'syncIndexes' in m)] as { modelName: string; syncIndexes: () => Promise<unknown> }[];
  for (const m of all) {
    await m.syncIndexes();
  }
  console.log(`✓ Indexes synced for ${all.length} collections`);
}
