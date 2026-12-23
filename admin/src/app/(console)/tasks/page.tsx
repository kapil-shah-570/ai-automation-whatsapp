'use client';
import { Suspense } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { TasksView } from './_components/tasks-view';

export default function TasksPage() {
  return (
    <>
      <PageHeader title="Tasks" description="Every task in the company: assign new work, filter by person or due date, and act on many tasks at once." />
      <Suspense><TasksView /></Suspense>
    </>
  );
}
