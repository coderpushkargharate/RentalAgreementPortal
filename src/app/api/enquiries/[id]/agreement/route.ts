import { route, ok, parseJson, forbidden } from '@/lib/http';
import { requireUser } from '@/lib/auth/guard';
import { loadForActor } from '@/lib/enquiry/service';
import { AgreementDetailsSchema, ensureAgreement, updateAgreementDetails } from '@/lib/agreements/service';
import { AgreementTemplate } from '@/models/misc';

export const dynamic = 'force-dynamic';

export const GET = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req);
  const { enq, relation } = await loadForActor(id, actor);
  if (relation === 'offered_agent') throw forbidden();
  const ag = await ensureAgreement(enq);
  const templates =
    relation === 'customer'
      ? []
      : (await AgreementTemplate.find({ active: true, deletedAt: null }, { name: 1, version: 1, legalReviewStatus: 1, isDefault: 1, state: 1 }).lean()).map((t) => ({
          id: String(t._id),
          name: t.name,
          version: t.version,
          legalReviewStatus: t.legalReviewStatus,
          isDefault: t.isDefault,
          state: t.state,
        }));
  return ok({ agreement: ag.toObject(), templates });
});

export const PUT = route<{ id: string }>(async (req, { id }) => {
  const actor = await requireUser(req, ['agent', 'admin']);
  const body = await parseJson(req, AgreementDetailsSchema);
  return ok(await updateAgreementDetails(id, actor, body));
});
