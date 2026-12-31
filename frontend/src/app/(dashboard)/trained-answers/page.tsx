'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, Pencil, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { SearchInput } from '@/components/shared/search-input';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Badge, Button, Card, ConfirmDialog, Select, Switch, Tabs } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { AiStatusBanner } from '@/components/ai/ai-status-banner';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatNumber } from '@/lib/utils';
import { QaModal } from './_components/qa-modal';
import { BulkModal } from './_components/bulk-modal';
import { SuggestionsTab } from './_components/suggestions-tab';
import { TestBox } from './_components/test-box';
import { MODE_LABEL, type TrainedAnswer, type TrainedCounts, type TrainingState } from './_lib/types';

/** Questions customers ask and the answers the WhatsApp and email auto-reply gives. Belongs to this business account only. */
export default function TrainedAnswersPage() {
  const can = usePermission();
  const canEdit = can('knowledge:manage');
  const [tab, setTab] = useState('answers');
  const [search, setSearch] = useState('');
  const list = usePagedList<TrainedAnswer>('trained-answers', '/trained-answers', {}, 50);
  const state = useQuery({ queryKey: ['trained-state'], queryFn: () => api.get<TrainingState>('/trained-answers/state') });
  const [modal, setModal] = useState<'add' | 'bulk' | TrainedAnswer | null>(null);
  const [deleting, setDeleting] = useState<TrainedAnswer | null>(null);
  const inv = [['trained-answers']];
  const toggle = useMutationToast((t: TrainedAnswer) => api.patch(`/trained-answers/${t._id}`, { enabled: !t.enabled }), { invalidate: inv });
  const del = useMutationToast((id: string) => api.delete(`/trained-answers/${id}`), { success: 'Deleted', invalidate: inv, onSuccess: () => setDeleting(null) });
  const counts = (list.meta as unknown as { counts?: TrainedCounts } | undefined)?.counts;

  const columns: Column<TrainedAnswer>[] = [
    { key: 'q', header: 'Customer asks', cell: (t) => <div className="max-w-sm"><p className="font-medium">{t.question}</p>{!!t.variations.length && <p className="mt-0.5 truncate text-xs text-muted" title={t.variations.join(' · ')}>+{t.variations.length} similar: {t.variations.slice(0, 3).join(' · ')}</p>}</div> },
    { key: 'a', header: 'Answer', cell: (t) => <p className="line-clamp-2 max-w-md text-sm text-muted">{t.answer}</p> },
    { key: 'mode', header: 'Reply', cell: (t) => <div className="space-y-1"><Badge tone={t.mode === 'exact' ? 'green' : 'blue'}>{MODE_LABEL[t.mode]}</Badge><p className="text-[11px] text-muted">{t.channels.map((c) => (c === 'whatsapp' ? 'WhatsApp' : 'Email')).join(' + ')}</p></div> },
    { key: 'used', header: 'Used', cell: (t) => <span className="text-sm">{formatNumber(t.stats?.sent ?? 0)}<span className="text-xs text-muted"> sent · {formatNumber(t.stats?.matched ?? 0)} matched</span></span> },
    { key: 'on', header: 'On', cell: (t) => <Switch checked={t.enabled} disabled={!canEdit} onChange={() => toggle.mutate(t)} /> },
    { key: 'x', header: '', cell: (t) => canEdit && <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setModal(t)}><Pencil className="h-4 w-4" /></Button>
      <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => setDeleting(t)}><Trash2 className="h-4 w-4" /></Button>
    </div> },
  ];

  return (
    <RequirePermission permission="ai:use">
      <PageHeader title="Trained answers" description="Teach the auto-reply what customers ask and how to answer. Used on your WhatsApp and email right away. Only your business sees these."
        actions={canEdit && tab === 'answers' && <>
          <Button variant="outline" onClick={() => setModal('bulk')}><FileSpreadsheet className="h-4 w-4" /> Upload Excel / add many</Button>
          <Button onClick={() => setModal('add')}><Plus className="h-4 w-4" /> Add question</Button>
        </>} />
      <AiStatusBanner />
      {counts && counts.all > 0 && (
        <div className="mb-4 grid gap-3 sm:grid-cols-4">
          {[['Questions', counts.all], ['Switched on', counts.enabled], ['Sent exactly', counts.exact], ['Replies sent', counts.sent]].map(([l, v]) => (
            <Card key={l as string} className="p-4"><p className="text-xs text-muted">{l}</p><p className="text-xl font-semibold">{formatNumber(v as number)}</p></Card>
          ))}
        </div>
      )}
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ key: 'answers', label: 'Questions & answers', count: counts?.all }, { key: 'suggest', label: 'What customers ask', count: state.data?.pending || undefined }, { key: 'test', label: 'Test' }]} />

      {tab === 'answers' && <>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="w-72"><SearchInput value={search} onChange={(v) => { setSearch(v); list.set({ search: v || undefined }); }} placeholder="Search questions and answers…" /></div>
          <Select className="w-40" value={String(list.params.mode ?? '')} onChange={(e) => list.set({ mode: e.target.value || undefined })}><option value="">Any reply type</option><option value="exact">{MODE_LABEL.exact}</option><option value="ai">{MODE_LABEL.ai}</option></Select>
          <Select className="w-36" value={String(list.params.enabled ?? '')} onChange={(e) => list.set({ enabled: e.target.value || undefined })}><option value="">On and off</option><option value="true">On</option><option value="false">Off</option></Select>
        </div>
        <Card className="mb-6"><DataTable columns={columns} rows={list.rows} rowKey={(t) => t._id} loading={list.isFetching && !list.rows} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={canEdit ? (t) => setModal(t) : undefined}
          empty={'No trained answers yet. Add the questions customers ask most, upload an Excel file, or open "What customers ask" to find them in your chats.'} /></Card>
        <TestBox />
      </>}
      {tab === 'suggest' && <SuggestionsTab canEdit={canEdit} />}
      {tab === 'test' && <TestBox />}

      {modal === 'add' && <QaModal addMore onClose={() => setModal(null)} />}
      {modal === 'bulk' && <BulkModal onClose={() => setModal(null)} />}
      {modal && typeof modal === 'object' && <QaModal editing={modal} onClose={() => setModal(null)} />}
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && del.mutate(deleting._id)} danger title="Delete this answer?" message="The auto-reply will stop using it." loading={del.isPending} />
    </RequirePermission>
  );
}
