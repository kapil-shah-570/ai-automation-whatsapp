'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Clock } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, PageLoader, Select } from '@/components/ui';
import { StatCard } from '@/components/shared/stat-card';
import { api } from '@/lib/api-client';
import { formatNumber } from '@/lib/utils';
import { FORMAT_NAMES, PLATFORM_NAMES, type Overview } from '../_lib/types';
import { ScoreBars } from './score-bars';
import { PostRow } from './post-row';

export function OverviewTab({ onUse }: { onUse: (text: string) => void }) {
  const [days, setDays] = useState(60);
  const [provider, setProvider] = useState('');
  const q = useQuery({ queryKey: ['insights-overview', days, provider], queryFn: () => api.get<Overview>(`/insights/overview?days=${days}${provider ? `&provider=${provider}` : ''}`) });
  if (!q.data) return <PageLoader />;
  const o = q.data;
  const filters = (
    <div className="flex flex-wrap gap-2">
      <Select aria-label="Period" className="w-36" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[30, 60, 90, 180].map((d) => <option key={d} value={d}>Last {d} days</option>)}</Select>
      <Select aria-label="Platform" className="w-40" value={provider} onChange={(e) => setProvider(e.target.value)}><option value="">All platforms</option>{Object.entries(PLATFORM_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
    </div>
  );
  if (!o.totals.ownPosts && !o.totals.marketPosts) return <div className="space-y-4">{filters}<EmptyState title="No social data yet" description="Connect your social accounts on the Connections page, add hashtags or competitors under “What to watch”, then press “Refresh data”." /></div>;
  return (
    <div className="space-y-6">
      {filters}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Your posts" value={o.totals.ownPosts} hint={`${o.totals.ownPostsPerWeek} per week`} />
        <StatCard label="Your average score" value={o.totals.avgOwnScore} hint="likes + 2×comments + 3×shares" />
        <StatCard label="Market posts tracked" value={o.totals.marketPosts} />
        <StatCard label="Market average score" value={o.totals.avgMarketScore} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Best times to post" description={`Your posts, in ${o.timezone}`} />
          <CardBody>
            {o.bestTimes.length ? <ol className="space-y-3">{o.bestTimes.map((t, i) => (
              <li key={`${t.weekday}${t.from}`} className="flex items-center gap-3"><span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${i === 0 ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300'}`}>{i + 1}</span><div><p className="font-medium">{t.weekday} {t.from}–{t.to}</p><p className="text-xs text-muted">{formatNumber(t.avgScore)} avg score · {t.posts} post{t.posts === 1 ? '' : 's'}</p></div></li>
            ))}</ol> : <p className="text-sm text-muted">Not enough posts yet.</p>}
            <p className="mt-4 flex items-center gap-1 text-xs text-muted"><Clock className="h-3 w-3" /> Based on when your past posts got the most engagement.</p>
          </CardBody>
        </Card>
        <Card><CardHeader title="Best formats (you)" /><CardBody><ScoreBars rows={o.byFormat.map((f) => ({ label: FORMAT_NAMES[f.format] ?? f.format, posts: f.posts, avgScore: f.avgScore }))} /></CardBody></Card>
        <Card><CardHeader title="Best formats (market)" description="Competitors and hashtag top posts" /><CardBody><ScoreBars rows={o.marketFormats.map((f) => ({ label: FORMAT_NAMES[f.format] ?? f.format, posts: f.posts, avgScore: f.avgScore }))} empty="Add competitors or hashtags to see the market." /></CardBody></Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card><CardHeader title="By platform" /><CardBody><ScoreBars rows={o.byPlatform.map((p) => ({ label: PLATFORM_NAMES[p.provider]!, posts: p.posts, avgScore: p.avgScore }))} /></CardBody></Card>
        <Card><CardHeader title="Caption length" /><CardBody><ScoreBars rows={o.captionLength.map((c) => ({ label: c.length, posts: c.posts, avgScore: c.avgScore }))} /></CardBody></Card>
        <Card>
          <CardHeader title="Hashtags that work" />
          <CardBody className="space-y-3 text-sm">
            <div><p className="mb-1 text-xs font-medium text-muted">Yours</p>{o.ownHashtags.length ? <div className="flex flex-wrap gap-1.5">{o.ownHashtags.slice(0, 10).map((h) => <span key={h.tag} className="rounded-full bg-brand-50 px-2 py-0.5 text-xs dark:bg-brand-900/30" title={`${h.posts} posts · ${h.avgScore} avg`}>{h.tag}</span>)}</div> : <p className="text-xs text-muted">Use a hashtag on 2+ posts to rank it.</p>}</div>
            <div><p className="mb-1 text-xs font-medium text-muted">Trending in your market</p>{o.marketHashtags.length ? <div className="flex flex-wrap gap-1.5">{o.marketHashtags.slice(0, 10).map((h) => <span key={h.tag} className="rounded-full bg-purple-50 px-2 py-0.5 text-xs dark:bg-purple-900/30" title={`${h.posts} posts · ${h.avgScore} avg`}>{h.tag}</span>)}</div> : <p className="text-xs text-muted">—</p>}</div>
          </CardBody>
        </Card>
      </div>

      {o.competitors.length > 0 && (
        <Card>
          <CardHeader title="Competitors (Instagram)" />
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-left text-xs text-muted"><tr><th className="px-5 py-2">Account</th><th>Followers</th><th>Posts/week</th><th>Avg likes</th><th>Avg comments</th><th>Engagement rate</th><th>Top format</th></tr></thead>
            <tbody className="divide-y divide-[var(--border)]">{o.competitors.map((c) => <tr key={c.username}><td className="px-5 py-2 font-medium">@{c.username}</td><td>{formatNumber(c.followers)}</td><td>{c.postsPerWeek}</td><td>{formatNumber(c.avgLikes)}</td><td>{formatNumber(c.avgComments)}</td><td>{c.engagementRate === null ? '—' : `${c.engagementRate}%`}</td><td>{c.topFormat ? FORMAT_NAMES[c.topFormat] ?? c.topFormat : '—'}</td></tr>)}</tbody></table></div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Your top posts" /><ul className="divide-y divide-[var(--border)]">{o.topOwn.map((p) => <PostRow key={`${p.provider}${p.externalId}`} p={p} onUse={onUse} />)}{!o.topOwn.length && <li className="px-5 py-3 text-sm text-muted">No posts in this period.</li>}</ul></Card>
        <Card><CardHeader title="Top posts in your market" description="For inspiration: make your own version, never copy" /><ul className="divide-y divide-[var(--border)]">{o.topMarket.map((p) => <PostRow key={`${p.sourceKey}${p.externalId}`} p={p} />)}{!o.topMarket.length && <li className="px-5 py-3 text-sm text-muted">Add competitors or hashtags under “What to watch”.</li>}</ul></Card>
      </div>
      <p className="text-xs text-muted">{o.coverage}</p>
    </div>
  );
}
