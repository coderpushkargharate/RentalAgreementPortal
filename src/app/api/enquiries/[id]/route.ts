import { route, ok, forbidden } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { hasPermission } from '@/lib/auth/permissions';
import { loadForActor } from '@/lib/enquiry/service';
import { adminView, agentView, customerView } from '@/lib/enquiry/views';
import { runAssignmentRound } from '@/lib/assignment/engine';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export const GET = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req);
  let { enq, relation } = await loadForActor(id, actor);
  // Advance a timed-out offer round lazily when someone looks at it.
  if (enq.status === 'offered' && enq.assignment?.roundExpiresAt && new Date(enq.assignment.roundExpiresAt) <= new Date()) {
    await runAssignmentRound(enq._id).catch(() => null);
    const again = await loadForActor(id, actor).catch(() => null);
    if (!again) throw forbidden('This offer is no longer available.');
    ({ enq, relation } = again);
  }
  const settings = await getSettings();
  if (relation === 'customer') return ok(await customerView(enq, settings));
  if (relation === 'assigned_agent' || relation === 'offered_agent') return ok(await agentView(enq, actor.agentProfileId!, relation));
  if (!hasPermission(actor.adminRole, 'enquiries.view')) throw forbidden();
  return ok(await adminView(enq, { canSeeLocation: hasPermission(actor.adminRole, 'agents.location') }));
});
