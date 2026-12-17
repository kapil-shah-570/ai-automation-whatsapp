'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Button, Card, CardBody, CardHeader, Field, PageLoader, StatusBadge, Textarea } from '@/components/ui';
import { api } from '@/lib/api-client';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { usePermission } from '@/lib/permissions';
import { PLATFORM_NAMES, type InsightSettings } from '../_lib/types';

const toList = (s: string) => s.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);

/** Which hashtags and competitor accounts to follow, and which accounts feed the insights. */
export function WatchTab() {
  const q = useQuery({ queryKey: ['insight-settings'], queryFn: () => api.get<InsightSettings>('/insights/settings') });
  if (!q.data) return <PageLoader />;
  // keyed so the form re-initialises when saved settings change
  return <WatchForm key={`${q.data.hashtags.join()}|${q.data.competitors.join()}`} s={q.data} />;
}

function WatchForm({ s }: { s: InsightSettings }) {
  const can = usePermission();
  const [tags, setTags] = useState(() => s.hashtags.map((h) => `#${h}`).join(' '));
  const [rivals, setRivals] = useState(() => s.competitors.map((c) => `@${c}`).join(' '));
  const save = useMutationToast(() => api.put('/insights/settings', { hashtags: toList(tags), competitors: toList(rivals) }), { success: 'Saved. Press "Refresh data" to collect posts.', invalidate: [['insight-settings']] });
  const hasIg = s.accounts.some((a) => a.provider === 'instagram' && a.status === 'connected');
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="What to watch in your market" description="Uses Instagram's official API (needs a connected Instagram business account)." />
        <CardBody className="space-y-4">
          {!hasIg && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">Connect an Instagram business account on <Link href="/integrations" className="underline">Connections</Link> to track hashtags and competitors.</p>}
          <Field label={`Hashtags (up to ${s.limits.hashtags})`} hint="Topics your customers follow, e.g. #kathmandufood #coffee. Instagram allows 30 different hashtag lookups a week."><Textarea rows={3} value={tags} onChange={(e) => setTags(e.target.value)} disabled={!can('social:manage')} placeholder="#kathmandufood #coffeelover" /></Field>
          <Field label={`Competitor or benchmark accounts (up to ${s.limits.competitors})`} hint="Instagram business or creator usernames. Their public posts and engagement are compared with yours."><Textarea rows={3} value={rivals} onChange={(e) => setRivals(e.target.value)} disabled={!can('social:manage')} placeholder="@competitor1 @brandyouadmire" /></Field>
          {can('social:manage') && <Button onClick={() => save.mutate(undefined)} loading={save.isPending}>Save</Button>}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Your accounts" description="Your own posts and their engagement are collected from these, every day." />
        <CardBody className="space-y-3 text-sm">
          {s.accounts.length ? <ul className="space-y-2">{s.accounts.map((a) => <li key={`${a.provider}${a.accountKey}`} className="flex items-center justify-between"><span>{PLATFORM_NAMES[a.provider]} · {a.accountKey}</span><StatusBadge status={a.status} /></li>)}</ul> : <p className="text-muted">No social accounts connected.</p>}
          <Link href="/integrations"><Button size="sm" variant="outline">Manage connections</Button></Link>
          {s.lastErrors.length > 0 && <div className="rounded-md bg-red-50 p-3 text-xs text-red-800 dark:bg-red-900/20 dark:text-red-300"><p className="mb-1 font-medium">Last refresh had problems:</p><ul className="list-disc pl-4">{s.lastErrors.map((e) => <li key={e}>{e}</li>)}</ul></div>}
          <p className="text-xs text-muted">Facebook, LinkedIn and TikTok do not let business apps read other accounts, so market tracking uses Instagram only.</p>
        </CardBody>
      </Card>
    </div>
  );
}
