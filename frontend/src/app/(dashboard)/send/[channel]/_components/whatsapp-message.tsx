'use client';
import Link from 'next/link';
import { CheckCircle2, Info, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui';
import { TemplateSender, type TemplateMessage } from '@/components/whatsapp/template-sender';
import type { WaTemplate } from '@/types/api';
import { SendStep } from './send-step';

interface Props { n: number; wa: TemplateMessage | null; onPick: (m: TemplateMessage, t: WaTemplate) => void; onClear: () => void }

/** WhatsApp message: an approved template (Meta's rule for messaging many people). */
export function WhatsAppMessage({ n, wa, onPick, onClear }: Props) {
  return (
    <SendStep n={n} title="Your WhatsApp message" icon={<MessageCircle className="h-5 w-5" />}>
      <p className="flex gap-2 rounded-lg bg-surface-2 p-3 text-sm text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>WhatsApp only allows messages to many people with a template Meta has approved. <Link href="/whatsapp" className="text-brand-600 underline">Create or sync templates</Link>.</span>
      </p>
      {wa ? (
        <div className="flex items-center justify-between rounded-lg border border-default p-3 text-sm">
          <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-green-600" /> Template <b>{wa.template.name}</b> ({wa.template.language})</span>
          <Button size="sm" variant="ghost" onClick={onClear}>Change</Button>
        </div>
      ) : <TemplateSender submitLabel="Use this template" onSend={onPick} />}
    </SendStep>
  );
}
