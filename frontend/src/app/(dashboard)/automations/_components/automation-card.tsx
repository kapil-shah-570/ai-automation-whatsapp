'use client';
import Link from 'next/link';
import { AlertTriangle, Workflow } from 'lucide-react';
import { Badge, Card, CardBody, Switch } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';

export interface SimpleAutomation { key: string; title: string; what: string; warning?: string; needs: string[]; on: boolean; workflowId: string | null }

/** One ready-made automation with a single on/off switch. */
export function AutomationCard({ a, editable }: { a: SimpleAutomation; editable: boolean }) {
  const toggle = useMutationToast((on: boolean) => api.post(`/automation/simple/${a.key}`, { on }), {
    success: a.on ? 'Automation paused' : 'Automation is on',
    invalidate: [['simple-automations'], ['workflows']],
  });
  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex items-start gap-3">
          <Workflow className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
          <div className="flex-1">
            <p className="flex items-center gap-2 font-medium">{a.title} {a.on && <Badge tone="green">On</Badge>}</p>
            <p className="mt-1 text-sm text-muted">{a.what}</p>
          </div>
          <Switch checked={a.on} disabled={!editable || toggle.isPending} onChange={(v) => toggle.mutate(v)} />
        </div>
        {a.warning && <p className="flex gap-2 text-xs text-amber-700 dark:text-amber-400"><AlertTriangle className="h-4 w-4 shrink-0" />{a.warning}</p>}
        <p className="text-xs text-muted">Needs: {a.needs.join(' · ')}{a.workflowId && <> · <Link href={`/automation/${a.workflowId}`} className="text-brand-600 hover:underline">See the steps</Link></>}</p>
      </CardBody>
    </Card>
  );
}
