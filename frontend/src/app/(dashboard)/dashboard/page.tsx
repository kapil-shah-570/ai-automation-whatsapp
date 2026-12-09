'use client';
import { PageHeader } from '@/components/shared/page-header';
import { useAuthStore } from '@/stores/auth-store';
export default function DashboardPage() {
  const me = useAuthStore((s) => s.me);
  return <PageHeader title={`Welcome, ${me?.user.fullName?.split(' ')[0] ?? ''}`} description={me?.organization.name} />;
}
