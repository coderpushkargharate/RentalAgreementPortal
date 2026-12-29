import { termEnd } from '../dates';
// Template rendering: {{placeholder}} substitution over plain text. Templates are
// admin-configured (AgreementTemplate collection) — no legal wording lives in code.

export interface AgreementDetails {
  ownerName?: string;
  ownerAge?: number;
  ownerAddress?: string;
  ownerMobile?: string;
  ownerIdType?: string;
  ownerIdNumberMasked?: string;
  tenantName?: string;
  tenantAge?: number;
  tenantAddress?: string;
  tenantMobile?: string;
  tenantIdType?: string;
  tenantIdNumberMasked?: string;
  propertyAddress?: string;
  propertyType?: string;
  monthlyRent?: number;
  securityDeposit?: number;
  durationMonths?: number;
  startDate?: Date | string;
  rentDueDay?: number;
  noticePeriodDays?: number;
  lockInMonths?: number;
  escalationPercent?: number;
  maintenanceAmount?: number;
  maintenanceBy?: 'owner' | 'tenant' | 'shared';
  permittedUse?: string;
  additionalTerms?: string;
  witness1?: string;
  witness2?: string;
}

export const REQUIRED_FIELDS: (keyof AgreementDetails)[] = [
  'ownerName',
  'ownerAddress',
  'tenantName',
  'tenantAddress',
  'propertyAddress',
  'monthlyRent',
  'securityDeposit',
  'durationMonths',
  'startDate',
];

export const FIELD_LABELS: Partial<Record<keyof AgreementDetails, string>> = {
  ownerName: 'Owner (Licensor) name',
  ownerAddress: 'Owner address',
  tenantName: 'Tenant (Licensee) name',
  tenantAddress: 'Tenant permanent address',
  propertyAddress: 'Property address',
  monthlyRent: 'Monthly rent / licence fee',
  securityDeposit: 'Security deposit',
  durationMonths: 'Duration (months)',
  startDate: 'Start date',
};

export function missingRequired(d: AgreementDetails): string[] {
  return REQUIRED_FIELDS.filter((k) => d[k] === undefined || d[k] === null || d[k] === '').map((k) => FIELD_LABELS[k] || k);
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

/** Indian numbering system in words: 125000 → "One Lakh Twenty Five Thousand". */
export function numberToWordsIndian(num: number): string {
  let n = Math.floor(Math.abs(num));
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const hundred = Math.floor(n / 100);
  n %= 100;
  if (crore) parts.push(`${numberToWordsIndian(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (n) parts.push(twoDigits(n));
  return parts.join(' ');
}

export function formatINR(n: number | undefined | null): string {
  if (n === undefined || n === null || Number.isNaN(n)) return '';
  return `Rs. ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n)}`;
}

export function formatDate(d: Date | string | undefined | null): string {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

export function endDate(start: Date | string | undefined, months: number | undefined): Date | null {
  if (!start || !months) return null;
  return termEnd(start, months);
}

export function placeholderValues(d: AgreementDetails, extra: { enquiryId: string; city?: string; agreementDate?: Date }): Record<string, string> {
  const blank = (v: unknown) => (v === undefined || v === null || v === '' ? '' : String(v));
  const maintenance = { owner: 'the Licensor', tenant: 'the Licensee', shared: 'the Licensor and the Licensee as mutually agreed' } as const;
  return {
    owner_name: blank(d.ownerName),
    owner_age: blank(d.ownerAge),
    owner_address: blank(d.ownerAddress),
    owner_mobile: blank(d.ownerMobile),
    owner_id_type: blank(d.ownerIdType),
    owner_id_number: blank(d.ownerIdNumberMasked),
    tenant_name: blank(d.tenantName),
    tenant_age: blank(d.tenantAge),
    tenant_address: blank(d.tenantAddress),
    tenant_mobile: blank(d.tenantMobile),
    tenant_id_type: blank(d.tenantIdType),
    tenant_id_number: blank(d.tenantIdNumberMasked),
    property_address: blank(d.propertyAddress),
    property_type: blank(d.propertyType),
    monthly_rent: formatINR(d.monthlyRent),
    monthly_rent_words: d.monthlyRent != null ? `Rupees ${numberToWordsIndian(d.monthlyRent)} only` : '',
    security_deposit: formatINR(d.securityDeposit),
    security_deposit_words: d.securityDeposit != null ? `Rupees ${numberToWordsIndian(d.securityDeposit)} only` : '',
    duration_months: blank(d.durationMonths),
    start_date: formatDate(d.startDate),
    end_date: formatDate(endDate(d.startDate, d.durationMonths)),
    rent_due_day: blank(d.rentDueDay),
    notice_period_days: blank(d.noticePeriodDays),
    lock_in_months: blank(d.lockInMonths),
    escalation_percent: blank(d.escalationPercent),
    maintenance_by: d.maintenanceBy ? `${maintenance[d.maintenanceBy]}${d.maintenanceAmount ? ` (${formatINR(d.maintenanceAmount)} per month)` : ''}` : '',
    maintenance_amount: formatINR(d.maintenanceAmount),
    permitted_use: blank(d.permittedUse),
    additional_terms: blank(d.additionalTerms),
    witness_1: blank(d.witness1),
    witness_2: blank(d.witness2),
    agreement_date: formatDate(extra.agreementDate || new Date()),
    enquiry_id: extra.enquiryId,
    city: blank(extra.city),
  };
}

export const KNOWN_PLACEHOLDERS = Object.keys(placeholderValues({}, { enquiryId: '' }));

/** Substitute placeholders. Unknown or empty values become a fill-in line and are reported. */
export function renderTemplate(body: string, values: Record<string, string>): { text: string; unfilled: string[] } {
  const unfilled = new Set<string>();
  const text = body.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_m, key: string) => {
    const v = values[key.toLowerCase()];
    if (v === undefined || v === '') {
      unfilled.add(key.toLowerCase());
      return '______________';
    }
    return v;
  });
  return { text, unfilled: [...unfilled] };
}
