'use client';
import { useQuery } from '@tanstack/react-query';
import { Badge, Modal } from '@/components/ui';
import { api } from '@/lib/api-client';
import type { KnowledgeDocument } from '@/types/api';

export function ChunksModal({ doc, onClose }: { doc: KnowledgeDocument; onClose: () => void }) {
  const q = useQuery({ queryKey: ['kb-chunks', doc._id], queryFn: () => api.get<{ _id: string; index: number; text: string }[]>(`/knowledge-base/${doc._id}/chunks`) });
  return (
    <Modal open onClose={onClose} title={doc.title} description={`${doc.chunkCount} chunk(s) indexed`} size="xl">
      <div className="max-h-[60vh] space-y-3 overflow-auto">{q.data?.map((c) => <div key={c._id} className="rounded border border-default p-3 text-sm"><Badge className="mb-1">#{c.index + 1}</Badge><p className="whitespace-pre-wrap">{c.text}</p></div>)}{q.data && !q.data.length && <p className="text-sm text-muted">No chunks yet.</p>}</div>
    </Modal>
  );
}
