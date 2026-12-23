'use client';
import { Suspense } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { LeadsView } from './_components/leads-view';

export default function LeadsPage() {
  return (
    <>
      <PageHeader title="Lead searches" description="Every Lead Finder search in the company, who ran it and what it found. Each person only sees their own searches in the app; here you see all of them." />
      <Suspense><LeadsView /></Suspense>
    </>
  );
}
