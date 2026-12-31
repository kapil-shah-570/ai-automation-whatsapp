'use client';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Card, Select, StatusBadge } from '@/components/ui';
import { usePagedList } from '@/hooks/use-paged-list';
import { formatDateTime, titleCase } from '@/lib/utils';
import type { SocialPost } from '@/types/api';
import { TargetBadges } from './target-badges';

export function PostsTab({ onOpen }: { onOpen: (id: string) => void }) {
  const list = usePagedList<SocialPost>('social-posts', '/social/posts');
  const columns: Column<SocialPost>[] = [
    { key: 'text', header: 'Post', cell: (p) => <div className="flex max-w-md items-center gap-2">{p.mediaUrl && <img src={p.mediaUrl} alt="" className="h-10 w-10 shrink-0 rounded object-cover" />}<p className="line-clamp-2 text-sm">{p.text || '(image only)'}</p></div> },
    { key: 'targets', header: 'Platforms', cell: (p) => <TargetBadges p={p} /> },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
    { key: 'when', header: 'When', cell: (p) => <span className="text-xs text-muted">{p.publishedAt ? `Published ${formatDateTime(p.publishedAt)}` : p.scheduledAt ? formatDateTime(p.scheduledAt) : '—'}</span> },
    { key: 'eng', header: 'Engagement', cell: (p) => { const m = p.targets.reduce((a, t) => ({ likes: a.likes + (t.metrics?.likes ?? 0), comments: a.comments + (t.metrics?.comments ?? 0) }), { likes: 0, comments: 0 }); return p.status.includes('published') ? <span className="text-xs">{m.likes} ♥ · {m.comments} 💬</span> : <span className="text-xs text-muted">—</span>; } },
  ];
  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-default p-4 max-sm:[&>select]:w-[calc(50%-0.375rem)]">
        <Select className="w-48" aria-label="Status" value={String(list.params.status ?? '')} onChange={(e) => list.set({ status: e.target.value })}><option value="">All statuses</option>{['draft', 'pending_approval', 'scheduled', 'publishing', 'published', 'partially_published', 'failed', 'cancelled', 'rejected'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select>
        <Select className="w-40" aria-label="Platform" value={String(list.params.provider ?? '')} onChange={(e) => list.set({ provider: e.target.value })}><option value="">All platforms</option><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="linkedin">LinkedIn</option><option value="tiktok">TikTok</option></Select>
      </div>
      <DataTable columns={columns} rows={list.rows} rowKey={(p) => p._id} loading={list.isFetching} error={list.error} onRetry={list.refetch} meta={list.meta} onPageChange={list.setPage} onRowClick={(p) => onOpen(p._id)} empty="No posts yet." />
    </Card>
  );
}
