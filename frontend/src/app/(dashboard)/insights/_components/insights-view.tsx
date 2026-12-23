'use client';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Button, Tabs } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { Composer } from '@/components/social/composer';
import { api } from '@/lib/api-client';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { usePermission } from '@/lib/permissions';
import { timeAgo } from '@/lib/utils';
import type { InsightSettings } from '../_lib/types';
import { OverviewTab } from './overview-tab';
import { ExploreTab } from './explore-tab';
import { IdeasTab } from './ideas-tab';
import { WatchTab } from './watch-tab';

export function InsightsView() {
  const can = usePermission();
  const qc = useQueryClient();
  const [tab, setTab] = useState('overview');
  const [draft, setDraft] = useState<string | null>(null);
  // While a refresh runs, poll settings until lastRefreshedAt moves past the value seen when it started.
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const settings = useQuery({ queryKey: ['insight-settings'], queryFn: () => api.get<InsightSettings>('/insights/settings'), refetchInterval: polling ? 4000 : false });
  const last = settings.data?.lastRefreshedAt;
  const active = polling && (!last || last === refreshing);
  useEffect(() => {
    if (!polling || active) return;
    // finished: reload the data views (cache update only, no React state here)
    qc.invalidateQueries({ queryKey: ['insights-overview'] });
    qc.invalidateQueries({ queryKey: ['insights-items'] });
  }, [polling, active, qc]);
  useEffect(() => { if (!polling) return; const t = setTimeout(() => setPolling(false), 3 * 60_000); return () => clearTimeout(t); }, [polling]);
  const refresh = useMutationToast(() => api.post('/insights/refresh', {}), {
    success: 'Collecting the latest posts. This takes a minute.',
    onSuccess: () => { setRefreshing(last ?? 'never'); setPolling(true); },
  });
  return (
    <RequirePermission permission="social:read">
      <PageHeader
        title="Social insights"
        description="What content works best for you and your market on Instagram, Facebook, TikTok and LinkedIn, and AI ideas for what to post next."
        actions={<>
          <span className="text-xs text-muted">{last ? `Updated ${timeAgo(last)}` : 'Not collected yet'}</span>
          {can('social:manage') && <Button variant="outline" onClick={() => refresh.mutate(undefined)} loading={refresh.isPending || active}><RefreshCw className="h-4 w-4" /> Refresh data</Button>}
        </>}
      />
      <Tabs items={[{ key: 'overview', label: 'What works' }, { key: 'explore', label: 'Explore posts' }, { key: 'ideas', label: 'Content ideas' }, { key: 'watch', label: 'What to watch' }]} value={tab} onChange={setTab} className="mb-6" />
      {tab === 'overview' && <OverviewTab onUse={setDraft} />}
      {tab === 'explore' && <ExploreTab onUse={setDraft} />}
      {tab === 'ideas' && <IdeasTab onUse={setDraft} />}
      {tab === 'watch' && <WatchTab />}
      {draft !== null && <Composer initialText={draft} onClose={() => setDraft(null)} />}
    </RequirePermission>
  );
}
