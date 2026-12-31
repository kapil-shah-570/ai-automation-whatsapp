'use client';
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ErrorState, PageLoader } from '@/components/ui';
import { api } from '@/lib/api-client';
import { HEALTH_KEY, type EmailHealth } from './health-api';
import { ContactsHealth } from './contacts-health';
import { DeliveryResults } from './delivery-results';
import { OpenTrackingSwitch } from './open-tracking-switch';
import { SenderNotes } from './sender-notes';

/** Email → Delivery: which addresses work, and whether emails arrived. */
export function HealthTab() {
  const [days, setDays] = useState(30);
  const q = useQuery({
    queryKey: [...HEALTH_KEY, days], placeholderData: keepPreviousData, queryFn: () => api.get<EmailHealth>(`/email/health?days=${days}`),
    refetchInterval: (s) => (s.state.data?.contacts.waiting ? 5000 : 30_000),
  });
  if (q.isLoading) return <PageLoader />;
  if (!q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return (
    <div className="space-y-6">
      <SenderNotes senders={q.data.senders} />
      <DeliveryResults delivery={q.data.delivery} days={days} setDays={setDays} />
      <ContactsHealth contacts={q.data.contacts} />
      <OpenTrackingSwitch openTracking={q.data.openTracking} />
    </div>
  );
}
