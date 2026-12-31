'use client';
import { Suspense } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { RequirePermission } from '@/components/layout/require-permission';
import { AuditView } from './_components/audit-view';

export default function AuditLogsPage() {
  return (
    <RequirePermission permission="audit:read">
      <PageHeader title="Audit logs" description="Who did what, and when. Choose a person to see only their records." />
      <Suspense><AuditView /></Suspense>
    </RequirePermission>
  );
}
