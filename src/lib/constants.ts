// Shared constants (safe for both server and client bundles).

export const PROPERTY_TYPES = ['room', 'flat', '1bhk', '2bhk', '3bhk', 'other'] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];
export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  room: 'Room',
  flat: 'Flat',
  '1bhk': '1 BHK',
  '2bhk': '2 BHK',
  '3bhk': '3 BHK',
  other: 'Other',
};

export const VISIT_SLOTS = ['morning', 'afternoon', 'evening'] as const;
export const VISIT_SLOT_LABELS: Record<(typeof VISIT_SLOTS)[number], string> = {
  morning: 'Morning (9 AM – 12 PM)',
  afternoon: 'Afternoon (12 PM – 4 PM)',
  evening: 'Evening (4 PM – 8 PM)',
};

export const VISIT_TYPES = ['my_agreement', 'instant', 'second_visit', 'nri'] as const;
export type VisitType = (typeof VISIT_TYPES)[number];
export const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  my_agreement: 'My Agreement',
  instant: 'Instant Visit',
  second_visit: 'Second Visit',
  nri: 'NRI Visit',
};

export const ENQUIRY_STATUSES = [
  'pending_assignment',
  'offered',
  'manual_queue',
  'accepted',
  'on_the_way',
  'arrived',
  'in_progress',
  'agreement_prepared',
  'signed',
  'completed',
  'cancelled',
] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

export const STATUS_LABELS: Record<EnquiryStatus, string> = {
  pending_assignment: 'Finding an agent',
  offered: 'Waiting for agent to accept',
  manual_queue: 'Assigning manually',
  accepted: 'Agent assigned',
  on_the_way: 'Agent on the way',
  arrived: 'Agent arrived',
  in_progress: 'Service in progress',
  agreement_prepared: 'Agreement prepared',
  signed: 'Agreement signed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const ACTIVE_FIELD_STATUSES: EnquiryStatus[] = ['accepted', 'on_the_way', 'arrived', 'in_progress', 'agreement_prepared', 'signed'];
export const TRACKABLE_STATUSES: EnquiryStatus[] = ['accepted', 'on_the_way', 'arrived', 'in_progress'];
export const TERMINAL_STATUSES: EnquiryStatus[] = ['completed', 'cancelled'];

export const AGREEMENT_STAGES = ['draft', 'prepared', 'signed', 'e_stamped', 'registered'] as const;
export type AgreementStage = (typeof AGREEMENT_STAGES)[number];
export const AGREEMENT_STAGE_LABELS: Record<AgreementStage, string> = {
  draft: 'Draft',
  prepared: 'Prepared (unsigned)',
  signed: 'Signed by parties',
  e_stamped: 'E-stamped',
  registered: 'Registered',
};

export const DOCUMENT_KINDS = [
  'owner_id_proof',
  'tenant_id_proof',
  'property_proof',
  'photo',
  'prepared_agreement',
  'signed_agreement',
  'e_stamp_certificate',
  'registration_receipt',
  'government_challan',
  'registered_agreement',
  'other',
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  owner_id_proof: 'Owner ID proof',
  tenant_id_proof: 'Tenant ID proof',
  property_proof: 'Property ownership proof',
  photo: 'Photo',
  prepared_agreement: 'Prepared agreement (PDF)',
  signed_agreement: 'Signed agreement',
  e_stamp_certificate: 'E-stamp certificate',
  registration_receipt: 'Registration receipt',
  government_challan: 'Government challan',
  registered_agreement: 'Registered agreement',
  other: 'Other',
};

/**
 * Uploaded by the back office after signing. Agents and customers can only see
 * them once an admin presses "Send to Agent App" (delivery.sentAt).
 */
export const BACK_OFFICE_KINDS = ['government_challan', 'registered_agreement'] as const;
export type BackOfficeKind = (typeof BACK_OFFICE_KINDS)[number];
export const BACK_OFFICE_MAX_MB: Record<BackOfficeKind, number> = { government_challan: 10, registered_agreement: 20 };
export const isBackOfficeKind = (k: string): k is BackOfficeKind => (BACK_OFFICE_KINDS as readonly string[]).includes(k);
export const BACK_OFFICE_STATUSES: EnquiryStatus[] = ['signed', 'completed'];

/**
 * Registration work after the executive submits a job. The stage is where the
 * file is now; each move is a compare-and-set in lib/enquiry/back-office.ts.
 */
export const BACK_OFFICE_STAGES = ['verify', 'challan', 'submitted', 'query', 'follow_up', 'completed'] as const;
export type BackOfficeStage = (typeof BACK_OFFICE_STAGES)[number];
export const BACK_OFFICE_STAGE_LABELS: Record<BackOfficeStage, string> = {
  verify: 'Verify',
  challan: 'Challan',
  submitted: 'Submitted to Government',
  query: 'Query / Objection',
  follow_up: 'Follow-up / Under Process',
  completed: 'Completed & Sent',
};
export const BACK_OFFICE_CHECKS = ['terms', 'kyc', 'property', 'draft', 'documents'] as const;
export type BackOfficeCheck = (typeof BACK_OFFICE_CHECKS)[number];
export const BACK_OFFICE_CHECK_LABELS: Record<BackOfficeCheck, string> = {
  terms: 'Rent & Agreement Details',
  kyc: 'Owner & Tenant KYC',
  property: 'Property Details',
  draft: 'Agreement Draft',
  documents: 'Required Documents',
};

/** Steps the executive records on site, besides the enquiry status. */
export const FIELD_ACTIONS = ['client_called', 'portal_done', 'biometric_done'] as const;
export type FieldAction = (typeof FIELD_ACTIONS)[number];

export const EXPENSE_CATEGORIES = ['travel', 'printing', 'government_fee', 'courier', 'salary', 'office', 'marketing', 'other'] as const;

/** Personnel documents of a field executive (never visible to customers). */
export const EXECUTIVE_DOC_KINDS = ['exec_aadhaar', 'exec_pan', 'exec_address_proof', 'exec_bank_proof', 'exec_police_verification', 'exec_contract'] as const;
export type ExecutiveDocKind = (typeof EXECUTIVE_DOC_KINDS)[number];
export const EXECUTIVE_DOC_LABELS: Record<ExecutiveDocKind, string> = {
  exec_aadhaar: 'Aadhaar card (masked copy)',
  exec_pan: 'PAN card',
  exec_address_proof: 'Address proof',
  exec_bank_proof: 'Bank passbook / cancelled cheque',
  exec_police_verification: 'Police verification',
  exec_contract: 'Signed work contract',
};
export const EXECUTIVE_ROLES = ['field_executive', 'senior_executive', 'team_lead'] as const;

export const DELIVERY_ACTIONS = ['send', 'acknowledge', 'out_for_delivery', 'delivered'] as const;
export type DeliveryAction = (typeof DELIVERY_ACTIONS)[number];

export const ROLES = ['customer', 'agent', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const ADMIN_ROLES = ['super_admin', 'manager', 'back_office', 'support'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const AGENT_VERIFICATION = ['pending', 'approved', 'rejected', 'suspended'] as const;
export type AgentVerification = (typeof AGENT_VERIFICATION)[number];
export const AGENT_AVAILABILITY = ['available', 'busy', 'offline'] as const;
export type AgentAvailability = (typeof AGENT_AVAILABILITY)[number];

export const NOTIFICATION_EVENTS = [
  'enquiry_created',
  'agent_offer',
  'agent_assigned',
  'agent_accepted',
  'agent_rejected',
  'agent_on_the_way',
  'agent_arrived',
  'agreement_prepared',
  'agreement_completed',
  'agreement_pdf_ready',
  'enquiry_cancelled',
  'manual_queue',
  'agent_registered',
  'agent_approved',
  'agent_rejected_registration',
  'documents_sent',
  'documents_delivered',
  'renewal_reminder',
  'payout_requested',
  'payout_updated',
  'amount_shared',
  'payment_received',
  'back_office_submitted',
  'government_query',
  'registration_completed',
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

export const CHANNELS = ['in_app', 'email', 'sms', 'whatsapp'] as const;
export type Channel = (typeof CHANNELS)[number];
