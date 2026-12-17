'use client';
import { useQuery } from '@tanstack/react-query';
import { Clock } from 'lucide-react';
import { Button, Card, CardBody } from '@/components/ui';
import { useBrowserTimezone } from '@/hooks/use-browser-timezone';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { loadSession } from '@/lib/auth';
import { usePermission } from '@/lib/permissions';
import type { Me } from '@/types/api';

/** Warns when the organization timezone differs from this computer's, and fixes it in one click. */
export function TimezoneBanner() {
  const can = usePermission();
  const browserTz = useBrowserTimezone();
  const org = useQuery({ queryKey: ['org-current'], queryFn: () => api.get<Me['organization']>('/organizations/current') });
  const save = useMutationToast(
    (tz: string) => api.patch('/organizations/current', { settings: { timezone: tz } }),
    { success: 'Timezone updated', invalidate: [['org-current'], ['organization']], onSuccess: () => loadSession() },
  );
  const orgTz = org.data?.settings.timezone;
  if (!browserTz || !orgTz || orgTz === browserTz || !can('settings:manage')) return null;
  return (
    <Card className="border-amber-300">
      <CardBody className="flex flex-wrap items-center gap-3 text-sm">
        <Clock className="h-5 w-5 text-amber-600" />
        <p className="flex-1">
          Your business time zone is <b>{orgTz}</b>, but this computer uses <b>{browserTz}</b>. Quiet hours and scheduled sends follow the business time zone, so messages may go out at the wrong time.
        </p>
        <Button size="sm" onClick={() => save.mutate(browserTz)} loading={save.isPending}>Use {browserTz}</Button>
      </CardBody>
    </Card>
  );
}
