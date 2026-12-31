'use client';
import { WrittenWhatsAppPreview } from '@/components/compose/previews';
import Link from 'next/link';
import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Ban, Pause, Pencil, Play, Rocket, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Badge, Button, Card, CardBody, CardHeader, ConfirmDialog, PageLoader, StatusBadge, ErrorState } from '@/components/ui';
import { StatCard } from '@/components/shared/stat-card';
import { RequirePermission } from '@/components/layout/require-permission';
import { EDITABLE_STATUSES } from '../_lib/campaign-utils';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { formatDateTime, formatNumber, formatPercent, titleCase } from '@/lib/utils';
import type { Campaign, CampaignStats } from '@/types/api';
import { EditModal } from './_components/edit-modal';
import { LaunchModal } from './_components/launch-modal';
import { Recipients } from './_components/recipients';
import { QuietHoursNotice } from './_components/quiet-hours-notice';
import { FollowUpMenu } from './_components/follow-up-menu';
import { DeleteSendsDialog } from '../_components/delete-sends-dialog';

export default function CampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = usePermission();
  const router = useRouter();
  const q = useQuery({ queryKey: ['campaign', id], queryFn: () => api.get<Campaign>(`/campaigns/${id}`), refetchInterval: (query) => (['running', 'scheduled'].includes(query.state.data?.status ?? '') ? 5000 : false) });
  const running = ['running', 'scheduled', 'paused', 'completed', 'cancelled'].includes(q.data?.status ?? '');
  const stats = useQuery({ queryKey: ['campaign-stats', id], queryFn: () => api.get<CampaignStats>(`/campaigns/${id}/stats`), enabled: running, refetchInterval: q.data?.status === 'running' ? 5000 : false });
  const [editing, setEditing] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [confirm, setConfirm] = useState<'cancel' | 'delete' | null>(null);
  const inv = [['campaign', id], ['campaigns'], ['campaign-stats', id]];
  const act = useMutationToast((a: 'pause' | 'resume' | 'cancel') => api.post(`/campaigns/${id}/${a}`), { success: 'Campaign updated', invalidate: inv, onSuccess: () => setConfirm(null) });
  const del = useMutationToast((withMessages: boolean) => api.delete(`/campaigns/${id}?withMessages=${withMessages}`), { success: 'Send deleted', invalidate: [['campaigns'], ['message-history']], onSuccess: () => router.push('/campaigns') });

  if (q.isLoading) return <PageLoader />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const c = q.data;
  const s = stats.data ?? c.stats;
  const editable = EDITABLE_STATUSES.includes(c.status);

  return (
    <RequirePermission permission="campaigns:read">
      <PageHeader
        title={c.name}
        description={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={c.status} /><Badge tone={c.channel === 'whatsapp' ? 'green' : 'blue'}>{c.channel === 'whatsapp' ? 'WhatsApp' : 'Email'}</Badge><span>{titleCase(c.purpose)}</span>{c.createdBy && <span>· by {c.createdBy.fullName}</span>}{c.approvedBy && <span>· approved by {c.approvedBy.fullName}</span>}</span>}
        actions={<div className="flex flex-wrap gap-2">
          {editable && can('campaigns:write') && <Button variant="outline" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Edit</Button>}
          {editable && can('campaigns:send') && <Button onClick={() => setLaunching(true)}><Rocket className="h-4 w-4" /> Launch</Button>}
          {['scheduled', 'running'].includes(c.status) && can('campaigns:send') && <Button variant="outline" onClick={() => act.mutate('pause')} loading={act.isPending}><Pause className="h-4 w-4" /> Pause</Button>}
          {c.status === 'paused' && can('campaigns:send') && <Button onClick={() => act.mutate('resume')} loading={act.isPending}><Play className="h-4 w-4" /> Resume</Button>}
          {['pending_approval', 'scheduled', 'running', 'paused'].includes(c.status) && can('campaigns:send') && <Button variant="danger" onClick={() => setConfirm('cancel')}><Ban className="h-4 w-4" /> Cancel</Button>}
          {can('campaigns:write') && <Button variant="ghost" onClick={() => setConfirm('delete')} aria-label="Delete"><Trash2 className="h-4 w-4" /></Button>}
        </div>}
      />
      {['running', 'paused', 'completed', 'cancelled'].includes(c.status) && can('campaigns:write') && (
        <Card className="mb-6"><CardBody className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>Follow up with the people from this send.</span><FollowUpMenu c={c} /></CardBody></Card>
      )}
      {c.status === 'pending_approval' && <Card className="mb-6 border-amber-300"><CardBody className="text-sm">Waiting for approval. <Link className="text-brand-600 underline" href={`/approvals?id=${c.approvalId}`}>Open approval request</Link></CardBody></Card>}
      {c.status === 'scheduled' && c.deferredUntil && <QuietHoursNotice c={c} />}
      {c.status === 'failed' && c.lastError && <Card className="mb-6 border-red-300"><CardBody className="text-sm text-red-700">Campaign failed: {c.lastError}</CardBody></Card>}
      {c.status === 'paused' && c.autoPaused?.reason && <Card className="mb-6 border-amber-300"><CardBody className="text-sm text-amber-800 dark:text-amber-300"><b>Paused automatically to protect your sender reputation.</b> {c.autoPaused.reason} Nothing more is sent until you press Resume.</CardBody></Card>}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-6">
        <StatCard label="Audience (reachable)" value={c.audienceSize ?? 0} />
        <StatCard label="Sent" value={s?.sent ?? 0} hint={s?.queued ? `${formatNumber(s.queued)} queued` : undefined} />
        <StatCard label="Delivered" value={s?.delivered ?? 0} hint={s?.sent ? formatPercent(s.delivered / s.sent) : undefined} />
        <StatCard label={c.channel === 'email' ? 'Opened (est.)' : 'Read'} value={s?.read ?? 0} hint={s?.delivered ? formatPercent(s.read / s.delivered) : undefined} />
        <StatCard label="Failed" value={s?.failed ?? 0} hint={s?.returned ? `${formatNumber(s.returned)} came back (address does not work)` : undefined} />
        <StatCard label="Blocked by policy" value={s?.blocked ?? 0} hint={s?.badEmail ? `${formatNumber(s.badEmail)} with an address that does not work` : 'no consent, cap, opted out'} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1"><CardHeader title="Details" /><CardBody className="space-y-2 text-sm">
          <p><span className="text-muted">Audience:</span> {c.audience.type === 'segment' ? 'Saved segment' : c.audience.type === 'rules' ? `${c.audience.rules.conditions.length} rule(s)` : c.audience.type === 'all' ? 'All contacts' : c.audience.type === 'file' ? `${c.audience.importIds.length} Excel/CSV file(s)${c.audience.sentBefore === 'no' ? ', only people not sent yet' : c.audience.sentBefore === 'yes' ? ', only people already sent' : ''}` : `${c.audience.customerIds.length} customer(s)`}</p>
          <p><span className="text-muted">Schedule:</span> {c.scheduledAt ? formatDateTime(c.scheduledAt) : 'Immediately on launch/approval'}</p>
          <p><span className="text-muted">Throttle:</span> {c.throttlePerMinute}/min · quiet hours {c.respectQuietHours ? 'respected' : 'ignored'}</p>
          {c.launchedAt && <p><span className="text-muted">Started:</span> {formatDateTime(c.launchedAt)}</p>}
          {c.completedAt && <p><span className="text-muted">Completed:</span> {formatDateTime(c.completedAt)}</p>}
          {c.channel === 'email' && <p><span className="text-muted">Subject:</span> {c.content.email?.subject}</p>}
          {c.channel === 'whatsapp' && (c.content.whatsapp as { template?: { name: string } })?.template && <p><span className="text-muted">Template:</span> {(c.content.whatsapp as { template: { name: string } }).template.name}</p>}
          {c.channel === 'whatsapp' && (c.content.whatsapp as { type?: string })?.type === 'text' && <p><span className="text-muted">Message:</span> written now (reaches people who messaged in the last 24 hours)</p>}
        </CardBody></Card>
        <div className="lg:col-span-2">{running ? <Recipients id={id} /> : c.channel === 'email' ? <Card><CardHeader title="Preview" /><CardBody><iframe title="Preview" sandbox="" className="h-96 w-full rounded border border-default bg-white" srcDoc={c.content.email?.html} /></CardBody></Card>
          : (c.content.whatsapp as { type?: string; text?: string })?.type === 'text' && <Card><CardHeader title="Preview" /><CardBody><WrittenWhatsAppPreview text={(c.content.whatsapp as { text: string }).text} /></CardBody></Card>}</div>
      </div>

      {editing && <EditModal c={c} onClose={() => setEditing(false)} />}
      {launching && <LaunchModal c={c} onClose={() => setLaunching(false)} />}
      <ConfirmDialog open={confirm === 'cancel'} onClose={() => setConfirm(null)} onConfirm={() => act.mutate('cancel')} danger title="Cancel campaign?" message="Messages that have not been sent yet are cancelled. Messages already sent cannot be recalled." loading={act.isPending} />
      <DeleteSendsDialog open={confirm === 'delete'} onClose={() => setConfirm(null)} onConfirm={(w) => del.mutate(w)} what="this send" loading={del.isPending} />
    </RequirePermission>
  );
}
