import { describe, expect, it } from 'vitest';
import { haversineKm, estimateDrive, decodePolyline, directionsUrl } from '@/lib/geo';
import { canTransition, AGENT_STATUS_ACTIONS, TRANSITIONS } from '@/lib/enquiry/status';
import { ENQUIRY_STATUSES } from '@/lib/constants';
import { normalizeMobile, EnquiryCreateSchema, AgentRegisterSchema } from '@/lib/validation';
import { numberToWordsIndian, renderTemplate, placeholderValues, missingRequired, endDate } from '@/lib/agreements/render';
import { buildAgreementPdf, pdfSafe } from '@/lib/agreements/pdf';
import { sniffType, cleanFileName } from '@/lib/documents/validate';
import { hasPermission } from '@/lib/auth/permissions';
import { withinWorkingHours } from '@/lib/assignment/engine';
import { signSession, verifySession } from '@/lib/auth/session';
import { enquiryInput } from './helpers';

describe('geo', () => {
  it('computes great-circle distance', () => {
    // Pune → Mumbai ≈ 120 km
    expect(haversineKm({ lat: 18.5204, lng: 73.8567 }, { lat: 19.076, lng: 72.8777 })).toBeGreaterThan(115);
    expect(haversineKm({ lat: 18.5204, lng: 73.8567 }, { lat: 19.076, lng: 72.8777 })).toBeLessThan(125);
    expect(haversineKm({ lat: 18.5, lng: 73.8 }, { lat: 18.5, lng: 73.8 })).toBe(0);
  });
  it('labels drive estimates sensibly', () => {
    const e = estimateDrive({ lat: 18.5, lng: 73.8 }, { lat: 18.6, lng: 73.8 });
    expect(e.distanceKm).toBeGreaterThan(11);
    expect(e.minutes).toBeGreaterThan(20);
  });
  it('decodes Google encoded polylines', () => {
    const pts = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(pts).toHaveLength(3);
    expect(pts[0].lat).toBeCloseTo(38.5, 4);
    expect(pts[2].lng).toBeCloseTo(-126.453, 3);
  });
  it('builds a Google Maps directions link', () => {
    expect(directionsUrl({ lat: 18.5, lng: 73.8 })).toContain('destination=18.5%2C73.8');
  });
});

describe('status machine', () => {
  it('has a rule for every status and terminal states are final', () => {
    for (const s of ENQUIRY_STATUSES) expect(TRANSITIONS[s]).toBeDefined();
    expect(TRANSITIONS.completed).toEqual([]);
    expect(TRANSITIONS.cancelled).toEqual([]);
  });
  it('allows the field workflow in order only', () => {
    expect(canTransition('accepted', 'on_the_way')).toBe(true);
    expect(canTransition('on_the_way', 'arrived')).toBe(true);
    expect(canTransition('arrived', 'in_progress')).toBe(true);
    expect(canTransition('accepted', 'completed')).toBe(false);
    expect(canTransition('pending_assignment', 'arrived')).toBe(false);
    expect(canTransition('completed', 'cancelled')).toBe(false);
    expect(AGENT_STATUS_ACTIONS.signed).toBe('completed');
    expect(AGENT_STATUS_ACTIONS.in_progress).toBeUndefined(); // agreement_prepared comes from PDF generation
  });
});

describe('validation', () => {
  it('normalises Indian mobile numbers', () => {
    expect(normalizeMobile('+91 98765-43210')).toBe('9876543210');
    expect(normalizeMobile('09876543210')).toBe('9876543210');
    expect(normalizeMobile('12345')).toBeNull();
    expect(normalizeMobile('5876543210')).toBeNull();
  });
  it('accepts a valid enquiry and rejects bad ones', () => {
    expect(() => enquiryInput()).not.toThrow();
    const bad = EnquiryCreateSchema.safeParse({ ...enquiryInput(), property: { ...enquiryInput().property, pinCode: '12', lat: 0, lng: 0 } });
    expect(bad.success).toBe(false);
  });
  it('rejects MongoDB operator injection in fields', () => {
    const r = EnquiryCreateSchema.safeParse({ ...enquiryInput(), customerName: { $gt: '' } });
    expect(r.success).toBe(false);
  });
  it('rejects past visit dates and out-of-India locations', () => {
    const r = EnquiryCreateSchema.safeParse({
      ...JSON.parse(JSON.stringify(enquiryInput())),
      preferredVisit: { date: '2020-01-01', slot: 'morning' },
      terms: { durationMonths: 11, monthlyRent: 1000, securityDeposit: 1000, startDate: '2030-01-01' },
    });
    expect(r.success).toBe(false);
  });
  it('requires strong-enough agent passwords', () => {
    const r = AgentRegisterSchema.safeParse({ name: 'A B', mobile: '9876543210', email: 'a@b.co', password: 'short', address: 'Somewhere 1', city: 'Pune', baseLat: 18.5, baseLng: 73.8 });
    expect(r.success).toBe(false);
  });
});

describe('agreement rendering', () => {
  it('writes amounts in Indian words', () => {
    expect(numberToWordsIndian(18000)).toBe('Eighteen Thousand');
    expect(numberToWordsIndian(125000)).toBe('One Lakh Twenty Five Thousand');
    expect(numberToWordsIndian(10_250_000)).toBe('One Crore Two Lakh Fifty Thousand');
  });
  it('computes the end date of an 11-month agreement', () => {
    const end = (s: string, m: number) => endDate(new Date(`${s}T00:00:00Z`), m)!.toISOString().slice(0, 10);
    expect(end('2027-01-01', 11)).toBe('2027-11-30');
    // Month-end starts never spill into the following month.
    expect(end('2026-03-31', 11)).toBe('2027-02-28');
    expect(end('2026-08-31', 6)).toBe('2027-02-28');
    expect(end('2027-03-31', 11)).toBe('2028-02-29');
    expect(end('2026-02-28', 12)).toBe('2027-02-27');
  });
  it('fills placeholders and reports unfilled ones', () => {
    const v = placeholderValues({ ownerName: 'Ramesh', monthlyRent: 18000 }, { enquiryId: 'RA1' });
    const r = renderTemplate('Owner {{owner_name}} rent {{monthly_rent}} ({{monthly_rent_words}}) witness {{witness_1}} {{unknown_key}}', v);
    expect(r.text).toContain('Owner Ramesh rent Rs. 18,000 (Rupees Eighteen Thousand only)');
    expect(r.unfilled).toEqual(['witness_1', 'unknown_key']);
  });
  it('lists missing required fields', () => {
    expect(missingRequired({ ownerName: 'X' })).toContain('Tenant (Licensee) name');
  });
  it('produces a valid PDF with a not-registered banner', async () => {
    const buf = await buildAgreementPdf({
      title: 'Leave and License Agreement',
      text: '## Parties\n\nThis agreement is made between A and B.\n\n' + 'Long clause text. '.repeat(400),
      enquiryId: 'RA261218-0001',
      brandName: 'Legalwing',
      templateName: 'Test',
      templateVersion: 1,
      pendingLegalReview: true,
      generatedAt: new Date(),
    });
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(2000);
    expect(pdfSafe('₹ 5,000 – “ok”')).toBe('Rs. 5,000 - "ok"');
  });
});

describe('upload validation', () => {
  it('sniffs real file types, not names', () => {
    expect(sniffType(Buffer.from('%PDF-1.7 xxxxxxxx'))).toBe('pdf');
    expect(sniffType(Buffer.from('ffd8ffe000104a464946000101', 'hex'))).toBe('jpg');
    expect(sniffType(Buffer.from('MZ\x90\x00 this is an exe....'))).toBeNull();
    expect(sniffType(Buffer.from('<script>alert(1)</script>'))).toBeNull();
  });
  it('cleans file names', () => {
    const n = cleanFileName('../../etc/<b>passwd</b>.pdf', 'pdf');
    expect(n).toMatch(/^[\w .()-]+\.pdf$/);
    expect(n).not.toMatch(/[\\/<>]|\.\./);
    expect(cleanFileName('Rent agreement (final).PDF', 'pdf')).toBe('Rent agreement (final).pdf');
  });
});

describe('permissions', () => {
  it('limits support staff', () => {
    expect(hasPermission('super_admin', 'settings.manage')).toBe(true);
    expect(hasPermission('manager', 'settings.manage')).toBe(false);
    expect(hasPermission('support', 'enquiries.manage')).toBe(false);
    expect(hasPermission('support', 'enquiries.view')).toBe(true);
    expect(hasPermission(undefined, 'enquiries.view')).toBe(false);
  });
});

describe('working hours (IST)', () => {
  it('handles day and time windows', () => {
    // 2026-12-21 is a Monday. 10:00 IST = 04:30 UTC.
    const mon10 = new Date('2026-12-21T04:30:00Z');
    expect(withinWorkingHours({ start: '09:00', end: '19:00', days: [1, 2, 3, 4, 5, 6] }, mon10)).toBe(true);
    expect(withinWorkingHours({ start: '11:00', end: '19:00', days: [1] }, mon10)).toBe(false);
    expect(withinWorkingHours({ start: '09:00', end: '19:00', days: [0] }, mon10)).toBe(false);
    expect(withinWorkingHours({ start: '22:00', end: '06:00', days: [] }, new Date('2026-12-21T18:30:00Z'))).toBe(true); // 00:00 IST
  });
});

describe('session tokens', () => {
  it('round-trips and rejects tampering', async () => {
    const { token } = await signSession({ sub: '507f1f77bcf86cd799439011', role: 'agent', name: 'A', tv: 2 });
    const s = await verifySession(token);
    expect(s?.role).toBe('agent');
    expect(s?.tv).toBe(2);
    const parts = token.split('.');
    const forged = `${parts[0]}.${Buffer.from(JSON.stringify({ sub: 'x', role: 'admin', adminRole: 'super_admin', tv: 0 })).toString('base64url')}.${parts[2]}`;
    expect(await verifySession(forged)).toBeNull();
    expect(await verifySession('garbage')).toBeNull();
  });
});

describe('agreement ID privacy', () => {
  it('accepts masked IDs and refuses full / near-full ID numbers', async () => {
    const { AgreementDetailsSchema } = await import('@/lib/agreements/service');
    const ok = (v: string) => AgreementDetailsSchema.safeParse({ ownerIdNumberMasked: v }).success;
    expect(ok('XXXX-XXXX-1234')).toBe(true);
    expect(ok('**** **** 9012')).toBe(true);
    expect(ok('1234 5678 9012')).toBe(false); // full Aadhaar
    expect(ok('XXXX 5678 9012')).toBe(false); // 8 digits visible
    expect(ok('123456789012')).toBe(false);
    expect(AgreementDetailsSchema.safeParse({ tenantIdNumberMasked: '1234 5678 9012' }).success).toBe(false);
  });
});

describe('CSV export', () => {
  it('quotes cells and neutralises spreadsheet formulas', async () => {
    const { csvCell } = await import('@/lib/csv');
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell('+91 98')).toBe(`"'+91 98"`);
    expect(csvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`);
    expect(csvCell('Kothrud, Pune')).toBe('"Kothrud, Pune"');
    expect(csvCell(25000)).toBe('"25000"');
    expect(csvCell(null)).toBe('""');
  });
});
