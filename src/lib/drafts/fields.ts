import { z } from 'zod';

// Fields a draft may carry (client- and server-safe). ID numbers are deliberately
// absent: they are never read from documents or speech, and never stored in full.

const s = (max: number) => z.string().trim().max(max).optional();
const n = (max: number, int = true) => (int ? z.coerce.number().int() : z.coerce.number()).min(0).max(max).optional();

export const DraftFieldsSchema = z.object({
  ownerName: s(120),
  ownerMobile: s(15),
  ownerAddress: s(500),
  tenantName: s(120),
  tenantMobile: s(15),
  tenantAddress: s(500),
  propertyAddress: s(500),
  area: s(120),
  city: s(120),
  pinCode: s(6),
  monthlyRent: n(10_000_000),
  securityDeposit: n(100_000_000),
  maintenanceAmount: n(1_000_000),
  durationMonths: n(60),
  lockInMonths: n(60),
  noticePeriodDays: n(365),
  startDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Use YYYY-MM-DD').optional(),
});
export type DraftFields = z.infer<typeof DraftFieldsSchema>;

export const DRAFT_FIELD_LABELS: Record<keyof DraftFields, string> = {
  ownerName: 'Owner name',
  ownerMobile: 'Owner mobile',
  ownerAddress: 'Owner address',
  tenantName: 'Tenant name',
  tenantMobile: 'Tenant mobile',
  tenantAddress: 'Tenant permanent address',
  propertyAddress: 'Property address',
  area: 'Area',
  city: 'City',
  pinCode: 'PIN code',
  monthlyRent: 'Monthly rent (₹)',
  securityDeposit: 'Security deposit (₹)',
  maintenanceAmount: 'Maintenance (₹ / month)',
  durationMonths: 'Duration (months)',
  lockInMonths: 'Lock-in (months)',
  noticePeriodDays: 'Notice period (days)',
  startDate: 'Start date',
};
export const DRAFT_NUMERIC: (keyof DraftFields)[] = ['monthlyRent', 'securityDeposit', 'maintenanceAmount', 'durationMonths', 'lockInMonths', 'noticePeriodDays'];

/** Remove blanks so an empty box never overwrites a real value. */
export function cleanFields(f: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v !== null && v !== undefined));
}
