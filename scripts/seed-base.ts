// Base data every installation needs. Safe to run repeatedly (never overwrites).
//   npm run seed:base
//
// - System settings document with defaults.
// - Starter agreement template, marked PENDING LEGAL REVIEW.
// - Sample service rows created INACTIVE: prices are business decisions, so
//   nothing is shown to customers until an admin sets real prices and activates them.
import { run } from './_shared';
import { Settings, AgreementTemplate, ServicePricing } from '../src/models/misc';
import { syncAllIndexes } from './sync-indexes-lib';

const STARTER_TEMPLATE = `## Parties

This Leave and License Agreement is made at {{city}} on {{agreement_date}} between {{owner_name}}, aged {{owner_age}} years, residing at {{owner_address}} (hereinafter "the Licensor"), and {{tenant_name}}, aged {{tenant_age}} years, residing at {{tenant_address}} (hereinafter "the Licensee").

## Property

The Licensor is the owner of the premises described as {{property_type}} at {{property_address}} (hereinafter "the Licensed Premises").

## Grant of licence

The Licensor grants the Licensee a licence to use the Licensed Premises for {{permitted_use}} purposes only, for a period of {{duration_months}} months commencing on {{start_date}} and ending on {{end_date}}.

## Licence fee and deposit

The Licensee shall pay a monthly licence fee of {{monthly_rent}} ({{monthly_rent_words}}) on or before day {{rent_due_day}} of each month. The Licensee has paid / shall pay an interest-free refundable security deposit of {{security_deposit}} ({{security_deposit_words}}), refundable at the end of the licence period after adjusting any dues.

## Escalation and lock-in

The licence fee shall increase by {{escalation_percent}} percent on renewal, if any. Neither party shall terminate this agreement during a lock-in period of {{lock_in_months}} months, except as provided by law.

## Maintenance and charges

Society maintenance shall be borne by: {{maintenance_by}}. Electricity, water and similar charges for actual consumption shall be paid by the Licensee.

## Termination

Either party may terminate this agreement by giving {{notice_period_days}} days' written notice to the other party.

## Additional terms

{{additional_terms}}

## General

This agreement creates a licence only and does not create any tenancy or other interest in the Licensed Premises in favour of the Licensee. Stamp duty and registration, where required by law, are to be completed separately as applicable in the State.

Witnesses: 1. {{witness_1}}  2. {{witness_2}}

Reference: {{enquiry_id}}`;

const SAMPLE_SERVICES = [
  { code: 'drafting', name: 'Agreement drafting & doorstep visit', description: 'Agent visits, verifies details and prepares the agreement for signing.', sortOrder: 1 },
  { code: 'e_stamp', name: 'E-stamping assistance', description: 'Help with purchasing the e-stamp paper.', priceNote: 'Government stamp duty extra, at actuals', sortOrder: 2 },
  { code: 'registration', name: 'Registration assistance', description: 'Assistance with online / office registration where applicable.', priceNote: 'Government registration fee extra, at actuals', sortOrder: 3 },
  { code: 'police_verification', name: 'Tenant police verification assistance', description: 'Help filing the tenant information form where required.', sortOrder: 4 },
];

void run('seed:base', async () => {
  await syncAllIndexes();

  const s = await Settings.findById('system');
  if (!s) {
    await Settings.create({ _id: 'system', data: {} }); // defaults come from lib/settings.ts
    console.log('✓ Settings document created (defaults apply)');
  } else console.log('• Settings already exist — unchanged');

  if (!(await AgreementTemplate.exists({ deletedAt: null }))) {
    await AgreementTemplate.create({
      name: 'Leave and License — starter draft',
      description: 'Generic starter wording. Must be reviewed by a qualified advocate for your State before use.',
      agreementType: 'leave_and_license',
      body: STARTER_TEMPLATE,
      legalReviewStatus: 'pending_legal_review',
      isDefault: true,
      active: true,
    });
    console.log('✓ Starter agreement template created (status: PENDING LEGAL REVIEW)');
  } else console.log('• Agreement template(s) already exist — unchanged');

  let created = 0;
  for (const svc of SAMPLE_SERVICES) {
    const r = await ServicePricing.updateOne({ code: svc.code }, { $setOnInsert: { ...svc, price: 0, active: false } }, { upsert: true });
    if (r.upsertedCount) created++;
  }
  console.log(created ? `✓ ${created} sample service row(s) created as INACTIVE with price 0 — set real prices and activate them in Admin → Service pricing` : '• Service rows already exist — unchanged');
});
