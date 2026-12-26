import type { Metadata } from 'next';
import { EnquiryForm } from '@/app/(site)/enquiry/new/EnquiryForm';
import { PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Create booking' };

export default function AdminNewBooking() {
  return (
    <>
      <PageHeader title="Create Booking" subtitle="Book on behalf of a customer who called or walked in. The nearest agents are notified automatically." />
      <EnquiryForm staff />
    </>
  );
}
