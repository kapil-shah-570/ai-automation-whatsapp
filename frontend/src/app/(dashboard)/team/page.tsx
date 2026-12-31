'use client';
import { Suspense } from 'react';
import { RequirePermission } from '@/components/layout/require-permission';
import { TeamView } from './_components/team-view';

export default function TeamPage() {
  return <RequirePermission permission="users:read"><Suspense><TeamView /></Suspense></RequirePermission>;
}
