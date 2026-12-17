'use client';
import { Suspense } from 'react';
import { PageLoader } from '@/components/ui';
import { SocialView } from './_components/social-view';

export default function SocialPage() { return <Suspense fallback={<PageLoader />}><SocialView /></Suspense>; }
