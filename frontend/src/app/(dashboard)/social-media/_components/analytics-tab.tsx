'use client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardHeader, PageLoader } from '@/components/ui';
import { StatCard } from '@/components/shared/stat-card';
import { PLATFORM_LABEL } from '@/components/social/composer';
import { api } from '@/lib/api-client';
import { formatNumber } from '@/lib/utils';

export function AnalyticsTab() {
  const q = useQuery({ queryKey: ['social-analytics'], queryFn: () => api.get<{ byPlatform: { _id: string; posts: number; failed: number; likes: number; comments: number; shares: number }[]; note: string }>('/social/analytics') });
  if (!q.data) return <PageLoader />;
  const sum = (k: 'posts' | 'likes' | 'comments' | 'shares' | 'failed') => q.data!.byPlatform.reduce((s, r) => s + r[k], 0);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5"><StatCard label="Published (30d)" value={sum('posts')} /><StatCard label="Failed" value={sum('failed')} /><StatCard label="Reactions / likes" value={sum('likes')} /><StatCard label="Comments" value={sum('comments')} /><StatCard label="Shares" value={sum('shares')} /></div>
      <Card><CardHeader title="By platform" description={q.data.note} /><ul className="divide-y divide-[var(--border)] text-sm">{q.data.byPlatform.map((r) => <li key={r._id} className="grid grid-cols-6 px-5 py-2"><b>{PLATFORM_LABEL[r._id]}</b><span>{formatNumber(r.posts)} posts</span><span>{formatNumber(r.failed)} failed</span><span>{formatNumber(r.likes)} ♥</span><span>{formatNumber(r.comments)} 💬</span><span>{formatNumber(r.shares)} shares</span></li>)}{!q.data.byPlatform.length && <li className="px-5 py-3 text-muted">No posts in this period.</li>}</ul></Card>
    </div>
  );
}
