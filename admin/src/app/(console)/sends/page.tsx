'use client';
import { Suspense } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { SendsView } from './_components/sends-view';

export default function SendsPage() {
  return (
    <>
      <PageHeader title="Bulk sends" description="Every bulk WhatsApp and email send: who launched it, when, and how it went. Open one to see each message it sent." />
      <Suspense><SendsView /></Suspense>
    </>
  );
}
