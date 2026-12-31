'use client';
import Link from 'next/link';
import { use, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueries, useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/page-header';
import { Button, ConfirmDialog, NotConfiguredBanner } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatNumber } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import type { Campaign, CampaignAudience, Integration } from '@/types/api';
import { EMAIL_PROVIDERS, channelLabel, channelsOf, isPast, parseMode, type Channel, type SentBefore, type WaContent, type Who } from './_lib/send-utils';
import { emailContent, emailHasBody, emptyEmail, type EmailDraft } from '@/components/compose/compose-api';
import { ChannelTabs } from './_components/channel-tabs';
import { AudienceStep } from './_components/audience-step';
import { WhatsAppMessage, type WaMode } from './_components/whatsapp-message';
import { RecipientsPreview } from './_components/recipients-preview';
import { WindowHelp } from './_components/window-help';
import { WhatsAppHealthBanner } from './_components/whatsapp-health-banner';
import type { WaTemplate } from '@/types/api';
import { EmailMessage } from './_components/email-message';
import type { EmailSender } from '@/components/email/sender/sender-picker';
import { TimingStep } from './_components/timing-step';
import { SendSummary, countFor, type ChannelEstimate } from './_components/send-summary';
import { InboxCheck } from '@/components/email/deliverability';
import { SkipRiskyBox } from './_components/skip-risky-box';
import { TestSendBox } from './_components/test-send-box';
import { OptInBox } from './_components/opt-in-box';

/** One simple screen to send WhatsApp, email, or both to many contacts. Creates and launches real campaigns. */
export default function SendPage({ params }: { params: Promise<{ channel: string }> }) {
  const mode = parseMode(use(params).channel);
  const channels = channelsOf(mode);
  const router = useRouter();
  const can = usePermission();
  // "Send another message" from an earlier send: /send/whatsapp?campaign=<id>&group=read
  const search = useSearchParams();
  const fromCampaign = search.get('campaign');
  // Opened from one Excel file in Contacts: /send/whatsapp?file=<id>
  const fromFile = search.get('file');
  const followQ = useQuery({
    queryKey: ['follow-up', fromCampaign, search.get('group')], enabled: !!fromCampaign,
    queryFn: () => api.get<{ campaign: { name: string }; group: string; customerIds: string[]; total: number }>(`/campaigns/${fromCampaign}/follow-up?group=${search.get('group') ?? 'all'}`),
  });
  const [who, setWho] = useState<Who>(fromCampaign ? 'campaign' : fromFile ? 'file' : 'all');
  const [fileIds, setFileIds] = useState<string[]>(fromFile ? [fromFile] : []);
  const [sentBefore, setSentBefore] = useState<SentBefore>('');
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [waMode, setWaMode] = useState<WaMode>('template');
  const [tag, setTag] = useState('');
  const [segmentId, setSegmentId] = useState('');
  const [purpose, setPurpose] = useState<'marketing' | 'service'>('marketing');
  const [email, setEmail] = useState<EmailDraft>(() => emptyEmail());
  const [sender, setSender] = useState<EmailSender>(null);
  // The exact HTML and text the email is sent as (from the live preview), for the inbox check.
  const [rendered, setRendered] = useState({ html: '', text: '' });
  const [wa, setWa] = useState<WaContent | null>(null);
  const [waMarketing, setWaMarketing] = useState(false);
  const [waInstant, setWaInstant] = useState(false);
  const [waTemplate, setWaTemplate] = useState<WaTemplate | null>(null);
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [at, setAt] = useState('');
  const [speed, setSpeed] = useState(60);
  const [skipRisky, setSkipRisky] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const integrations = useQuery({ queryKey: ['integrations', 'list'], queryFn: () => api.get<Integration[]>('/integrations'), enabled: can('integrations:manage'), retry: false });
  const connected = integrations.data?.filter((i) => i.status === 'connected') ?? [];
  const missing = channels.filter((c) => (c === 'whatsapp' ? !connected.some((i) => i.provider === 'whatsapp') : !connected.some((i) => EMAIL_PROVIDERS.includes(i.provider))));

  const followIds = followQ.data?.customerIds;
  const audience: CampaignAudience | null = useMemo(() => {
    if (who === 'all') return { type: 'all' };
    if (who === 'file') return fileIds.length ? { type: 'file', importIds: fileIds, ...(sentBefore ? { sentBefore } : {}) } : null;
    if (who === 'tag') return tag.trim() ? { type: 'rules', rules: { match: 'all', conditions: [{ field: 'tags', operator: 'in', value: [tag.trim()] }] } } : null;
    if (who === 'pick') { const ids = Object.keys(picked); return ids.length ? { type: 'customers', customerIds: ids } : null; }
    if (who === 'campaign') return followIds?.length ? { type: 'customers', customerIds: followIds } : null;
    return segmentId ? { type: 'segment', segmentId } : null;
  }, [who, tag, segmentId, picked, followIds, fileIds, sentBefore]);
  // WhatsApp ignores it, so one choice serves both channels.
  const sendTo: CampaignAudience | null = useMemo(() => (audience && skipRisky ? { ...audience, skipRisky } : audience), [audience, skipRisky]);
  // Written messages and instant templates only reach people who wrote in the last 24 hours.
  const needsWindow = wa?.type === 'text' || waInstant;
  const [debounced, setDebounced] = useState(sendTo);
  useEffect(() => { const t = setTimeout(() => setDebounced(sendTo), 400); return () => clearTimeout(t); }, [sendTo]);
  const estimateQs = useQueries({
    queries: channels.map((c) => ({
      queryKey: ['campaign-estimate', c, debounced], enabled: !!debounced, retry: false,
      queryFn: () => api.post<ChannelEstimate>('/campaigns/estimate', { channel: c, audience: debounced }),
    })),
  });
  const estimates: Partial<Record<Channel, ChannelEstimate | undefined>> = Object.fromEntries(channels.map((c, i) => [c, estimateQs[i]?.data]));

  const contentOk: Record<Channel, boolean> = {
    whatsapp: wa?.type === 'text' ? wa.text.trim().length > 0 : !!wa,
    email: !!email.subject.trim() && emailHasBody(email),
  };
  // Written emails are made into the designed HTML on the server, exactly like the preview.
  const payloads = {
    whatsapp: wa ? { whatsapp: wa } : null,
    email: contentOk.email ? { email: { ...emailContent(email), purpose, ...(sender ?? {}) } } : null,
  };
  const countOf = (c: Channel) => countFor(estimates[c], purpose, c === 'whatsapp' && needsWindow);
  const recipients = Math.max(0, ...channels.map(countOf));

  const send = useMutationToast(async () => {
    if (when === 'later' && isPast(at)) throw new Error('Please choose a time in the future.');
    const results: { campaign: Campaign; approvalRequired: boolean; draftOnly: boolean }[] = [];
    for (const c of channels) {
      if (countOf(c) === 0) continue; // nobody to reach on this channel
      const name = c === 'email' ? email.subject.trim().slice(0, 120) : wa?.type === 'template' ? `WhatsApp: ${wa.template.name}` : `WhatsApp: ${(wa?.type === 'text' ? wa.text : '').trim().slice(0, 40)}`;
      const created = await api.post<Campaign>('/campaigns', {
        name: `${name} (${new Date().toLocaleDateString()})`, channel: c, audience: sendTo, purpose, throttlePerMinute: speed, respectQuietHours: true,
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
      {channels.includes('whatsapp') && <WhatsAppHealthBanner />}
      {integrations.data && missing.length > 0 && (
        <div className="mb-4"><NotConfiguredBanner title={`${missing.map(channelLabel).join(' and ')} not connected yet`} action={<Link href="/integrations"><Button size="sm">Connect now</Button></Link>}>
          {missing.includes('whatsapp') && 'Connect your WhatsApp Business number (3 details from Meta). '}
          {missing.includes('email') && 'Connect an email sender: Gmail, cPanel or any mailbox for a few hundred a day, Resend or Amazon SES for thousands.'}
        </NotConfiguredBanner></div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <AudienceStep who={who} setWho={setWho} fileIds={fileIds} setFileIds={setFileIds} sentBefore={sentBefore} setSentBefore={setSentBefore} tag={tag} setTag={setTag} segmentId={segmentId} setSegmentId={setSegmentId} purpose={purpose} setPurpose={setPurpose} lockMarketing={channels.includes('whatsapp') && waMarketing}
            picked={picked} setPicked={setPicked} followUp={followQ.data ? { name: followQ.data.campaign.name, group: followQ.data.group, total: followQ.data.total } : null} />
          {channels.includes('whatsapp') && (
            <WhatsAppMessage n={2} wa={wa} mode={waMode}
              setMode={(m) => { setWaMode(m); setWa(null); setWaTemplate(null); setWaInstant(false); setWaMarketing(false); }}
              onWrite={(text) => setWa({ type: 'text', text, format: 'rich' })}
              onClear={() => { setWa(null); setWaTemplate(null); setWaInstant(false); setWaMarketing(false); }} onPick={(m, t) => { setWa(m); setWaTemplate(t); setWaInstant(t.source === 'instant'); setWaMarketing(t.category === 'MARKETING'); if (t.category === 'MARKETING') setPurpose('marketing'); }} />
          )}
          {channels.includes('email') && <EmailMessage n={channels.includes('whatsapp') ? 3 : 2} email={email} setEmail={setEmail} sender={sender} setSender={setSender} purpose={purpose} onRendered={setRendered} />}
          {sendTo && <RecipientsPreview channel={channels[0]!} audience={sendTo} purpose={purpose} needsWindow={channels[0] === 'whatsapp' && needsWindow} />}
          <TimingStep n={channels.length + 2} channels={channels} recipients={recipients} when={when} setWhen={setWhen} at={at} setAt={setAt} speed={speed} setSpeed={setSpeed} />
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <SendSummary
            channels={channels} purpose={purpose} estimates={estimates} loading={estimateQs.some((q) => q.isFetching)}
            audienceOk={!!audience} contentOk={contentOk} whenOk={when === 'now' || !!at} when={when}
            canSend={can('campaigns:send')} onSend={() => setConfirm(true)} instantWa={needsWindow}
          />
          {audience && !!estimates.email?.riskyEmail && <SkipRiskyBox count={estimates.email.riskyEmail} on={skipRisky} setOn={setSkipRisky} />}
          {channels.includes('whatsapp') && needsWindow && !!wa && estimates.whatsapp && countOf('whatsapp') === 0 && countFor(estimates.whatsapp, purpose) > 0 && (
            <WindowHelp reachableWithApproved={countFor(estimates.whatsapp, purpose)} instantTemplate={waInstant ? waTemplate : null}
              onUseTemplate={() => { setWaMode('template'); setWa(null); setWaTemplate(null); setWaInstant(false); setWaMarketing(false); }} />
          )}
          {purpose === 'marketing' && audience && can('customers:write') && channels.map((c) => {
            const e = estimates[c];
            const skipped = e ? e.reachable - e.optedIn : 0;
            return skipped > 0 ? <OptInBox key={c} channel={c} audience={audience} skipped={skipped} /> : null;
          })}
          {channels.includes('email') && <InboxCheck subject={email.subject} html={rendered.html} text={rendered.text} purpose={purpose} audience={countFor(estimates.email, purpose)} sender={sender} />}
          <TestSendBox channels={channels} payloads={payloads} />
        </div>
      </div>

      <ConfirmDialog
        open={confirm} onClose={() => setConfirm(false)} onConfirm={() => send.mutate(undefined)} loading={send.isPending}
        title={when === 'later' ? 'Schedule this?' : 'Send now?'}
        message={`${channels.map((c) => `${formatNumber(countOf(c))} by ${channelLabel(c)}`).join(' and ')}${when === 'later' && at ? `, on ${new Date(at).toLocaleString()}` : ''}. ${when === 'later' ? 'It goes out at that time' : 'It goes out straight away'}, with no approval needed (unless an admin turned approval on in Settings → Policies).`}
        confirmLabel={when === 'later' ? 'Schedule' : 'Send'}
      />
    </RequirePermission>
  );
}
