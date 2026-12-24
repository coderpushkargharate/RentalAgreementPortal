import { z } from 'zod';
import { route, ok, parseJson, forbidden, conflict } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { loadForActor } from '@/lib/enquiry/service';
import { logActivity } from '@/lib/enquiry/activity';
import { Enquiry } from '@/models/Enquiry';

const Body = z.object({ rating: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional() });

// Customer rates the service, or the agent records the customer's feedback on site.
export const POST = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req, ['customer', 'agent']);
  const body = await parseJson(req, Body);
  const { enq, relation } = await loadForActor(id, actor);
  if (relation !== 'customer' && relation !== 'assigned_agent') throw forbidden();
  if (!['signed', 'completed'].includes(enq.status)) throw conflict('Feedback can be added once the agreement is signed.');
  // Feedback feeds agent ratings, so it cannot be overwritten: the customer rates once;
  // an agent may record feedback on the customer's behalf only when none exists, and
  // the customer's own rating always replaces an agent-recorded one.
  const notYet = { 'feedback.rating': null };
  const filter = relation === 'customer' ? { _id: enq._id, $or: [notYet, { 'feedback.byRole': 'agent' }] } : { _id: enq._id, ...notYet };
  const r = await Enquiry.updateOne(filter, { $set: { feedback: { ...body, byRole: actor.role, at: new Date() } } });
  if (!r.modifiedCount) throw conflict('Feedback has already been recorded for this enquiry.');
  await logActivity({ enquiryId: enq._id, actorId: actor.id, actorRole: actor.role, action: 'feedback', note: `${body.rating}/5${body.comment ? ` — ${body.comment}` : ''}` });
  return ok({ saved: true });
});
