import { route, ok, clientIp } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { rateLimit } from '@/lib/rate-limit';
import { loadForActor } from '@/lib/enquiry/service';
import { routeForEnquiry } from '@/lib/tracking';

export const dynamic = 'force-dynamic';

// Route polyline + ETA between the agent and the property (Routes API, cached).
export const GET = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req);
  await rateLimit('route-info', `${actor.id}:${clientIp(req)}`, 30, 60);
  const { enq, relation } = await loadForActor(id, actor);
  if (relation === 'offered_agent') return ok(null);
  // Customers only get a route while the agent is sharing location; agents / admins may use the base location.
  return ok(await routeForEnquiry(enq, { allowBaseOrigin: relation !== 'customer' }));
});
