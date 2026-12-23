'use client';
import { Mail } from 'lucide-react';
import { EmailComposer } from '@/components/compose/email-composer';
import type { EmailDraft } from '@/components/compose/compose-api';
import { SenderPicker, type EmailSender } from '@/components/email/sender/sender-picker';
import { SendStep } from './send-step';

interface Props {
  n: number; email: EmailDraft; setEmail: (d: EmailDraft) => void; purpose: 'marketing' | 'service';
  sender: EmailSender; setSender: (s: EmailSender) => void;
  onRendered: (r: { html: string; text: string }) => void;
}

/** Email message: start from a design or template, write with formatting, and see the live preview. */
export function EmailMessage({ n, email, setEmail, sender, setSender, purpose, onRendered }: Props) {
  return (
    <SendStep n={n} title="Your email" icon={<Mail className="h-5 w-5" />}>
      <SenderPicker value={sender} onChange={setSender} />
      <EmailComposer value={email} onChange={setEmail} purpose={purpose} onRendered={onRendered} startFrom="designs+templates" />
      <p className="text-xs text-muted">{purpose === 'marketing' ? 'An Unsubscribe link is added automatically to promotions.' : 'Service emails are sent without an Unsubscribe link.'}</p>
    </SendStep>
  );
}
