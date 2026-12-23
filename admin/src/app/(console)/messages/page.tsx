'use client';
import { Suspense } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { MessagesView } from './_components/messages-view';

export default function MessagesPage() {
  return (
    <>
      <PageHeader title="Message records" description="Each and every WhatsApp message and email that was sent, with who sent it, to whom, and what happened to it." />
      <Suspense><MessagesView /></Suspense>
    </>
  );
}
