'use client';
import { Suspense } from 'react';
import { PageLoader } from '@/components/ui';
import { MarketingView } from './_components/marketing-view';

export default function MarketingPage() {
  return <Suspense fallback={<PageLoader />}><MarketingView /></Suspense>;
}
