import { Suspense } from 'react';
import type { Metadata } from 'next';
import { BookingForm } from './BookingForm';
import { PageSkeleton } from '@/components/ui';

export const metadata: Metadata = { title: 'Book New Agreement' };

export default function NewEnquiryPage() {
  return (
    <div className="bg-gradient-to-b from-brand-50 to-slate-50 px-4 py-6 sm:px-6 sm:py-8">
      <Suspense fallback={<PageSkeleton />}>
        <BookingForm />
      </Suspense>
    </div>
  );
}
