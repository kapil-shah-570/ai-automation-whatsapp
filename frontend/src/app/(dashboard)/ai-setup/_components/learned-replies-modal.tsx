'use client';
import { Trash2 } from 'lucide-react';
import { Badge, Button, EmptyState, Modal, Spinner } from '@/components/ui';
import { SearchInput } from '@/components/shared/search-input';
import { Pagination } from '@/components/tables/pagination';
import { usePagedList } from '@/hooks/use-paged-list';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { formatDate } from '@/lib/utils';
import type { ChatMemoryItem } from '@/types/api';

/** What the AI learned from past chats, with search and "forget this one". */
export function LearnedRepliesModal({ open, onClose, canDelete }: { open: boolean; onClose: () => void; canDelete: boolean }) {
  const list = usePagedList<ChatMemoryItem>('chat-memory-items', '/chat-memory/items', {}, 10);
  const remove = useMutationToast((id: string) => api.delete(`/chat-memory/items/${id}`), { success: 'Forgotten', invalidate: [['chat-memory-items'], ['chat-memory']] });

  return (
    <Modal open={open} onClose={onClose} size="xl" title="What the AI learned from your chats" description="Customer questions and the answers they got. Names, emails and phone numbers are hidden.">
      <div className="space-y-4">
        <SearchInput value={String(list.params.search ?? '')} onChange={(v) => list.set({ search: v || undefined })} placeholder="Search questions…" />
        {list.isLoading ? <div className="flex justify-center py-10"><Spinner /></div> : !list.rows?.length ? (
          <EmptyState title="Nothing learned yet" description="When your team answers a customer's question in the Inbox, the AI learns from it a few minutes later." />
        ) : (
          <ul className="space-y-3">
            {list.rows.map((m) => (
              <li key={m._id} className="rounded-xl border border-default p-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-2">
                    <p><span className="font-medium">Customer:</span> <span className="whitespace-pre-wrap">{m.question}</span></p>
                    <p className="text-muted"><span className="font-medium text-default">{m.learnedFrom === 'ai' ? 'AI' : 'Team'}:</span> <span className="whitespace-pre-wrap">{m.answer}</span></p>
                  </div>
                  {canDelete && <Button size="sm" variant="ghost" aria-label="Forget this" loading={remove.isPending && remove.variables === m._id} onClick={() => remove.mutate(m._id)}><Trash2 className="h-4 w-4" /></Button>}
                </div>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <Badge>{m.channel === 'whatsapp' ? 'WhatsApp' : 'Email'}</Badge>
                  <span>{m.learnedFrom === 'ai' ? 'AI answer' : m.answeredBy?.fullName ?? 'Team'} · {formatDate(m.answeredAt)}</span>
                  {m.used > 0 && <span>· used {m.used}×</span>}
                </p>
              </li>
            ))}
          </ul>
        )}
        {list.meta && list.meta.pages > 1 && <Pagination meta={list.meta} onPageChange={list.setPage} />}
      </div>
    </Modal>
  );
}
