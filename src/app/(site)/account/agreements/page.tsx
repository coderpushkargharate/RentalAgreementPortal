import type { Metadata } from 'next';
import { AgreementsTable } from '@/components/account/AgreementsTable';

export const metadata: Metadata = { title: 'My Agreements' };

export default function AgreementsPage() {
  return <AgreementsTable />;
}
