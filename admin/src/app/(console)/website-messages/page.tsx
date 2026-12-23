'use client';
import { PageHeader } from '@/components/shared/page-header';
import { useAuthStore } from '@/stores/auth-store';
import { WebsiteMessagesView } from './_components/website-messages-view';

export default function WebsiteMessagesPage() {
  const isOwner = useAuthStore((s) => s.me?.user.role === 'super_admin');
  return (
    <>
      <PageHeader title="Website messages" description="Messages sent through the Contact page of the public website. Only the platform owner (super admin) sees these." />
      {isOwner ? <WebsiteMessagesView /> : <p className="rounded-xl border border-default bg-surface p-10 text-center text-sm text-muted">Only the platform owner (super admin) can read website messages.</p>}
    </>
  );
}
