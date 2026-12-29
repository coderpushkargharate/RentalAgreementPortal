'use client';

import Link from 'next/link';
import { Hourglass, ShieldAlert } from 'lucide-react';
import { useApi } from '@/lib/client/hooks';
import { Dashboard, type DashData } from '@/components/agent/Dashboard';
import { Card, ErrorState, Notice, PageSkeleton, cx } from '@/components/ui';

type Dash = ({ verificationStatus: 'pending' | 'approved' | 'rejected' | 'suspended'; verificationNote?: string } & Partial<DashData>) | null;

export default function AgentHome() {
  const { data, error, loading, reload } = useApi<Dash>('/api/agent/dashboard', { pollMs: 15_000 });

  if (loading && !data) return <PageSkeleton />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <ErrorState message="Agent profile not found." />;

  if (data.verificationStatus !== 'approved') {
    const pending = data.verificationStatus === 'pending';
    return (
      <Card>
        <div className="flex flex-col items-center py-8 text-center">
          <div className={cx('grid size-14 place-items-center rounded-2xl', pending ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600')}>{pending ? <Hourglass className="size-7" /> : <ShieldAlert className="size-7" />}</div>
          <h1 className="mt-4 text-xl font-bold">{pending ? 'Verification in progress' : data.verificationStatus === 'suspended' ? 'Account suspended' : 'Registration not approved'}</h1>
          <p className="mt-2 max-w-md text-sm text-slate-500">
            {pending ? 'Our team is reviewing your details. You will be notified once approved — then you can go available and receive nearby enquiries.' : 'You cannot receive enquiries right now. Please contact support for details.'}
          </p>
          {data.verificationNote && <Notice tone={pending ? 'blue' : 'red'} className="mt-4 text-left">Note from admin: {data.verificationNote}</Notice>}
          <Link href="/agent/profile" className="mt-5 text-sm font-semibold text-brand-700 hover:underline">
            Review your profile
          </Link>
        </div>
      </Card>
    );
  }

  return <Dashboard data={data as DashData} reload={reload} />;
}
