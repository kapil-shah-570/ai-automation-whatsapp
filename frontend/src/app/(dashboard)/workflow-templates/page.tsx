'use client';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { RequirePermission } from '@/components/layout/require-permission';
import { Badge, Button, Card, CardBody, ErrorState, PageLoader } from '@/components/ui';
import { STEP_LABELS, TRIGGER_LABELS } from '@/components/automation/workflow-meta';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { titleCase } from '@/lib/utils';
import type { Workflow, WorkflowTemplate } from '@/types/api';

export default function WorkflowTemplatesPage() {
  const router = useRouter();
  const can = usePermission();
  const q = useQuery({ queryKey: ['workflow-templates'], queryFn: () => api.get<WorkflowTemplate[]>('/automation/templates') });
  const use = useMutationToast((key: string) => api.post<Workflow>(`/automation/templates/${key}/use`, {}), { success: 'Draft created — review, publish and activate it', invalidate: [['workflows']], onSuccess: (w) => router.push(`/automation/${w._id}`) });
  return (
    <RequirePermission permission="automation:read">
      <PageHeader title="Workflow templates" description="Starting points for common automations. Using one creates an editable draft; nothing runs until you publish and activate it." />
      {q.isLoading ? <PageLoader /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {q.data!.map((t) => (
            <Card key={t.key} className="flex flex-col">
              <CardBody className="flex flex-1 flex-col gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-600 font-semibold text-white">{t.letter}</span>
                  <div><h2 className="font-semibold">{t.name}</h2><Badge>{titleCase(t.category)}</Badge></div>
                </div>
                <p className="text-sm text-muted">{t.description}</p>
                <div className="flex flex-wrap items-center gap-1 text-xs">
                  <Badge tone="purple">{TRIGGER_LABELS[t.preview.trigger.type]}</Badge>
                  {t.preview.steps.map((s) => <span key={s.id} className="flex items-center gap-1"><ArrowRight className="h-3 w-3 text-muted" /><Badge tone={s.type === 'branch' ? 'yellow' : 'blue'}>{s.name ?? STEP_LABELS[s.type]}</Badge></span>)}
                </div>
                {t.requirements.length > 0 && <div className="text-xs"><p className="font-medium">Needs</p><ul className="list-disc pl-4 text-muted">{t.requirements.map((r) => <li key={r}>{r}</li>)}</ul></div>}
                {t.notes.length > 0 && <ul className="list-disc pl-4 text-xs text-muted">{t.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
                <div className="mt-auto pt-2">
                  {can('automation:manage') && <Button onClick={() => use.mutate(t.key)} loading={use.isPending && use.variables === t.key}>Use template</Button>}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </RequirePermission>
  );
}
