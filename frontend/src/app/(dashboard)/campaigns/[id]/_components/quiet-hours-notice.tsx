'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Moon, Send } from 'lucide-react';
import { Button, Card, CardBody } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime } from '@/lib/utils';
import type { Campaign, Me } from '@/types/api';

const hour = (h?: number) => (h == null ? '?' : `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`);

/** Shown while a campaign is held back by quiet hours: explains why and offers "send now anyway". */
export function QuietHoursNotice({ c }: { c: Campaign }) {
  const can = usePermission();
  const org = useQuery({ queryKey: ['org-current'], queryFn: () => api.get<Me['organization']>('/organizations/current') });
  const sendNow = useMutationToast(() => api.post(`/campaigns/${c._id}/send-now`), {
    success: 'Sending now',
    invalidate: [['campaign', c._id], ['campaigns'], ['campaign-stats', c._id]],
  });
  const s = org.data?.settings as unknown as { timezone?: string; messaging?: { quietHoursStart?: number; quietHoursEnd?: number } } | undefined;
  return (
    <Card className="mb-6 border-indigo-300">
      <CardBody className="flex flex-wrap items-center gap-3 text-sm">
        <Moon className="h-5 w-5 text-indigo-600" />
        <div className="flex-1 space-y-1">
          <p><b>Waiting for quiet hours to end.</b> Sending starts automatically at <b>{formatDateTime(c.deferredUntil!)}</b>.</p>
          <p className="text-muted">
            Quiet hours are {hour(s?.messaging?.quietHoursStart)} – {hour(s?.messaging?.quietHoursEnd)} in the business time zone ({s?.timezone ?? '…'}).{' '}
            {can('settings:manage') && <Link href="/settings" className="text-brand-600 underline">Change in Settings</Link>}
          </p>
        </div>
        {can('campaigns:send') && <Button size="sm" onClick={() => sendNow.mutate(undefined)} loading={sendNow.isPending}><Send className="h-4 w-4" /> Send now anyway</Button>}
      </CardBody>
    </Card>
  );
}
