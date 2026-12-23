'use client';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { Message, PageMeta } from '@/types/api';

const PAGE = 50;
type Page = { data: Message[]; meta: PageMeta };
type Data = InfiniteData<Page, string>;

const order = (a: Message, b: Message) => (a.createdAt === b.createdAt ? (a._id < b._id ? -1 : 1) : a.createdAt < b.createdAt ? -1 : 1);
/** Delivery receipts can arrive out of order: never move a message back from read to delivered. */
const STATUS_RANK: Record<string, number> = { queued: 0, pending_approval: 0, sent: 1, delivered: 2, read: 3 };
const statusWins = (next: string, cur: string) => !(next in STATUS_RANK) || !(cur in STATUS_RANK) || STATUS_RANK[next]! >= STATUS_RANK[cur]!;

/**
 * A conversation's full history, loaded newest first in pages of 50 as the agent scrolls up.
 * Live changes are merged into the cache by message id (no refetch of every loaded page, no duplicates).
 */
export function useThreadMessages(conversationId: string) {
  const qc = useQueryClient();
  const key = useMemo(() => ['messages', conversationId], [conversationId]);
  const q = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => api.list<Message>(`/conversations/${conversationId}/messages?limit=${PAGE}${pageParam ? `&before=${pageParam}` : ''}`),
    initialPageParam: '',
    getNextPageParam: (last) => (last.meta.hasMore && last.data[0] ? last.data[0]._id : undefined),
    // Kept fresh by realtime merges below; refetching every loaded page would be slow on long histories.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const messages = useMemo(() => {
    const seen = new Set<string>();
    const out: Message[] = [];
    for (const p of [...(q.data?.pages ?? [])].reverse()) for (const m of p.data) if (!seen.has(m._id)) { seen.add(m._id); out.push(m); }
    return out;
  }, [q.data]);

  /** Adds new messages and replaces changed ones, keyed by id. */
  const upsert = useCallback((items: Message[]) => {
    if (!items.length) return;
    qc.setQueryData<Data>(key, (old) => {
      if (!old?.pages.length) return old;
      const byId = new Map(items.map((m) => [m._id, m]));
      const pages = old.pages.map((p) => {
        if (!p.data.some((m) => byId.has(m._id))) return p;
        return { ...p, data: p.data.map((m) => { const n = byId.get(m._id); if (!n) return m; byId.delete(m._id); return n; }) };
      });
      if (byId.size) pages[0] = { ...pages[0]!, data: [...pages[0]!.data, ...byId.values()].sort(order) };
      return { ...old, pages };
    });
  }, [qc, key]);

  /** Updates one message in place (delivery status, hand-off flag…) without a request. */
  const patch = useCallback((messageId: string, fields: Partial<Message>) => {
    qc.setQueryData<Data>(key, (old) => old && ({
      ...old,
      pages: old.pages.map((p) => (p.data.some((m) => m._id === messageId)
        ? { ...p, data: p.data.map((m) => (m._id !== messageId || (fields.status && !statusWins(fields.status, m.status)) ? m : { ...m, ...fields })) }
        : p)),
    }));
  }, [qc, key]);

  // Catch-up: requests are serialized, and a burst of events while one runs collapses into one more run.
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const newestRef = useRef<string | undefined>(undefined);
  const newestId = messages.at(-1)?._id;
  useEffect(() => { newestRef.current = newestId; }, [newestId]);
  const sync = useCallback(async (): Promise<void> => {
    if (running.current) { again.current = true; return running.current; }
    running.current = (async () => {
      try {
        do {
          again.current = false;
          const have = newestRef.current;
          if (!have) { await qc.invalidateQueries({ queryKey: key }); continue; }
          // The newest page refreshes recent statuses and usually contains everything new.
          const latest = await api.list<Message>(`/conversations/${conversationId}/messages?limit=${PAGE}`);
          upsert(latest.data);
          if (latest.data.some((m) => m._id === have) || latest.data.length < PAGE) continue;
          // A longer gap (e.g. the laptop slept): walk forward from the newest message we have.
          let after = have;
          for (let i = 0; i < 20; i++) {
            const r = await api.list<Message>(`/conversations/${conversationId}/messages?limit=200&after=${after}`);
            upsert(r.data);
            if (!r.meta.hasMore || !r.data.length) break;
            after = r.data.at(-1)!._id;
          }
        } while (again.current);
      } catch { /* the next event or reconnect retries */ } finally { running.current = null; }
    })();
    return running.current;
  }, [qc, key, conversationId, upsert]);

  return {
    messages,
    isLoading: q.isLoading,
    error: q.error,
    refetch: q.refetch,
    hasOlder: !!q.hasNextPage,
    loadingOlder: q.isFetchingNextPage,
    loadOlder: q.fetchNextPage,
    upsert,
    patch,
    sync,
  };
}
