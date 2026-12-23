'use client';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileUp, Globe, RefreshCw, Trash2, Type } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Button, Card, ConfirmDialog, StatusBadge, Switch } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { AiStatusBanner } from '@/components/ai/ai-status-banner';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api, errorMessage, uploadWithProgress } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime, formatNumber } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import type { KnowledgeDocument } from '@/types/api';
import { AddModal } from './_components/add-modal';
import { ChunksModal } from './_components/chunks-modal';
import { SearchTester } from './_components/search-tester';

export default function KnowledgeBasePage() {
  const can = usePermission();
  const qc = useQueryClient();
  const list = usePagedList<KnowledgeDocument>('kb-docs', '/knowledge-base');
  const processing = list.rows?.some((d) => d.status === 'pending' || d.status === 'processing');
  const { refetch } = list;
  useEffect(() => { if (!processing) return; const t = setInterval(() => refetch(), 2500); return () => clearInterval(t); }, [processing, refetch]);
  const [modal, setModal] = useState<'url' | 'text' | null>(null);
  const [viewing, setViewing] = useState<KnowledgeDocument | null>(null);
  const [deleting, setDeleting] = useState<KnowledgeDocument | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inv = [['kb-docs']];
  const toggle = useMutationToast((d: KnowledgeDocument) => api.patch(`/knowledge-base/${d._id}`, { enabled: !d.enabled }), { invalidate: inv });
  const reprocess = useMutationToast((id: string) => api.post(`/knowledge-base/${id}/reprocess`), { success: 'Reprocessing queued', invalidate: inv });
  const del = useMutationToast((id: string) => api.delete(`/knowledge-base/${id}`), { success: 'Source deleted', invalidate: inv, onSuccess: () => setDeleting(null) });

  const upload = async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    setProgress(0);
    try { await uploadWithProgress('/knowledge-base/upload', form, setProgress); toast.success('Uploaded. Processing has started.'); qc.invalidateQueries({ queryKey: ['kb-docs'] }); }
    catch (e) { toast.error('Upload failed', errorMessage(e)); }
    finally { setProgress(null); if (fileRef.current) fileRef.current.value = ''; }
  };

  const columns: Column<KnowledgeDocument>[] = [
    { key: 'title', header: 'Source', cell: (d) => <div><p className="font-medium">{d.title}</p><p className="text-xs text-muted">{d.sourceType === 'url' ? d.url : d.sourceType === 'file' ? `${d.fileName} (${d.fileKind?.toUpperCase()})` : 'Pasted text'}</p></div> },
    { key: 'status', header: 'Status', cell: (d) => <div><StatusBadge status={d.status === 'ready' ? 'ready' : d.status} />{d.error && <p className="mt-0.5 max-w-56 text-[11px] text-red-600">{d.error}</p>}</div> },
    { key: 'chunks', header: 'Chunks', cell: (d) => <span className="text-sm">{formatNumber(d.chunkCount)}</span> },
    { key: 'size', header: 'Characters', cell: (d) => <span className="text-xs text-muted">{formatNumber(d.charCount)}</span> },
    { key: 'enabled', header: 'Used by AI', cell: (d) => <Switch checked={d.enabled} disabled={!can('knowledge:manage')} onChange={() => toggle.mutate(d)} label={d.enabled ? 'Enabled' : 'Disabled'} /> },
    { key: 'processedAt', header: 'Processed', cell: (d) => <span className="text-xs text-muted">{d.processedAt ? formatDateTime(d.processedAt) : '—'}</span> },
    { key: 'a', header: '', cell: (d) => can('knowledge:manage') && <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      <Button size="icon" variant="ghost" aria-label="Reprocess" onClick={() => reprocess.mutate(d._id)}><RefreshCw className="h-4 w-4" /></Button>
      <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => setDeleting(d)}><Trash2 className="h-4 w-4" /></Button>
    </div> },
  ];

  return (
    <RequirePermission permission="ai:use">
      <PageHeader title="Knowledge Base" description="Documents, web pages and notes the AI uses to answer customers. Answers are grounded only in enabled sources." actions={can('knowledge:manage') && <>
        <input ref={fileRef} type="file" hidden accept=".pdf,.docx,.txt,.md,.html,.htm,.csv" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <Button variant="outline" onClick={() => setModal('text')}><Type className="h-4 w-4" /> Add text</Button>
        <Button variant="outline" onClick={() => setModal('url')}><Globe className="h-4 w-4" /> Add web page</Button>
        <Button onClick={() => fileRef.current?.click()} loading={progress !== null}><FileUp className="h-4 w-4" /> {progress !== null ? `Uploading ${progress}%` : 'Upload file'}</Button>
      </>} />
      <AiStatusBanner />
      <Card className="mb-6"><DataTable columns={columns} rows={list.rows} rowKey={(d) => d._id} loading={list.isFetching && !list.rows} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={setViewing} empty="No knowledge sources yet. Upload PDFs, Word documents or text files, or add web pages." /></Card>
      <SearchTester />
      {modal && <AddModal kind={modal} onClose={() => setModal(null)} />}
      {viewing && <ChunksModal doc={viewing} onClose={() => setViewing(null)} />}
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && del.mutate(deleting._id)} danger title="Delete knowledge source?" message="The AI will no longer use this content." loading={del.isPending} />
    </RequirePermission>
  );
}
