import type { TemplateMessage } from '@/components/whatsapp/template-sender';

export type Channel = 'whatsapp' | 'email';
export type SendMode = Channel | 'both';

/** Inside the chosen files: everyone, only people not sent yet, or only people already sent. */
export type SentBefore = '' | 'no' | 'yes';
/** all contacts, Excel files, a tag, a saved group, people picked one by one, or the people an earlier send reached. */
export type Who = 'all' | 'file' | 'tag' | 'segment' | 'pick' | 'campaign';

/** A WhatsApp message: a template, or text written now (reaches people who wrote in the last 24 hours). */
export type WaContent = TemplateMessage | { type: 'text'; text: string; format?: 'rich' };

/** Groups of people from an earlier send, for "send another message". */
export const FOLLOW_UP_LABELS: Record<string, string> = {
  all: 'everyone it went to', delivered: 'people it reached', read: 'people who read it', not_read: 'people who have not read it', failed: 'people it could not reach',
};

export const EMAIL_PROVIDERS = ['smtp', 'resend', 'ses', 'gmail', 'microsoft'];

export const SPEEDS = [
  { key: 60, label: 'Normal', hint: '60 per minute' },
  { key: 300, label: 'Fast', hint: '300 per minute' },
  { key: 1000, label: 'Maximum', hint: '1,000 per minute' },
];

export const parseMode = (raw: string): SendMode => (raw === 'email' || raw === 'both' ? raw : 'whatsapp');
export const channelsOf = (mode: SendMode): Channel[] => (mode === 'both' ? ['whatsapp', 'email'] : [mode]);
export const channelLabel = (c: Channel) => (c === 'email' ? 'Email' : 'WhatsApp');

/** True when a datetime-local value is now or in the past. */
export const isPast = (value: string) => new Date(value).getTime() <= Date.now();
