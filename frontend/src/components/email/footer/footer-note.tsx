'use client';
import Link from 'next/link';
import { usePermission } from '@/lib/permissions';
import { useFooter } from './footer-api';

/** One line under an email preview: whether the business footer is added, and where to design it. */
export function FooterNote() {
  const can = usePermission();
  const f = useFooter().data?.footer;
  if (!f) return null;
  return (
    <p className="mt-2 text-xs text-muted">
      {f.enabled ? 'Your footer is added to this email automatically.' : 'No footer is added to your emails yet.'}{' '}
      {can('email:manage') && <Link href="/email?tab=footer" className="text-brand-600 underline">{f.enabled ? 'Change footer' : 'Design a footer'}</Link>}
    </p>
  );
}
