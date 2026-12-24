import type { EnquiryStatus } from '../constants';

// The enquiry lifecycle. Every status change goes through canTransition();
// the database update is additionally conditional on the current status, so two
// concurrent requests can never both move the same enquiry.

export const TRANSITIONS: Record<EnquiryStatus, EnquiryStatus[]> = {
  pending_assignment: ['offered', 'manual_queue', 'accepted', 'cancelled'],
  offered: ['offered', 'manual_queue', 'accepted', 'cancelled'],
  manual_queue: ['offered', 'manual_queue', 'accepted', 'cancelled'],
  // accepted / on_the_way may go back to assignment when the agent is released or reassigned
  accepted: ['on_the_way', 'accepted', 'pending_assignment', 'manual_queue', 'cancelled'],
  on_the_way: ['arrived', 'accepted', 'pending_assignment', 'manual_queue', 'cancelled'],
  arrived: ['in_progress', 'cancelled'],
  in_progress: ['agreement_prepared', 'cancelled'],
  agreement_prepared: ['signed', 'in_progress', 'cancelled'],
  signed: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

/** Status moves an agent may request directly (others happen via the agreement workflow). */
export const AGENT_STATUS_ACTIONS: Partial<Record<EnquiryStatus, EnquiryStatus>> = {
  accepted: 'on_the_way',
  on_the_way: 'arrived',
  arrived: 'in_progress',
  signed: 'completed',
};

export function canTransition(from: EnquiryStatus, to: EnquiryStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

/** Customers may cancel until the agent is on the way. */
export const CUSTOMER_CANCELLABLE: EnquiryStatus[] = ['pending_assignment', 'offered', 'manual_queue', 'accepted'];

export const TIMELINE_FIELD: Partial<Record<EnquiryStatus, string>> = {
  accepted: 'timeline.acceptedAt',
  on_the_way: 'timeline.onTheWayAt',
  arrived: 'timeline.arrivedAt',
  in_progress: 'timeline.startedAt',
  agreement_prepared: 'timeline.preparedAt',
  signed: 'timeline.signedAt',
  completed: 'timeline.completedAt',
  cancelled: 'timeline.cancelledAt',
};

/** Progress steps shown to the customer (ordered). */
export const PROGRESS_STEPS: { key: EnquiryStatus; label: string }[] = [
  { key: 'pending_assignment', label: 'Enquiry received' },
  { key: 'accepted', label: 'Agent assigned' },
  { key: 'on_the_way', label: 'On the way' },
  { key: 'arrived', label: 'Arrived' },
  { key: 'in_progress', label: 'Verifying details' },
  { key: 'agreement_prepared', label: 'Agreement prepared' },
  { key: 'signed', label: 'Signed' },
  { key: 'completed', label: 'Completed' },
];

export function progressIndex(status: EnquiryStatus): number {
  if (status === 'offered' || status === 'manual_queue') return 0;
  return PROGRESS_STEPS.findIndex((s) => s.key === status);
}
