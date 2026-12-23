'use client';
import Link from 'next/link';
import { CheckCircle2, Info, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui';
import { TemplateSender, type TemplateMessage } from '@/components/whatsapp/template-sender';
import type { WaTemplate } from '@/types/api';
import type { WaContent } from '../_lib/send-utils';
import { ChoiceCard } from './choice-card';
import { SendStep } from './send-step';
import { WhatsAppWriter } from './whatsapp-writer';

export type WaMode = 'template' | 'write';

interface Props {
  n: number; mode: WaMode; setMode: (m: WaMode) => void;
  wa: WaContent | null; onPick: (m: TemplateMessage, t: WaTemplate) => void; onClear: () => void; onWrite: (text: string) => void;
}

/** WhatsApp message: a template (reaches everyone when approved by WhatsApp), or a message written now. */
export function WhatsAppMessage({ n, mode, setMode, wa, onPick, onClear, onWrite }: Props) {
  return (
    <SendStep n={n} title="Your WhatsApp message" icon={<MessageCircle className="h-5 w-5" />}>
      <div className="grid gap-2 sm:grid-cols-2">
        <ChoiceCard active={mode === 'template'} onClick={() => setMode('template')} sub="Approved by WhatsApp: reaches everyone, any time. Needed for people who have not written to you lately.">Use a template</ChoiceCard>
        <ChoiceCard active={mode === 'write'} onClick={() => setMode('write')} sub="Type it now, no template or approval. WhatsApp delivers it to people who messaged you in the last 24 hours.">Write a message</ChoiceCard>
      </div>
      {mode === 'write' ? <WhatsAppWriter text={wa?.type === 'text' ? wa.text : ''} onChange={onWrite} /> : (
        <>
          <p className="flex gap-2 rounded-lg bg-surface-2 p-3 text-sm text-muted">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Pick a template and it goes straight to each person&apos;s WhatsApp. An “Updates” template can be sent as a service update; a “Marketing” one only as a promotion. Instant templates (no approval) reach people who messaged you in the last 24 hours. <Link href="/whatsapp" className="text-brand-600 underline">Create templates</Link>.</span>
          </p>
          {wa?.type === 'template' ? (
            <div className="flex items-center justify-between rounded-lg border border-default p-3 text-sm">
              <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-green-600" /> Template <b>{wa.template.name}</b> ({wa.template.language})</span>
              <Button size="sm" variant="ghost" onClick={onClear}>Change</Button>
            </div>
          ) : <TemplateSender submitLabel="Use this template" onSend={onPick} />}
        </>
      )}
    </SendStep>
  );
}
