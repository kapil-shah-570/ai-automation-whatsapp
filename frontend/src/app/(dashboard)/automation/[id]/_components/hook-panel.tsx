'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, RefreshCw } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { WorkflowHook } from '@/types/api';

export const HookPanel = ({ workflowId, type, canManage, active }: { workflowId: string; type: string; canManage: boolean; active: boolean }) => {
  const [show, setShow] = useState(false);
  const hook = useQuery({ queryKey: ['workflow-hook', workflowId], queryFn: () => api.get<WorkflowHook>(`/automation/workflows/${workflowId}/hook`), enabled: canManage });
  const rotate = useMutationToast(() => api.post<WorkflowHook>(`/automation/workflows/${workflowId}/hook/rotate`), { success: 'New URL and secret generated — update your senders', invalidate: [['workflow-hook', workflowId], ['workflow', workflowId]] });
  if (!canManage) return <p className="text-sm text-muted">Ask an automation manager for the hook URL.</p>;
  if (!hook.data) return null;
  const h = hook.data;
  return (
    <div className="space-y-3 rounded-lg border border-default bg-surface-2/40 p-4 text-sm">
      {!active && <p className="text-amber-700 dark:text-amber-400">The URL only accepts requests while this workflow is published with this trigger and active.</p>}
      <Field label={type === 'form.submitted' ? 'Form endpoint (POST)' : 'Webhook URL (POST, JSON)'}><Input readOnly value={h.url} onFocus={(e) => e.target.select()} /></Field>
      {type === 'webhook.received' ? (
        <>
          <Field label="Signing secret">
            <div className="flex gap-2"><Input readOnly value={show ? h.secret : '•'.repeat(24)} /><Button variant="ghost" size="icon" aria-label={show ? 'Hide' : 'Show'} onClick={() => setShow(!show)}>{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button></div>
          </Field>
          <p className="text-xs text-muted">Send header <code>{h.signatureHeader}: {h.signatureFormat}</code>. Requests older than 5 minutes are rejected. Send an <code>Idempotency-Key</code> header to make retries safe.</p>
        </>
      ) : (
        <pre className="overflow-x-auto rounded bg-gray-900 p-3 text-xs text-gray-100">{`<form method="POST" action="${h.url}">
  <input name="fullName" placeholder="Name">
  <input name="email" type="email" required>
  <input name="phone">
  <label><input type="checkbox" name="consent_email" value="true"> Email me offers</label>
  <button>Send</button>
</form>`}</pre>
      )}
      <Button variant="outline" size="sm" onClick={() => rotate.mutate(undefined)} loading={rotate.isPending}><RefreshCw className="h-4 w-4" /> Rotate URL & secret</Button>
    </div>
  );
};
