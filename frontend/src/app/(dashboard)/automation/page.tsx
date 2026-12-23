'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LayoutTemplate, Plus } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { RequirePermission } from '@/components/layout/require-permission';
import { Button, Field, Input, Modal, Tabs } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import type { Workflow } from '@/types/api';
import { Overview } from './_components/overview';
import { RunList } from './_components/run-list';
import { WorkflowList } from './_components/workflow-list';

export default function AutomationPage() {
  const can = usePermission();
  const router = useRouter();
  const [tab, setTab] = useState('workflows');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const create = useMutationToast(() => api.post<Workflow>('/automation/workflows', { name }), { success: 'Workflow created', onSuccess: (w) => router.push(`/automation/${w._id}`) });
  return (
    <RequirePermission permission="automation:read">
      <PageHeader
        title="Automation"
        description="Event-driven workflows run by the internal engine (BullMQ). Every run is logged step by step."
        actions={can('automation:manage') && (
          <div className="flex gap-2">
            <Link href="/workflow-templates"><Button variant="outline"><LayoutTemplate className="h-4 w-4" /> From template</Button></Link>
            <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> New workflow</Button>
          </div>
        )}
      />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ key: 'workflows', label: 'Workflows' }, { key: 'runs', label: 'Execution history' }, { key: 'overview', label: 'Overview' }]} />
      {tab === 'workflows' && <WorkflowList />}
      {tab === 'runs' && <RunList />}
      {tab === 'overview' && <Overview />}
      <Modal open={creating} onClose={() => setCreating(false)} title="New workflow"
        footer={<><Button variant="ghost" onClick={() => setCreating(false)}>Cancel</Button><Button disabled={!name.trim()} loading={create.isPending} onClick={() => create.mutate(undefined)}>Create</Button></>}>
        <Field label="Name" required><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Welcome new leads" onKeyDown={(e) => e.key === 'Enter' && name.trim() && create.mutate(undefined)} /></Field>
      </Modal>
    </RequirePermission>
  );
}
