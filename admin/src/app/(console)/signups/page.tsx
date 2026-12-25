'use client';
import { PageHeader } from '@/components/shared/page-header';
import { useAuthStore } from '@/stores/auth-store';
import { SignupsView } from './_components/signups-view';

export default function SignupsPage() {
  const isOwner = useAuthStore((s) => !!s.me?.platformOwner);
  return (
    <>
      <PageHeader title="Signups" description="Everyone who made an account, how they signed up, and what they have and have not done since." />
      {isOwner ? <SignupsView /> : <p className="rounded-xl border border-default bg-surface p-10 text-center text-sm text-muted">Only the platform owner can see signups from every organization.</p>}
    </>
  );
}
