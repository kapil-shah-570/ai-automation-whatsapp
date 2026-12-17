'use client';
import Link from 'next/link';
import { use, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueries, useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/page-header';
import { Button, ConfirmDialog, NotConfiguredBanner } from '@/components/ui';
import { RequirePermission } from '@/components/layout/auth-guard';
import type { TemplateMessage } from '@/components/whatsapp/template-sender';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatNumber } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import type { Campaign, CampaignAudience, Integration } from '@/types/api';
import { DEFAULT_BODY, EMAIL_PROVIDERS, channelLabel, channelsOf, isPast, parseMode, textToHtml, type Channel, type Who } from './_lib/send-utils';
import { ChannelTabs } from './_components/channel-tabs';
import { AudienceStep } from './_components/audience-step';
import { WhatsAppMessage } from './_components/whatsapp-message';
import { EmailMessage } from './_components/email-message';
import { TimingStep } from './_components/timing-step';
import { SendSummary, countFor, type ChannelEstimate } from './_components/send-summary';
import { InboxCheck } from '@/components/email/deliverability';
import { TestSendBox } from './_components/test-send-box';

/** One simple screen to send WhatsApp, email, or both to many contacts. Creates and launches real campaigns. */
export default function SendPage({ params }: { params: Promise<{ channel: string }> }) {
  const mode = parseMode(use(params).channel);
  const channels = channelsOf(mode);
  const router = useRouter();
  const can = usePermission();
  const [who, setWho] = useState<Who>('all');
  const [tag, setTag] = useState('');
  const [segmentId, setSegmentId] = useState('');
  const [purpose, setPurpose] = useState<'marketing' | 'service'>('marketing');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState(DEFAULT_BODY);
  const [wa, setWa] = useState<TemplateMessage | null>(null);
  const [waMarketing, setWaMarketing] = useState(false);
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [at, setAt] = useState('');
  const [speed, setSpeed] = useState(60);
  const [confirm, setConfirm] = useState(false);

  const integrations = useQuery({ queryKey: ['integrations', 'list'], queryFn: () => api.get<Integration[]>('/integrations'), enabled: can('integrations:manage'), retry: false });
  const connected = integrations.data?.filter((i) => i.status === 'connected') ?? [];
  const missing = channels.filter((c) => (c === 'whatsapp' ? !connected.some((i) => i.provider === 'whatsapp') : !connected.some((i) => EMAIL_PROVIDERS.includes(i.provider))));

  const audience: CampaignAudience | null = useMemo(() => (
    who === 'all' ? { type: 'all' }
      : who === 'tag' ? (tag.trim() ? { type: 'rules', rules: { match: 'all', conditions: [{ field: 'tags', operator: 'in', value: [tag.trim()] }] } } : null)
        : segmentId ? { type: 'segment', segmentId } : null
  ), [who, tag, segmentId]);
  const [debounced, setDebounced] = useState(audience);
  useEffect(() => { const t = setTimeout(() => setDebounced(audience), 400); return () => clearTimeout(t); }, [audience]);
  const estimateQs = useQueries({
    queries: channels.map((c) => ({
      queryKey: ['campaign-estimate', c, debounced], enabled: !!debounced, retry: false,
      queryFn: () => api.post<ChannelEstimate>('/campaigns/estimate', { channel: c, audience: debounced }),
    })),
  });
  const estimates: Partial<Record<Channel, ChannelEstimate | undefined>> = Object.fromEntries(channels.map((c, i) => [c, estimateQs[i]?.data]));

  const emailHtml = textToHtml(body);
  const contentOk: Record<Channel, boolean> = {
    whatsapp: !!wa,
    email: !!subject.trim() && body.replace(DEFAULT_BODY.trim(), '').trim().length > 0,
  };
  const payloads = {
    whatsapp: wa ? { whatsapp: wa } : null,
    email: contentOk.email ? { email: { subject: subject.trim(), html: emailHtml, text: body.trim() } } : null,
  };
  const recipients = Math.max(0, ...channels.map((c) => countFor(estimates[c], purpose)));

  const send = useMutationToast(async () => {
    if (when === 'later' && isPast(at)) throw new Error('Please choose a time in the future.');
    const results: { campaign: Campaign; approvalRequired: boolean; draftOnly: boolean }[] = [];
    for (const c of channels) {
      if (countFor(estimates[c], purpose) === 0) continue; // nobody to reach on this channel
      const name = c === 'email' ? subject.trim().slice(0, 120) : `WhatsApp: ${wa?.template.name}`;
      const created = await api.post<Campaign>('/campaigns', {
        name: `${name} (${new Date().toLocaleDateString()})`, channel: c, audience, purpose, throttlePerMinute: speed, respectQuietHours: true,
        content: c === 'email' ? payloads.email : payloads.whatsapp,
      });
      if (!can('campaigns:send')) { results.push({ campaign: created, approvalRequired: false, draftOnly: true }); continue; }
      const r = await api.post<{ campaign: Campaign; approvalRequired: boolean }>(`/campaigns/${created._id}/launch`, when === 'later' ? { scheduledAt: new Date(at).toISOString() } : {});
      results.push({ ...r, draftOnly: false });
    }
    if (!results.length) throw new Error('Nobody in this selection can receive it.');
    return results;
  }, {
    invalidate: [['campaigns'], ['message-history']],
    onSuccess: (rs) => {
      setConfirm(false);
      const first = rs[0]!;
      if (first.draftOnly) toast.success('Saved as a draft', 'Your role cannot send. A manager can review and send it.');
      else if (first.approvalRequired) toast.success('Sent for approval', 'It will go out as soon as a manager approves it.');
      else toast.success(when === 'later' ? 'Scheduled' : 'Sending started', rs.length > 1 ? 'WhatsApp and email are both on their way.' : 'Follow the progress live on the next screen.');
      router.push(rs.length > 1 ? '/campaigns' : `/campaigns/${first.campaign._id}`);
    },
  });

  return (
    <RequirePermission permission="campaigns:write">
      <PageHeader
        title={mode === 'both' ? 'Send WhatsApp + email' : mode === 'email' ? 'Send an email' : 'Send a WhatsApp message'}
        description="Choose who gets it, write the message, send a test to yourself, then press send. People who unsubscribed are skipped automatically."
      />
      <ChannelTabs mode={mode} />
      {integrations.data && missing.length > 0 && (
        <div className="mb-4"><NotConfiguredBanner title={`${missing.map(channelLabel).join(' and ')} not connected yet`} action={<Link href="/integrations"><Button size="sm">Connect now</Button></Link>}>
          {missing.includes('whatsapp') && 'Connect your WhatsApp Business number (3 details from Meta). '}
          {missing.includes('email') && 'Connect an email sender: Gmail for a few hundred a day, Resend or Amazon SES for thousands.'}
        </NotConfiguredBanner></div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <AudienceStep who={who} setWho={setWho} tag={tag} setTag={setTag} segmentId={segmentId} setSegmentId={setSegmentId} purpose={purpose} setPurpose={setPurpose} lockMarketing={channels.includes('whatsapp') && waMarketing} />
          {channels.includes('whatsapp') && (
            <WhatsAppMessage n={2} wa={wa} onClear={() => setWa(null)} onPick={(m, t) => { setWa(m); setWaMarketing(t.category === 'MARKETING'); if (t.category === 'MARKETING') setPurpose('marketing'); }} />
          )}
          {channels.includes('email') && <EmailMessage n={channels.includes('whatsapp') ? 3 : 2} subject={subject} setSubject={setSubject} body={body} setBody={setBody} />}
          <TimingStep n={channels.length + 2} channels={channels} recipients={recipients} when={when} setWhen={setWhen} at={at} setAt={setAt} speed={speed} setSpeed={setSpeed} />
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <SendSummary
            channels={channels} purpose={purpose} estimates={estimates} loading={estimateQs.some((q) => q.isFetching)}
            audienceOk={!!audience} contentOk={contentOk} whenOk={when === 'now' || !!at} when={when}
            canSend={can('campaigns:send')} onSend={() => setConfirm(true)}
          />
          {channels.includes('email') && <InboxCheck subject={subject} html={emailHtml} text={body} purpose={purpose} audience={countFor(estimates.email, purpose)} />}
          <TestSendBox channels={channels} payloads={payloads} />
        </div>
      </div>

      <ConfirmDialog
        open={confirm} onClose={() => setConfirm(false)} onConfirm={() => send.mutate(undefined)} loading={send.isPending}
        title={when === 'later' ? 'Schedule this?' : 'Send now?'}
        message={`${channels.map((c) => `${formatNumber(countFor(estimates[c], purpose))} by ${channelLabel(c)}`).join(' and ')}${when === 'later' && at ? `, on ${new Date(at).toLocaleString()}` : ''}. If your organization requires approval, a manager approves it first.`}
        confirmLabel={when === 'later' ? 'Schedule' : 'Send'}
      />
    </RequirePermission>
  );
}
