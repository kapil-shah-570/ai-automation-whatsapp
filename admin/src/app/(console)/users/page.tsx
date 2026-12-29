'use client';
import { PageHeader } from '@/components/shared/page-header';
import { UsersView } from './_components/users-view';

export default function UsersPage() {
  return (
    <>
      <PageHeader title="Users & logins" description="Every person, how they sign in, and how much they did. Click a name to see only that person’s work, and to change their login." />
      <UsersView />
    </>
  );
}
