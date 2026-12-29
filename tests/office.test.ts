import { createHmac } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { Enquiry } from '@/models/Enquiry';
import { AgreementTemplate, Attendance, Draft } from '@/models/misc';
import { acceptOffer } from '@/lib/assignment/engine';
import { attendanceMonth, markLeave, setOnline } from '@/lib/attendance';
import { hasPermission } from '@/lib/auth/permissions';
import { generateAgreementPdf } from '@/lib/agreements/service';
import { readDocument, uploadEnquiryDocument } from '@/lib/documents/service';
import { parseSpokenDraft } from '@/lib/drafts/parse';
import { DraftFieldsSchema } from '@/lib/drafts/fields';
import { BackOfficeActionSchema, backOfficeAction, stageOf, type BackOfficeAction } from '@/lib/enquiry/back-office';
import { ChargesSchema, computeCharges, recordFieldStep, shareCharges, submitToBackOffice } from '@/lib/enquiry/charges';
import { agentStatusAction, loadForActor } from '@/lib/enquiry/service';
import { customerView } from '@/lib/enquiry/views';
import { validSignature } from '@/lib/payments/razorpay';
import { getSettings } from '@/lib/settings';
import { ORIGIN, makeAdmin, makeAgent, makeCustomer, newEnquiry, north, setAssignment, tinyPdf } from './helpers';

const BILL = { items: [{ name: 'Rent Agreement Service Fee', price: 799 }, { name: 'Biometric & Govt. Portal Charges', price: 200 }, { name: 'Document Handling & Processing', price: 100 }], gstPercent: 18 };

describe('charges, payment signature and roles', () => {
  it('computes the breakup of the sample bill on the server', () => {
    const c = computeCharges(BILL);
    expect(c).toMatchObject({ gst: 198, total: 1297 });
    expect(c.items.at(-1)).toMatchObject({ code: 'gst', price: 198 });
    expect(computeCharges({ ...BILL, gstPercent: 0 }).items).toHaveLength(3);
    expect(ChargesSchema.safeParse({ items: [{ name: 'x fee', price: -5 }], gstPercent: 18 }).success).toBe(false);
  });
  it('accepts only a genuine Razorpay signature', () => {
    const sig = createHmac('sha256', 'secret').update('order_1|pay_1').digest('hex');
    expect(validSignature('order_1', 'pay_1', sig, 'secret')).toBe(true);
    expect(validSignature('order_2', 'pay_1', sig, 'secret')).toBe(false);
    expect(validSignature('order_1', 'pay_1', sig, 'other')).toBe(false);
    expect(validSignature('order_1', 'pay_1', '', 'secret')).toBe(false);
  });
  it('back office staff run the queue but cannot touch bookings, staff or money', () => {
    expect(hasPermission('back_office', 'backoffice.manage')).toBe(true);
    for (const p of ['enquiries.manage', 'agents.manage', 'expenses.manage', 'settings.manage'] as const) expect(hasPermission('back_office', p)).toBe(false);
    expect(hasPermission('support', 'backoffice.manage')).toBe(false);
  });
});

describe('spoken draft', () => {
  it('reads English', () => {
    const f = parseSpokenDraft('Owner name is Ramesh Patil, tenant name is Priya Deshmukh. Rent 25,000 rupees, deposit 1 lakh. For 11 months, lock in 6 months. Pin code 411038');
    expect(f).toMatchObject({ ownerName: 'Ramesh Patil', tenantName: 'Priya Deshmukh', monthlyRent: 25000, securityDeposit: 100000, durationMonths: 11, lockInMonths: 6, pinCode: '411038' });
  });
  it('reads Marathi with Devanagari digits', () => {
    const f = parseSpokenDraft('भाडे २५ हजार रुपये, डिपॉझिट ५०००० रुपये, कालावधी ११ महिने');
    expect(f).toMatchObject({ monthlyRent: 25000, securityDeposit: 50000, durationMonths: 11 });
  });
  it('fills nothing it did not hear, and drops unknown fields such as ID numbers', () => {
    expect(parseSpokenDraft('hello how are you')).toEqual({});
    expect(DraftFieldsSchema.parse({ ownerName: 'A B', aadhaar: '123412341234' })).toEqual({ ownerName: 'A B' });
  });
});

describe('attendance', () => {
  const at = (t: string) => new Date(`${t}+05:30`);
  it('counts online time once, ends a session at midnight and protects worked days from leave', async () => {
    const a = await makeAgent(north(ORIGIN, 40), { availability: 'offline' });
    const id = a.agentProfileId;
    await setOnline(id, true, at('2026-11-10T10:00:00'));
    await setOnline(id, true, at('2026-11-10T11:00:00')); // second tap
    await Promise.all([setOnline(id, false, at('2026-11-10T13:00:00')), setOnline(id, false, at('2026-11-10T13:00:00'))]);
    let m = await attendanceMonth(id, '2026-11', at('2026-11-10T14:00:00'));
    expect(m).toMatchObject({ workingDays: 1, minutes: 180 });
    await setOnline(id, true, at('2026-11-10T23:00:00')); // forgot to go offline
    m = await attendanceMonth(id, '2026-11', at('2026-11-12T09:00:00'));
    expect(m.minutes).toBe(240);
    await setOnline(id, true, at('2026-11-12T09:00:00'));
    m = await attendanceMonth(id, '2026-11', at('2026-11-12T10:00:00'));
    expect(m).toMatchObject({ workingDays: 2, minutes: 300 });
    expect(await markLeave(id, '2026-11-10', true)).toBe(false);
    expect(await markLeave(id, '2026-11-11', true, 'Family')).toBe(true);
    expect((await attendanceMonth(id, '2026-11', at('2026-11-12T10:00:00'))).leaveDays).toBe(1);
    expect(await Attendance.countDocuments({ agentId: id })).toBe(3);
  });
});

describe('visit → amount → back office → client', () => {
  beforeAll(async () => {
    await setAssignment({ maxAgentsPerRound: 1, radiusKm: 15, autoAssign: true });
    await AgreementTemplate.create({ name: 'T', body: '{{owner_name}} {{tenant_name}}', isDefault: true, active: true });
  });

  it('runs the whole path in order and only in order', async () => {
    const customer = await makeCustomer();
    const agent = await makeAgent(north(ORIGIN, 1));
    const admin = await makeAdmin('back_office');
    const draft = await Draft.create({ userId: customer.id, role: 'customer', source: 'manual', fields: { maintenanceAmount: 2000, lockInMonths: 6 } });
    const { enquiry } = await newEnquiry(customer, ORIGIN, { visitType: 'nri', draftId: String(draft._id) });
    const id = String(enquiry._id);
    expect(enquiry.visitType).toBe('nri');
    await acceptOffer(id, agent.agentProfileId, agent.id);
    await recordFieldStep(id, agent, { action: 'client_called' });
    await agentStatusAction(id, agent, 'on_the_way');
    await agentStatusAction(id, agent, 'arrived', undefined, north(ORIGIN, 0.05));
    expect((await Enquiry.findById(id).lean())!.field?.arrivalGps?.verified).toBe(true);
    await expect(shareCharges(id, agent, BILL)).rejects.toMatchObject({ status: 409 });
    await agentStatusAction(id, agent, 'in_progress');
    await generateAgreementPdf(id, agent);
    await expect(recordFieldStep(id, agent, { action: 'biometric_done' })).rejects.toMatchObject({ status: 409 });
    await expect(recordFieldStep(id, agent, { action: 'portal_done' })).rejects.toMatchObject({ status: 400 });
    await recordFieldStep(id, agent, { action: 'portal_done', reference: 'APP-1' });
    await recordFieldStep(id, agent, { action: 'biometric_done' });
    await expect(submitToBackOffice(id, agent)).rejects.toMatchObject({ status: 409 });
    await uploadEnquiryDocument(id, agent, tinyPdf(), 'signed_agreement');
    await expect(submitToBackOffice(id, agent)).rejects.toMatchObject({ code: 'amount_required' });

    await expect(shareCharges(id, customer, BILL)).rejects.toMatchObject({ status: 403 });
    await shareCharges(id, agent, BILL);
    const cv = await customerView((await loadForActor(id, customer)).enq, await getSettings());
    expect(cv.pricing).toMatchObject({ total: 1297 });
    expect(cv.pricing?.sharedAt).toBeTruthy();

    const act = (a: Record<string, unknown>) => backOfficeAction(id, admin, BackOfficeActionSchema.parse(a) as BackOfficeAction);
    await expect(act({ action: 'forward_to_challan' })).rejects.toMatchObject({ status: 409 }); // not handed over yet
    const sent = await submitToBackOffice(id, agent);
    expect(sent.status).toBe('completed');
    expect(sent.commission?.amount).toBe(Math.round(((1297 - 198) * sent.commission!.ratePercent!) / 100)); // GST earns no commission
    await expect(shareCharges(id, agent, BILL)).rejects.toMatchObject({ status: 409 });

    await expect(act({ action: 'forward_to_challan' })).rejects.toMatchObject({ code: 'checks_required' });
    await expect(act({ action: 'submit_government', reference: 'G-1' })).rejects.toMatchObject({ status: 409 });
    await act({ action: 'save_checks', checks: { terms: true, kyc: true, property: true, draft: true, documents: true } });
    const moved = await Promise.allSettled([act({ action: 'forward_to_challan' }), act({ action: 'forward_to_challan' })]);
    expect(moved.filter((m) => m.status === 'fulfilled')).toHaveLength(1);
    await expect(act({ action: 'submit_government', reference: 'GOV-1' })).rejects.toMatchObject({ status: 409 });
    await act({ action: 'save_challan', grn: 'MH0001', challanDate: '2026-12-01', challanAmount: 1000, dscNumber: 'DSC-1', dscDate: '2026-12-01' });
    await act({ action: 'submit_government', reference: 'GOV-1' });
    await act({ action: 'raise_query', text: 'Address proof unclear' });
    await expect(act({ action: 'complete', registrationReference: 'REG-1' })).rejects.toMatchObject({ status: 409 });
    await act({ action: 'resolve_query', reply: 'Clear copy sent' });
    await act({ action: 'follow_up', note: 'Called the office', nextAt: '2026-12-05' });
    await expect(act({ action: 'complete', registrationReference: 'REG-1' })).rejects.toMatchObject({ code: 'documents_required' });
    await uploadEnquiryDocument(id, admin, tinyPdf(), 'government_challan');
    const reg = await uploadEnquiryDocument(id, admin, tinyPdf(), 'registered_agreement');
    await expect(readDocument(reg.id, customer)).rejects.toMatchObject({ status: 404 });
    const done = await act({ action: 'complete', registrationReference: 'REG-1' });
    expect(stageOf(done)).toBe('completed');
    expect((await readDocument(reg.id, customer)).buf.length).toBeGreaterThan(0);
    // Office-only history never reaches the customer.
    const after = JSON.stringify(await customerView((await loadForActor(id, customer)).enq, await getSettings()));
    expect(after).not.toContain('Address proof unclear');
    expect(after).not.toContain('MH0001 ');
    expect((await Draft.findById(draft._id).lean())!.enquiryId?.toString()).toBe(id);
  });
});
