'use client';
import { useCallback } from 'react';
import { Button, Card, Select } from '@/components/ui';
import { SearchInput } from '@/components/shared/search-input';
import { usePagedList } from '@/hooks/use-paged-list';
import { FORMAT_NAMES, PLATFORM_NAMES, type InsightPost } from '../_lib/types';
import { PostRow } from './post-row';

/** Every collected post, with filters by source, platform, format, hashtag and text. */
export function ExploreTab({ onUse }: { onUse: (text: string) => void }) {
  const list = usePagedList<InsightPost>('insights-items', '/insights/items', { days: 60, sort: 'score' });
  const p = list.params;
  const { set } = list;
  const onSearch = useCallback((v: string) => set({ search: v || undefined }), [set]);
  const sel = (key: string, label: string, options: [string, string][], width = 'w-40') => (
    <Select aria-label={label} className={width} value={String(p[key] ?? '')} onChange={(e) => list.set({ [key]: e.target.value || undefined })}><option value="">{label}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <SearchInput placeholder="Search captions…" value={String(p.search ?? '')} onChange={onSearch} />
        {sel('source', 'All sources', [['own', 'My posts'], ['market', 'Market (all)'], ['competitor', 'Competitors'], ['hashtag', 'Hashtag top posts']])}
        {sel('provider', 'All platforms', Object.entries(PLATFORM_NAMES))}
        {sel('mediaType', 'All formats', Object.entries(FORMAT_NAMES), 'w-36')}
        <Select aria-label="Period" className="w-36" value={String(p.days)} onChange={(e) => list.set({ days: Number(e.target.value) })}>{[30, 60, 90, 180, 365].map((d) => <option key={d} value={d}>Last {d} days</option>)}</Select>
        <Select aria-label="Sort" className="w-40" value={String(p.sort)} onChange={(e) => list.set({ sort: e.target.value })}><option value="score">Best performing</option><option value="recent">Newest</option><option value="likes">Most likes</option><option value="comments">Most comments</option><option value="views">Most views</option></Select>
        <input aria-label="Hashtag" placeholder="#hashtag" className="h-9 w-36 rounded-md border border-default bg-transparent px-3 text-sm" defaultValue={String(p.hashtag ?? '')} onKeyDown={(e) => { if (e.key === 'Enter') list.set({ hashtag: (e.target as HTMLInputElement).value.trim() || undefined }); }} />
      </div>
      <Card>
        <ul className="divide-y divide-[var(--border)]">
          {list.rows?.map((r) => <PostRow key={`${r.source}${r.sourceKey}${r.externalId}`} p={r} onUse={onUse} />)}
          {list.rows && !list.rows.length && <li className="px-5 py-6 text-center text-sm text-muted">No posts match these filters.</li>}
          {!list.rows && <li className="px-5 py-6 text-center text-sm text-muted">Loading…</li>}
        </ul>
      </Card>
      {list.meta && list.meta.pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <span className="text-muted">Page {list.meta.page} of {list.meta.pages} · {list.meta.total} posts</span>
          <Button size="sm" variant="outline" disabled={list.meta.page <= 1} onClick={() => list.setPage(list.meta!.page - 1)}>Previous</Button>
          <Button size="sm" variant="outline" disabled={list.meta.page >= list.meta.pages} onClick={() => list.setPage(list.meta!.page + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}
