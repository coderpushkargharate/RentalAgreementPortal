import type { Metadata } from 'next';
import { EnquiryForm } from './EnquiryForm';

export const metadata: Metadata = { title: 'Book a rent agreement visit' };

export default function NewEnquiryPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto mb-8 max-w-3xl">
        <h1 className="text-3xl font-bold">Book a rent agreement visit</h1>
        <p className="mt-1 text-slate-500">Takes about two minutes. We&apos;ll find the nearest verified agent for you.</p>
      </div>
      <EnquiryForm />
    </div>
  );
}
