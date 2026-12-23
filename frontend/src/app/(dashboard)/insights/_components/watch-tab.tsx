'use client';
import { useQuery } from '@tanstack/react-query';
import { PageLoader } from '@/components/ui';
import { api } from '@/lib/api-client';
import type { InsightSettings } from '../_lib/types';
import { WatchForm } from './watch-form';

/** Which hashtags and competitor accounts to follow, and which accounts feed the insights. */
export function WatchTab() {
  const q = useQuery({ queryKey: ['insight-settings'], queryFn: () => api.get<InsightSettings>('/insights/settings') });
  if (!q.data) return <PageLoader />;
  // keyed so the form re-initialises when saved settings change
  return <WatchForm key={`${q.data.hashtags.join()}|${q.data.competitors.join()}`} s={q.data} />;
}
