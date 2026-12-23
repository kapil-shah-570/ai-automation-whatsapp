'use client';
import { Suspense } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { ActivityView } from './_components/activity-view';

export default function ActivityPage() {
  return (
    <>
      <PageHeader title="Activity" description="See exactly what each team member has done." />
      <Suspense><ActivityView /></Suspense>
    </>
  );
}
