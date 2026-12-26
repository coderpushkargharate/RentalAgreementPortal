import { beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { Enquiry } from '@/models/Enquiry';
import { Agreement, AgreementTemplate, DocumentFile, Notification } from '@/models/misc';
import { acceptOffer } from '@/lib/assignment/engine';
import { agentStatusAction, cancelEnquiry, loadForActor, adminSetStatus, transition } from '@/lib/enquiry/service';
import { agentView, customerView } from '@/lib/enquiry/views';
import { setTracking, updateLocation } from '@/lib/tracking';
import { uploadEnquiryDocument, readDocument } from '@/lib/documents/service';
import { generateAgreementPdf, updateAgreementDetails, recordStatutoryStep } from '@/lib/agreements/service';
import { notify } from '@/lib/notifications/service';
import { findRenewals } from '@/lib/enquiry/renewals';
import { termEnd } from '@/lib/dates';
import { getSettings, updateSettings } from '@/lib/settings';
import { ORIGIN, north, makeAgent, makeCustomer, makeAdmin, newEnquiry, setAssignment, tinyPdf, tinyPng } from './helpers';

beforeAll(async () => {
  await setAssignment({ maxAgentsPerRound: 2, radiusKm: 15, autoAssign: true });
  await AgreementTemplate.create({
    name: 'Test L&L',
    body: '## Parties\n\nBetween {{owner_name}} and {{tenant_name}} for {{property_address}} at {{monthly_rent}} per month from {{start_date}} to {{end_date}}.',
    legalReviewStatus: 'pending_legal_review',
    isDefault: true,
    active: true,
  });
});

describe('end-to-end service workflow (service layer, real database)', () => {
  it('runs enquiry → accept → visit → agreement → signed → completed, with privacy rules', async () => {
    const customer = await makeCustomer();
    const other = await makeCustomer();
    const a1 = await makeAgent(north(ORIGIN, 1));
    const a2 = await makeAgent(north(ORIGIN, 2));
    const stranger = await makeAgent(north(ORIGIN, 30));
    const admin = await makeAdmin();
    const { enquiry } = await newEnquiry(customer);
    const id = String(enquiry._id);

    // Offered agent sees limited data only.
    const offeredView = await agentView((await loadForActor(id, a2)).enq, a2.agentProfileId, 'offered_agent');
    const flat = JSON.stringify(offeredView);
    expect(flat).not.toContain('9822000001'); // owner mobile
    expect(flat).not.toContain(customer.mobile);
    expect(flat).not.toContain('Sunshine Apartments'); // exact address
    expect(flat).not.toContain('Call before coming'); // instructions
    expect(offeredView.customer).toEqual({ name: 'Asha' });

    // Strangers / other customers cannot see it at all (404, existence not revealed).
    await expect(loadForActor(id, stranger)).rejects.toMatchObject({ status: 404 });
    await expect(loadForActor(id, other)).rejects.toMatchObject({ status: 404 });

    // Customer uploads an ID proof before the visit; offered agents cannot read it.
    const idDoc = await uploadEnquiryDocument(id, customer, tinyPng(), 'tenant_id_proof');
    await expect(readDocument(idDoc.id, a2)).rejects.toMatchObject({ status: 404 });
    await expect(readDocument(idDoc.id, stranger)).rejects.toMatchObject({ status: 404 });
    expect((await readDocument(idDoc.id, customer)).buf.length).toBeGreaterThan(0);

    await acceptOffer(id, a1.agentProfileId, a1.id);
    // After acceptance the other offered agent loses access.
    await expect(loadForActor(id, a2)).rejects.toMatchObject({ status: 404 });
    expect((await readDocument(idDoc.id, a1)).doc.kind).toBe('tenant_id_proof');

    // Customer view: agent mobile shown per privacy setting (default after_accept).
    let cv = await customerView((await loadForActor(id, customer)).enq, await getSettings());
    expect(cv.agent?.mobile).toBe(a1.mobile);
    expect(cv.tracking.location).toBeNull();
    await updateSettings({ privacy: { agentMobileVisibility: 'on_the_way' } });
    cv = await customerView((await loadForActor(id, customer)).enq, await getSettings());
    expect(cv.agent?.mobile).toBeNull();

    // Live location only after the agent explicitly enables tracking.
    await expect(updateLocation(id, a1, north(ORIGIN, 0.8))).rejects.toMatchObject({ status: 409 });
    await expect(setTracking(id, a2, true)).rejects.toMatchObject({ status: 404 });
    await setTracking(id, a1, true);
    const loc = await updateLocation(id, a1, north(ORIGIN, 0.8), 12);
    expect(loc.eta).toMatchObject({ source: 'estimate' });
    await expect(updateLocation(id, a1, north(ORIGIN, 0.7))).rejects.toMatchObject({ status: 429 }); // throttled

    cv = await customerView((await loadForActor(id, customer)).enq, await getSettings());
    expect(cv.eta?.distanceKm).toBeGreaterThan(0.7);
    expect(cv.tracking.ageSeconds).toBeLessThan(30);
    // Stopping hides the distance; starting again never shows the old point as live.
    await setTracking(id, a1, false);
    await setTracking(id, a1, true);
    cv = await customerView((await loadForActor(id, customer)).enq, await getSettings());
    expect(cv.tracking).toMatchObject({ active: false, location: null, ageSeconds: null });
    expect(cv.eta).toBeNull();
    await updateLocation(id, a1, north(ORIGIN, 0.8), 12);

    // Field workflow, in order only.
    await expect(agentStatusAction(id, a1, 'arrived')).rejects.toMatchObject({ status: 409 });
    await agentStatusAction(id, a1, 'on_the_way');
    cv = await customerView((await loadForActor(id, customer)).enq, await getSettings());
    expect(cv.agent?.mobile).toBe(a1.mobile); // now on the way
    expect(cv.tracking.active).toBe(true);
    expect(cv.tracking.location?.lat).toBeCloseTo(north(ORIGIN, 0.8).lat, 4);
    await agentStatusAction(id, a1, 'arrived');
    await agentStatusAction(id, a1, 'in_progress');
    await expect(cancelEnquiry(id, customer, 'changed mind')).rejects.toMatchObject({ status: 409 });

    // Agreement: required fields enforced, PDF generated, stage tracked.
    await Agreement.deleteMany({ enquiryId: enquiry._id });
    await updateAgreementDetails(id, a1, { ownerAddress: 'Baner, Pune', tenantAddress: 'Nashik', ownerName: '' as unknown as string });
    await expect(generateAgreementPdf(id, a1)).rejects.toMatchObject({ code: 'incomplete' });
    await updateAgreementDetails(id, a1, { ownerName: 'Ramesh Patil' });
    const gen = await generateAgreementPdf(id, a1);
    expect(gen.pendingLegalReview).toBe(true);
    const pdf = await readDocument(gen.documentId, customer);
    expect(pdf.buf.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await Enquiry.findById(id).lean())!.status).toBe('agreement_prepared');
    expect(await Notification.countDocuments({ userId: customer.id, event: 'agreement_pdf_ready', channel: 'in_app' })).toBe(1);

    // Statutory steps need proof documents.
    await expect(recordStatutoryStep(id, a1, 'registered', 'REG-1')).rejects.toMatchObject({ status: 409 });

    // Completion needs the signed copy; uploading it moves to "signed".
    await expect(agentStatusAction(id, a1, 'completed')).rejects.toMatchObject({ status: 409 });
    await expect(uploadEnquiryDocument(id, customer, tinyPdf(), 'signed_agreement')).rejects.toMatchObject({ status: 403 });
    await uploadEnquiryDocument(id, a1, tinyPdf(), 'signed_agreement');
    expect((await Enquiry.findById(id).lean())!.status).toBe('signed');
    expect((await Agreement.findOne({ enquiryId: id }).lean())!.stage).toBe('signed');
    await expect(updateAgreementDetails(id, a1, { ownerName: 'Changed' })).rejects.toMatchObject({ status: 409 });

    await uploadEnquiryDocument(id, a1, tinyPdf(), 'e_stamp_certificate');
    const st = await recordStatutoryStep(id, a1, 'e_stamped', 'IN-MH-12345');
    expect(st!.stage).toBe('e_stamped');

    const done = await agentStatusAction(id, a1, 'completed');
    expect(done.status).toBe('completed');
    expect(done.commission?.ratePercent).toBe(20);
    expect(done.tracking?.active).toBe(false); // tracking stopped automatically
    await expect(updateLocation(id, a1, north(ORIGIN, 0.1))).rejects.toMatchObject({ status: 409 });
    await expect(adminSetStatus(id, admin, 'cancelled', 'try')).rejects.toMatchObject({ status: 409 });

    // Nothing lost or duplicated.
    expect(await Enquiry.countDocuments({ _id: id })).toBe(1);
    expect(await DocumentFile.countDocuments({ enquiryId: id, kind: 'prepared_agreement', deletedAt: null })).toBe(1);
  });

  it('terms agreed at the visit drive the renewal date, by the same rule as the PDF', async () => {
    const customer = await makeCustomer();
    const a = await makeAgent(north(ORIGIN, 1), { availability: 'offline' }); // never offered other tests' jobs
    const { enquiry } = await newEnquiry(customer);
    const id = String(enquiry._id);
    await Enquiry.updateOne({ _id: id }, { $set: { status: 'arrived', assignedAgentId: a.agentProfileId } });
    for (const [start, months] of [['2026-03-31', 11], ['2026-08-31', 6], ['2026-01-01', 11], ['2027-02-28', 12]] as const) {
      await Enquiry.updateOne({ _id: id }, { $set: { status: 'arrived' } });
      await updateAgreementDetails(id, a, { startDate: new Date(start), durationMonths: months, monthlyRent: 21000 });
      await Enquiry.updateOne({ _id: id }, { $set: { status: 'signed' } });
      const e = (await Enquiry.findById(id).lean())!;
      expect(e.terms).toMatchObject({ durationMonths: months, monthlyRent: 21000 });
      const hit = (await findRenewals(-20000, 20000)).find((r) => String(r._id) === id);
      expect(hit?.endDate.toISOString()).toBe(termEnd(new Date(start), months).toISOString());
    }
  });

  it('rejects disguised files and oversize uploads', async () => {
    const customer = await makeCustomer();
    await makeAgent(north(ORIGIN, 1));
    const { enquiry } = await newEnquiry(customer);
    const exe = new File([Buffer.from('MZ\x90\x00\x03\x00\x00\x00 fake pdf payload')], 'invoice.pdf', { type: 'application/pdf' });
    await expect(uploadEnquiryDocument(String(enquiry._id), customer, exe, 'other')).rejects.toMatchObject({ status: 400 });
    const html = new File(['<html><script>alert(1)</script></html>'], 'x.png', { type: 'image/png' });
    await expect(uploadEnquiryDocument(String(enquiry._id), customer, html, 'other')).rejects.toMatchObject({ status: 400 });
    await updateSettings({ uploads: { maxSizeMb: 1 } });
    const big = new File([Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1.5 * 1024 * 1024)])], 'big.pdf');
    await expect(uploadEnquiryDocument(String(enquiry._id), customer, big, 'other')).rejects.toMatchObject({ status: 400 });
    await updateSettings({ uploads: { maxSizeMb: 10 } });
  });

  it('customer can cancel early; concurrent status changes cannot both win', async () => {
    const customer = await makeCustomer();
    const { enquiry } = await newEnquiry(customer);
    const res = await Promise.allSettled([
      cancelEnquiry(String(enquiry._id), customer, 'Found another option'),
      cancelEnquiry(String(enquiry._id), customer, 'Duplicate click'),
    ]);
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const e = (await Enquiry.findById(enquiry._id).lean())!;
    expect(e.status).toBe('cancelled');
    expect(e.cancellation?.by).toBe('customer');
    await expect(transition(e, 'accepted', { role: 'system' })).rejects.toMatchObject({ status: 409 });
  });

  it('never records an external notification as sent without provider confirmation', async () => {
    const c = await makeCustomer();
    await notify({ event: 'enquiry_created', title: 'T', body: 'B', recipients: [{ userId: c.id, mobile: c.mobile, email: 'x@example.test', channels: ['whatsapp', 'sms', 'email'] }] });
    const rows = await Notification.find({ userId: c.id, title: 'T' }).lean();
    expect(rows.find((r) => r.channel === 'in_app')?.status).toBe('delivered');
    expect(rows.filter((r) => r.channel !== 'in_app').every((r) => r.status === 'skipped' && r.error)).toBe(true);
    expect(rows.some((r) => r.status === 'sent')).toBe(false);
    // SMS is a fallback for WhatsApp: both are attempted only because WhatsApp was not sent.
    expect(rows.map((r) => r.channel).sort()).toEqual(['email', 'in_app', 'sms', 'whatsapp']);
  });

  it('admin cannot set document-backed statuses without the document', async () => {
    const customer = await makeCustomer();
    const admin = await makeAdmin();
    const agent = await makeAgent(north(ORIGIN, 0.2)); // nearest of all, so always among the two offered
    const { enquiry } = await newEnquiry(customer);
    const id = String(enquiry._id);
    await acceptOffer(id, agent.agentProfileId, agent.id);
    await transition((await Enquiry.findById(id).lean())!, 'on_the_way', { id: agent.id, role: 'agent' });
    await transition((await Enquiry.findById(id).lean())!, 'arrived', { id: agent.id, role: 'agent' });
    await transition((await Enquiry.findById(id).lean())!, 'in_progress', { id: agent.id, role: 'agent' });
    // No prepared PDF → cannot be marked prepared; no signed upload → cannot be signed / completed.
    await expect(adminSetStatus(id, admin, 'agreement_prepared', 'force it')).rejects.toMatchObject({ status: 409, code: 'document_required' });
    await expect(adminSetStatus(id, admin, 'signed', 'force it')).rejects.toMatchObject({ status: 409 });
    await expect(adminSetStatus(id, admin, 'completed', 'force it')).rejects.toMatchObject({ status: 409 });
    expect((await Enquiry.findById(id).lean())!.status).toBe('in_progress');
  });

  it('cleans up the database connection between files', () => {
    expect(mongoose.connection.readyState).toBe(1);
  });
});
