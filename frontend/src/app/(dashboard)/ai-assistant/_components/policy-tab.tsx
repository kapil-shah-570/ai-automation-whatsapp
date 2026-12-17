'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, Field, PageLoader, Switch, Textarea } from '@/components/ui';
import { StatCard } from '@/components/shared/stat-card';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatNumber, formatPercent, titleCase } from '@/lib/utils';
import type { AiStats, Me } from '@/types/api';

export function PolicyTab() {
  const can = usePermission();
  const me = useQuery({ queryKey: ['org-current'], queryFn: () => api.get<Me['organization']>('/organizations/current') });
  const stats = useQuery({ queryKey: ['ai-stats'], queryFn: () => api.get<AiStats>('/ai/stats') });
  const s = me.data?.settings as unknown as { ai?: { autoReplyEnabled: boolean; confidenceThreshold: number; escalationKeywords: string[] }; approvals?: { sensitiveResponses: boolean } } | undefined;
  const [kw, setKw] = useState<string | null>(null);
  const save = useMutationToast((settings: object) => api.patch('/organizations/current', { settings }), { success: 'Policy saved', invalidate: [['org-current']] });
  if (me.isLoading || !s) return <PageLoader />;
  const ai = s.ai ?? { autoReplyEnabled: false, confidenceThreshold: 0.7, escalationKeywords: [] };
  const editable = can('settings:manage');
  return (
    <div className="space-y-6">
      {stats.data && <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="AI replies sent (30d)" value={stats.data.autoSent} /><StatCard label="Escalated to humans" value={stats.data.escalated} hint={formatPercent(stats.data.escalationRate)} />
        <StatCard label="Avg confidence" value={stats.data.avgConfidence != null ? formatPercent(stats.data.avgConfidence) : '—'} /><StatCard label="Feedback 👍 / 👎" value={`${stats.data.feedback.up} / ${stats.data.feedback.down}`} />
        <StatCard label="Tokens used" value={formatNumber(stats.data.tokens.prompt + stats.data.tokens.completion + stats.data.tokens.embedding)} />
      </div>}
      <Card><CardHeader title="Auto-reply policy" description="Applies to WhatsApp conversations in AI mode. When an agent replies, the conversation switches to human mode and the AI stays silent." /><CardBody className="space-y-5">
        <Switch checked={ai.autoReplyEnabled} disabled={!editable} onChange={(v) => save.mutate({ ai: { autoReplyEnabled: v } })} label="Let the AI reply to customers automatically" description="Off: the AI only drafts suggestions for agents in the inbox." />
        <Field label={`Minimum confidence to auto-send: ${Math.round(ai.confidenceThreshold * 100)}%`} hint="Below this, the conversation is escalated to a human with the reason.">
          <input type="range" min={0.3} max={0.95} step={0.05} disabled={!editable} defaultValue={ai.confidenceThreshold} onMouseUp={(e) => save.mutate({ ai: { confidenceThreshold: Number((e.target as HTMLInputElement).value) } })} onKeyUp={(e) => save.mutate({ ai: { confidenceThreshold: Number((e.target as HTMLInputElement).value) } })} className="w-full max-w-md accent-[var(--color-brand-600)]" />
        </Field>
        <Field label="Escalation keywords" hint="Comma-separated. Any match hands the conversation to a human immediately.">
          <div className="flex max-w-xl gap-2"><Textarea rows={1} className="min-h-9" disabled={!editable} value={kw ?? ai.escalationKeywords.join(', ')} onChange={(e) => setKw(e.target.value)} />
            <Button variant="outline" disabled={!editable || kw === null} onClick={() => save.mutate({ ai: { escalationKeywords: (kw ?? '').split(',').map((x) => x.trim()).filter(Boolean) } })}>Save</Button></div>
        </Field>
        <Switch checked={s.approvals?.sensitiveResponses ?? true} disabled={!editable} onChange={(v) => save.mutate({ approvals: { sensitiveResponses: v } })} label="Sensitive topics always go to a human" description="Refunds, complaints, legal, billing disputes, cancellations, medical and safety topics." />
        {!editable && <p className="text-xs text-muted">Only administrators can change the AI policy.</p>}
      </CardBody></Card>
      {!!stats.data?.topIntents.length && <Card><CardHeader title="Top customer intents (30 days)" /><ul className="divide-y divide-[var(--border)] text-sm">{stats.data.topIntents.map((t) => <li key={t._id} className="flex justify-between px-5 py-2"><span>{titleCase(t._id)}</span><b>{t.n}</b></li>)}</ul></Card>}
    </div>
  );
}
