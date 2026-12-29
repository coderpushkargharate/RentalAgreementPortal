'use client';

import { DraftStudio } from '@/components/drafts/DraftStudio';

export default function AgentDrafts() {
  return <div className="mx-auto max-w-4xl"><DraftStudio /><p className="mt-5 text-center text-sm text-slate-600">Use a saved draft from the “Prepare Draft” step of a job.</p></div>;
}
