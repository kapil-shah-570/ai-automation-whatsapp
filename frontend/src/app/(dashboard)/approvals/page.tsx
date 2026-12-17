'use client';
import { Suspense } from 'react';
import { PageLoader } from '@/components/ui';
import { ApprovalsView } from './_components/approvals-view';

export default function ApprovalsPage() {
  return <Suspense fallback={<PageLoader />}><ApprovalsView /></Suspense>;
}
