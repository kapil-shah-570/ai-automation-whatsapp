'use client';
import { Suspense } from 'react';
import { PageLoader } from '@/components/ui';
import { InsightsView } from './_components/insights-view';

export default function InsightsPage() { return <Suspense fallback={<PageLoader />}><InsightsView /></Suspense>; }
