'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Circle } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { ConfirmDialog, PageLoader } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { toast } from '@/stores/toast-store';
import type { Integration, IntegrationCatalogItem } from '@/types/api';
import { ConnectModal } from './_components/connect-modal';
import { IntegrationCard } from './_components/integration-card';
import { IntegrationLogs } from './_components/integration-logs';

/** Sections in the order a business sets things up. */
const SECTIONS: { category: IntegrationCatalogItem['category']; title: string; text: string }[] = [
  { category: 'messaging', title: 'WhatsApp', text: 'Receive and answer WhatsApp messages and send campaigns.' },
  { category: 'email', title: 'Send emails', text: 'Connect Gmail, cPanel or any other email, as many as you like. For thousands of emails a day, use Amazon SES or Resend.' },
  { category: 'inbox', title: 'Receive emails', text: 'Let the AI read and answer your support inbox.' },
  { category: 'ai', title: 'AI', text: 'Connect one or more: OpenAI, Google Gemini, Grok, Meta AI or another. Choose which one replies to customers on the AI Auto-Reply page.' },
  { category: 'social', title: 'Social media', text: 'Publish posts to your pages.' },
  { category: 'automation', title: 'Automation (optional)', text: 'Only if you also use n8n. The built-in automation works without it.' },
  { category: 'leads', title: 'Lead Finder (optional)', text: 'Paid keys for more business results. The free OpenStreetMap search works without them.' },
];

export default function IntegrationsPage() {
  const catalog = useQuery({ queryKey: ['integrations', 'catalog'], queryFn: () => api.get<IntegrationCatalogItem[]>('/integrations/catalog') });
  const list = useQuery({ queryKey: ['integrations', 'list'], queryFn: () => api.get<Integration[]>('/integrations') });
  const [connecting, setConnecting] = useState<{ def: IntegrationCatalogItem; existing?: Integration; preset?: string } | null>(null);
  const [disconnecting, setDisconnecting] = useState<Integration | null>(null);
  const test = useMutationToast((i: Integration) => api.post<{ ok: boolean; message: string }>(`/integrations/${i.provider}/test?accountKey=${encodeURIComponent(i.accountKey)}`), {
    invalidate: [['integrations']], onSuccess: (r) => (r.ok ? toast.success('Working', r.message) : toast.error('Not working', r.message)),
  });
  const disconnect = useMutationToast((i: Integration) => api.delete(`/integrations/${i.provider}?accountKey=${encodeURIComponent(i.accountKey)}`), { success: 'Disconnected', invalidate: [['integrations']], onSuccess: () => setDisconnecting(null) });
  if (catalog.isLoading || list.isLoading) return <PageLoader />;

  const accountsOf = (provider: string) => list.data?.filter((i) => i.provider === provider && i.status !== 'disconnected') ?? [];
  const sectionDone = (category: string) => catalog.data?.some((d) => d.category === category && accountsOf(d.provider).some((a) => a.status === 'connected'));

  return (
    <RequirePermission permission="integrations:manage">
      <PageHeader title="Connections" description="Connect your WhatsApp, email and AI once. Passwords and keys are encrypted and never shown again." />
      <div className="mb-8 flex flex-wrap gap-2">
        {SECTIONS.slice(0, 4).map((s) => (
          <a key={s.category} href={`#${s.category}`} className={cn('flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm', sectionDone(s.category) ? 'border-green-300 bg-green-50 text-green-800 dark:bg-green-950/30 dark:text-green-300' : 'border-default text-muted hover:text-default')}>
            {sectionDone(s.category) ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}{s.title}
          </a>
        ))}
      </div>

      <div className="space-y-10">
        {SECTIONS.map((s) => {
          const defs = catalog.data?.filter((d) => d.category === s.category) ?? [];
          if (!defs.length) return null;
          return (
            <section key={s.category} id={s.category} className="scroll-mt-20">
              <h2 className="text-lg font-semibold">{s.title}</h2>
              <p className="mb-4 text-sm text-muted">{s.text}</p>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {defs.map((def) => (
                  <IntegrationCard key={def.provider} def={def} accounts={accountsOf(def.provider)} testingId={test.isPending ? test.variables?.id : undefined}
                    onConnect={(preset) => setConnecting({ def, preset })} onEdit={(i) => setConnecting({ def, existing: i })} onTest={(i) => test.mutate(i)} onDisconnect={setDisconnecting} />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <details className="mt-10">
        <summary className="cursor-pointer text-sm text-muted hover:text-default">Connection history (for troubleshooting)</summary>
        <IntegrationLogs />
      </details>

      {connecting && <ConnectModal def={connecting.def} existing={connecting.existing} preset={connecting.preset} onClose={() => setConnecting(null)} />}
      <ConfirmDialog open={!!disconnecting} onClose={() => setDisconnecting(null)} onConfirm={() => disconnecting && disconnect.mutate(disconnecting)} danger
        title="Disconnect?" message="The saved login is deleted. Messages, campaigns and AI replies that use it stop until you connect again." loading={disconnect.isPending} />
    </RequirePermission>
  );
}
