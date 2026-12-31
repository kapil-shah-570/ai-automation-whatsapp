'use client';
import { Card, CardBody, Switch } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { HEALTH_KEY, type EmailHealth } from './health-api';

/** An invisible picture in bulk emails tells when one is opened, which proves it arrived. */
export function OpenTrackingSwitch({ openTracking: t }: { openTracking: EmailHealth['openTracking'] }) {
  const can = usePermission();
  const save = useMutationToast((on: boolean) => api.put('/email/health/open-tracking', { on }), { success: 'Saved', invalidate: [HEALTH_KEY] });
  return (
    <Card>
      <CardBody className="space-y-2">
        <Switch label="See when bulk emails are opened" checked={t.on} disabled={!can('email:manage') || save.isPending} onChange={(on) => save.mutate(on)}
          description="Adds a tiny invisible picture to bulk emails. An opened email is proof it arrived. Some mail apps block or open pictures by themselves, so it is an estimate. Say so in your privacy notice." />
        {!t.possible && <p className="text-xs text-amber-700 dark:text-amber-400">Works only on your live website, not on this computer (API_PUBLIC_URL must be a public address).</p>}
      </CardBody>
    </Card>
  );
}
