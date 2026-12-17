'use client';
import Link from 'next/link';
import { Bot } from 'lucide-react';
import { Card, CardBody, CardHeader, Switch } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';

/** The two most-used automations: AI answers on WhatsApp and email. */
export function AiReplyCard({ whatsapp, email, editable }: { whatsapp: boolean; email: boolean; editable: boolean }) {
  const save = useMutationToast((ai: Record<string, boolean>) => api.patch('/organizations/current', { settings: { ai } }), {
    success: 'Saved', invalidate: [['simple-automations'], ['org-current'], ['messaging-setup']],
  });
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><Bot className="h-5 w-5 text-purple-600" /> AI answers customers</span>} description={<>The AI replies like a helpful staff member, using what you taught it. Hard questions go to your Inbox. <Link href="/ai-setup" className="text-brand-600 underline">More AI settings</Link></>} />
      <CardBody className="space-y-4">
        <Switch checked={whatsapp} disabled={!editable || save.isPending} onChange={(v) => save.mutate({ autoReplyEnabled: v })} label="Reply to WhatsApp messages" description="Answers within seconds, inside WhatsApp's 24-hour window after the customer writes." />
        <Switch checked={email} disabled={!editable || save.isPending} onChange={(v) => save.mutate({ emailAutoReplyEnabled: v })} label="Reply to emails" description="Answers emails sent to your support inbox (connect it under Connections → Receive emails)." />
      </CardBody>
    </Card>
  );
}
