'use client';

import { DraftStudio } from '@/components/drafts/DraftStudio';

export const CustomerDrafts = () => <DraftStudio bookHref={(id) => `/enquiry/new?draft=${id}`} />;
