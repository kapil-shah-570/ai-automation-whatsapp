'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, CheckCircle2, Circle, Eye, Mail, MessageCircle, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Badge, Button, Card, CardBody, CardHeader, PageLoader, Switch } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import type { Integration, Me } from '@/types/api';
import type { AiSettings } from './_lib/types';
import { AiBrainCard } from './_components/ai-brain-card';
import { ChatLearningCard } from './_components/chat-learning-card';
import { SettingRow } from './_components/setting-row';
import { TextSetting } from './_components/text-setting';
import { TryItBox } from './_components/try-it-box';
import { MailboxStatusList } from './_components/mailbox-status';


const DEFAULT_HOLDING = 'Please wait a moment while I connect you with our team.';

const CAREFUL = [
  { value: 0.8, label: 'Careful', sub: 'Answers only when very sure. More questions go to your team.' },
  { value: 0.7, label: 'Balanced', sub: 'Recommended for most businesses.' },
  { value: 0.55, label: 'Confident', sub: 'Answers more on its own. Teach it well first.' },
];

/** Simple control center for AI auto-replies on WhatsApp and email. */
export default function AiSetupPage() {
  const can = usePermission();
  const editable = can('settings:manage');
  const org = useQuery({ queryKey: ['org-current'], queryFn: () => api.get<Me['organization']>('/organizations/current') });
  const integrations = useQuery({ queryKey: ['integrations', 'list'], queryFn: () => api.get<Integration[]>('/integrations'), enabled: can('integrations:manage'), retry: false });
  const docs = useQuery({ queryKey: ['kb-docs-count'], queryFn: () => api.get<{ status: string; enabled?: boolean }[]>('/knowledge-base?limit=100'), enabled: can('knowledge:manage'), retry: false });
  const trained = useQuery({ queryKey: ['trained-state-count'], queryFn: () => api.list<unknown>('/trained-answers?limit=1'), retry: false });
  const save = useMutationToast((ai: AiSettings) => api.patch('/organizations/current', { settings: { ai } }), { success: 'Saved', invalidate: [['org-current'], ['ai-providers'], ['chat-memory']] });

  if (org.isLoading) return <PageLoader />;
  const ai = ((org.data?.settings as unknown as { ai?: AiSettings })?.ai ?? {}) as AiSettings;
  const connected = (p: string) => integrations.data?.some((i) => i.provider === p && i.status === 'connected');
  const readyDocs = docs.data?.filter((d) => d.status === 'ready').length ?? 0;
  const steps = [
    { ok: ['openai', 'gemini', 'grok', 'meta_ai', 'ollama', 'openai_compatible'].some((p) => connected(p)), label: 'AI connected (OpenAI, Gemini, Grok, Meta AI, Ollama or another)', href: '/integrations' },
    { ok: readyDocs > 0, label: readyDocs ? `AI has learned ${readyDocs} document${readyDocs > 1 ? 's' : ''}` : 'Teach the AI about your business', href: '/knowledge-base' },
    { ok: (trained.data?.meta.total ?? 0) > 0, label: trained.data?.meta.total ? `${trained.data.meta.total} trained question${trained.data.meta.total > 1 ? 's' : ''} and answers` : 'Teach answers to common questions', href: '/trained-answers' },
    { ok: !!connected('whatsapp'), label: 'WhatsApp connected', href: '/integrations' },
    { ok: !!connected('mailbox'), label: 'Support mailbox connected (to read emails)', href: '/integrations' },
  ];

  return (
    <RequirePermission permission="ai:use">
      <PageHeader title="AI Auto-Reply" description="Your AI answers customers on WhatsApp and email using only what you teach it. Anything it is not sure about goes to your team." />

      {integrations.data && (
        <Card className="mb-6"><CardBody>
          <p className="mb-3 text-sm font-semibold">Setup checklist</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {steps.map((s) => (
              <li key={s.label}>
                <Link href={s.href} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
                  {s.ok ? <CheckCircle2 className="h-5 w-5 text-green-600" /> : <Circle className="h-5 w-5 text-muted" />}
                  <span className={cn(!s.ok && 'text-brand-600 underline-offset-2 hover:underline')}>{s.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </CardBody></Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <AiBrainCard ai={ai} editable={editable} canTeach={can('knowledge:manage')} save={(p) => save.mutate(p)} />
        <ChatLearningCard ai={ai} editable={editable} canTeach={can('knowledge:manage')} save={(p) => save.mutate(p)} />
        <Card>
          <CardHeader title="Automatic replies" description={editable ? undefined : 'Only admins can change these settings.'} />
          <CardBody className="space-y-5">
            <SettingRow icon={<MessageCircle className="h-5 w-5 text-green-600" />}>
              <Switch checked={!!ai.autoReplyEnabled} disabled={!editable} onChange={(v) => save.mutate({ autoReplyEnabled: v })} label="Reply to WhatsApp messages" description="Answers customer questions within seconds, inside WhatsApp's 24-hour window." />
            </SettingRow>
            <SettingRow icon={<Mail className="h-5 w-5 text-sky-600" />}>
              <Switch checked={!!ai.emailAutoReplyEnabled} disabled={!editable} onChange={(v) => save.mutate({ emailAutoReplyEnabled: v })} label="Reply to emails" description="Answers emails sent to your support mailbox, in the same email thread." />
              {ai.emailAutoReplyEnabled && integrations.data && !connected('mailbox') && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Connect your support mailbox under Connections so the AI can read incoming emails.</p>}
              <MailboxStatusList />
            </SettingRow>
            <SettingRow icon={<Eye className="h-5 w-5 text-violet-600" />}>
              <Switch checked={ai.analyzeFirst !== false} disabled={!editable} onChange={(v) => save.mutate({ analyzeFirst: v })} label="Understand before replying" description="First reads the message and the chat so far: what is really asked, in which language, how the customer feels. Then it looks up the answer. Better replies, slightly slower." />
            </SettingRow>
            <SettingRow icon={<ShieldCheck className="h-5 w-5 text-brand-600" />}>
              <Switch checked={ai.holdingReplyEnabled !== false} disabled={!editable} onChange={(v) => save.mutate({ holdingReplyEnabled: v, ...(v && !ai.holdingReplyText ? { holdingReplyText: DEFAULT_HOLDING } : {}) })} label="Always reply" description="When the AI hands a question to your team, it first tells the customer “Please wait a moment while I connect you with our team.” It never makes up an answer." />
            </SettingRow>
            {ai.holdingReplyEnabled !== false && <TextSetting label="Message sent while your team takes over" value={ai.holdingReplyText || DEFAULT_HOLDING} rows={2} disabled={!editable} onSave={(holdingReplyText) => save.mutate({ holdingReplyText })} saving={save.isPending} />}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="How careful should the AI be?" />
          <CardBody className="space-y-3">
            {CAREFUL.map((c) => {
              const active = Math.abs((ai.confidenceThreshold ?? 0.7) - c.value) < 0.05;
              return (
                <button key={c.value} type="button" disabled={!editable} onClick={() => save.mutate({ confidenceThreshold: c.value })} aria-pressed={active}
                  className={cn('w-full rounded-xl border-2 px-4 py-3 text-left transition disabled:cursor-not-allowed', active ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/20' : 'border-default hover:border-brand-300')}>
                  <span className="block text-sm font-medium">{c.label}</span><span className="text-xs text-muted">{c.sub}</span>
                </button>
              );
            })}
            <p className="text-xs text-muted">Refunds, complaints, legal and medical questions always go to a human.</p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Email signature" description="Used at the end of AI email replies." />
          <CardBody><TextSetting value={ai.signature ?? ''} placeholder={`Best regards,\n${org.data?.name ?? 'Your business'} team`} rows={3} disabled={!editable} onSave={(signature) => save.mutate({ signature })} saving={save.isPending} /></CardBody>
        </Card>

        <Card>
          <CardHeader title="What the AI knows" actions={can('knowledge:manage') && <Link href="/knowledge-base"><Button size="sm"><BookOpen className="h-4 w-4" /> Add knowledge</Button></Link>} />
          <CardBody className="space-y-2 text-sm">
            <p><Badge tone={readyDocs ? 'green' : 'yellow'}>{readyDocs} document{readyDocs === 1 ? '' : 's'} learned</Badge></p>
            <p className="text-muted">The more you teach, the more questions it answers on its own. Good things to add:</p>
            <ul className="list-disc space-y-0.5 pl-5 text-muted">
              <li>Frequently asked questions and their answers</li>
              <li>Products or services with prices</li>
              <li>Opening hours, location, delivery and payment options</li>
              <li>Return, refund and warranty policies</li>
            </ul>
          </CardBody>
        </Card>
      </div>

      <TryItBox />
    </RequirePermission>
  );
}
