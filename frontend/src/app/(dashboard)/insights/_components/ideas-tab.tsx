'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Sparkles, Lightbulb, Ban } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, EmptyState, Field, Input } from '@/components/ui';
import { api } from '@/lib/api-client';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { usePermission } from '@/lib/permissions';
import { formatDateTime } from '@/lib/utils';
import { PLATFORM_NAMES, type IdeaReport, type Platform } from '../_lib/types';

/** AI content ideas grounded in the collected performance data; each idea opens in the post composer. */
export function IdeasTab({ onUse }: { onUse: (text: string) => void }) {
  const can = usePermission();
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [focus, setFocus] = useState('');
  const reports = useQuery({ queryKey: ['insight-ideas'], queryFn: () => api.get<IdeaReport[]>('/insights/ideas') });
  const [openId, setOpenId] = useState<string | null>(null);
  const gen = useMutationToast(() => api.post<IdeaReport>('/insights/ideas', { platforms: platforms.length ? platforms : undefined, focus: focus.trim() || undefined, count: 6 }), { success: 'New content ideas ready', invalidate: [['insight-ideas']], onSuccess: (r) => setOpenId(r._id) });
  const current = reports.data?.find((r) => r._id === openId) ?? reports.data?.[0];
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4">
        {can('social:manage') && (
          <Card>
            <CardHeader title="Get new ideas" description="The AI studies what performs for you and your market, then writes ready-to-post ideas." />
            <CardBody className="space-y-3">
              <Field label="Platforms"><div className="flex flex-wrap gap-3">{(Object.keys(PLATFORM_NAMES) as Platform[]).map((p) => <Checkbox key={p} label={PLATFORM_NAMES[p]} checked={platforms.includes(p)} onChange={(e) => setPlatforms(e.target.checked ? [...platforms, p] : platforms.filter((x) => x !== p))} />)}</div></Field>
              <Field label="Focus (optional)" hint="e.g. weekend offer, new menu, hiring"><Input value={focus} onChange={(e) => setFocus(e.target.value)} maxLength={300} /></Field>
              <Button className="w-full" onClick={() => gen.mutate(undefined)} loading={gen.isPending}><Sparkles className="h-4 w-4" /> Generate 6 ideas</Button>
            </CardBody>
          </Card>
        )}
        {!!reports.data?.length && (
          <Card><CardHeader title="Earlier batches" /><ul className="divide-y divide-[var(--border)] text-sm">{reports.data.map((r) => (
            <li key={r._id}><button type="button" className={`w-full px-5 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800/50 ${r._id === current?._id ? 'font-semibold' : ''}`} onClick={() => setOpenId(r._id)}>{formatDateTime(r.createdAt)}{r.request?.focus ? ` · ${r.request.focus}` : ''}</button></li>
          ))}</ul></Card>
        )}
      </div>
      <div className="space-y-4 lg:col-span-2">
        {!current ? <EmptyState icon={<Lightbulb className="h-8 w-8" />} title="No ideas yet" description="Refresh your data first, then generate ideas." /> : (
          <>
            <Card><CardBody className="space-y-3">
              <p className="text-sm">{current.summary}</p>
              <p className="text-xs text-muted">Based on {current.basedOn.ownPosts} of your posts and {current.basedOn.marketPosts} market posts from the last {current.basedOn.days} days.</p>
              {current.themes.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{current.themes.map((t) => <div key={t.title} className="rounded-lg bg-brand-50 p-3 text-sm dark:bg-brand-900/20"><p className="font-medium">{t.title}</p><p className="text-xs text-muted">{t.why}{t.evidence ? ` (${t.evidence})` : ''}</p></div>)}</div>}
              {current.avoid.length > 0 && <p className="flex items-start gap-1.5 text-xs text-muted"><Ban className="mt-0.5 h-3 w-3 shrink-0" /> Avoid: {current.avoid.join(' · ')}</p>}
            </CardBody></Card>
            {current.ideas.map((i, n) => (
              <Card key={n}>
                <CardHeader title={i.title} description={<span className="flex flex-wrap gap-1.5"><Badge tone="blue">{PLATFORM_NAMES[i.platform] ?? i.platform}</Badge><Badge>{i.format}</Badge>{i.bestTime && <Badge tone="green">Post: {i.bestTime}</Badge>}</span>} actions={can('social:manage') && <Button size="sm" onClick={() => onUse([i.caption, i.hashtags.join(' ')].filter(Boolean).join('\n\n'))}>Use this</Button>} />
                <CardBody className="space-y-2 text-sm">
                  {i.hook && <p className="font-medium">“{i.hook}”</p>}
                  <p className="whitespace-pre-line">{i.caption}</p>
                  {i.hashtags.length > 0 && <p className="text-xs text-brand-700 dark:text-brand-300">{i.hashtags.join(' ')}</p>}
                  {i.why && <p className="text-xs text-muted">Why: {i.why}</p>}
                </CardBody>
              </Card>
            ))}
            <p className="text-xs text-muted">Replace any [placeholder] with real details before posting. Posts still go through your approval settings.</p>
          </>
        )}
      </div>
    </div>
  );
}
