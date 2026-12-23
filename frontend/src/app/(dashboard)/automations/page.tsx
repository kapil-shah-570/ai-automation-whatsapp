'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, PageLoader } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { AiReplyCard } from './_components/ai-reply-card';
import { AutomationCard, type SimpleAutomation } from './_components/automation-card';

interface SimpleList { aiReplies: { whatsapp: boolean; email: boolean }; automations: SimpleAutomation[] }

/** Automations as simple switches. Each switch creates, publishes and starts a ready-made workflow. */
export default function AutomationsPage() {
  const can = usePermission();
  const q = useQuery({ queryKey: ['simple-automations'], queryFn: () => api.get<SimpleList>('/automation/simple') });
  return (
    <RequirePermission permission="automation:read">
      <PageHeader title="Automations" description="Turn on what you want the system to do for you. Everything still respects consent, unsubscribes and quiet hours." />
      {q.isLoading ? <PageLoader /> : q.error || !q.data ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <div className="space-y-6">
          <AiReplyCard whatsapp={q.data.aiReplies.whatsapp} email={q.data.aiReplies.email} editable={can('settings:manage')} />
          <div>
            <p className="mb-3 text-sm font-semibold">Ready-made automations</p>
            <div className="grid gap-4 lg:grid-cols-2">
              {q.data.automations.map((a) => <AutomationCard key={a.key} a={a} editable={can('automation:manage')} />)}
            </div>
          </div>
          <p className="text-center text-xs text-muted">Want to build your own? <Link href="/automation" className="text-brand-600 hover:underline">Open the workflow builder</Link></p>
        </div>
      )}
    </RequirePermission>
  );
}
