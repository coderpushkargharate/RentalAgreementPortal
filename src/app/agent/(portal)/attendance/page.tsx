'use client';

import { AttendanceView } from '@/components/agent/AttendanceView';
import { PageHeader } from '@/components/ui';

export default function AgentAttendance() {
  return (
    <>
      <PageHeader title="Attendance" subtitle="Your hours are counted while you are Online. Go Offline when you finish work." />
      <AttendanceView base="/api/agent/attendance" />
    </>
  );
}
