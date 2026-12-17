'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Mail, MessageCircle } from 'lucide-react';
import { Button, Card, CardHeader, ErrorState, PageLoader, Tabs, Textarea } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatDateTime, titleCase } from '@/lib/utils';
import type { Activity } from '@/types/api';

const ACTIVITY_ICON: Record<string, typeof MessageCircle> = { whatsapp_sent: MessageCircle, whatsapp_received: MessageCircle, email_sent: Mail, email_event: Mail };

const FILTERS = [{ key: '', label: 'All' }, { key: 'note', label: 'Notes' }, { key: 'whatsapp_received', label: 'WhatsApp in' }, { key: 'whatsapp_sent', label: 'WhatsApp out' }, { key: 'email_sent', label: 'Email' }, { key: 'campaign', label: 'Campaigns' }, { key: 'task', label: 'Tasks' }];

export function Timeline({ customerId, canWrite }: { customerId: string; canWrite: boolean }) {
  const [type, setType] = useState('');
  const [limit, setLimit] = useState(30);
  const [note, setNote] = useState('');
  const q = useQuery({ queryKey: ['timeline', customerId, type, limit], queryFn: () => api.list<Activity>(`/customers/${customerId}/timeline?limit=${limit}${type ? `&type=${type}` : ''}`) });
  const add = useMutationToast((body: string) => api.post(`/customers/${customerId}/notes`, { body }), { success: 'Note added', invalidate: [['timeline', customerId]], onSuccess: () => setNote('') });
  return (
    <Card>
      <CardHeader title="Activity timeline" description="Notes, messages, campaigns, and changes." />
      {canWrite && (
        <form className="flex gap-2 border-b border-default p-4" onSubmit={(e) => { e.preventDefault(); if (note.trim()) add.mutate(note); }}>
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note…" aria-label="New note" className="min-h-0" />
          <Button type="submit" loading={add.isPending} disabled={!note.trim()}>Add</Button>
        </form>
      )}
      <Tabs items={FILTERS} value={type} onChange={setType} className="px-4" />
      {q.isLoading ? <PageLoader /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <ol className="space-y-4 p-5">
          {q.data?.data.length ? q.data.data.map((a) => {
            const Icon = ACTIVITY_ICON[a.type];
            return (
              <li key={a._id} className="flex gap-3">
                <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted">{Icon ? <Icon className="h-3.5 w-3.5" /> : <span className="h-2 w-2 rounded-full bg-brand-500" />}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm"><span className="font-medium">{a.title}</span> <span className="text-xs text-muted">· {titleCase(a.type)}</span></p>
                  {a.body && <p className="mt-1 text-sm whitespace-pre-wrap text-muted">{a.body}</p>}
                  <p className="mt-0.5 text-xs text-muted">{formatDateTime(a.createdAt)}{a.actorId?.fullName ? ` · ${a.actorId.fullName}` : ''}</p>
                </div>
              </li>
            );
          }) : <p className="py-6 text-center text-sm text-muted">No activity yet.</p>}
          {q.data && q.data.meta.total > limit && <li><Button variant="ghost" size="sm" onClick={() => setLimit((l) => l + 30)}>Load more</Button></li>}
        </ol>
      )}
    </Card>
  );
}
