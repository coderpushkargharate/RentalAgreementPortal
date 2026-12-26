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

export const DELIVERY_ACTIONS = ['send', 'acknowledge', 'out_for_delivery', 'delivered'] as const;
export type DeliveryAction = (typeof DELIVERY_ACTIONS)[number];

export const ROLES = ['customer', 'agent', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const ADMIN_ROLES = ['super_admin', 'manager', 'support'] as const;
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
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

export const CHANNELS = ['in_app', 'email', 'sms', 'whatsapp'] as const;
export type Channel = (typeof CHANNELS)[number];
