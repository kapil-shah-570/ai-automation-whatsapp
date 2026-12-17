export type Channel = 'whatsapp' | 'email';
export type SendMode = Channel | 'both';
export type Who = 'all' | 'tag' | 'segment';

export const EMAIL_PROVIDERS = ['smtp', 'resend', 'ses', 'gmail'];

export const SPEEDS = [
  { key: 60, label: 'Normal', hint: '60 per minute' },
  { key: 300, label: 'Fast', hint: '300 per minute' },
  { key: 1000, label: 'Maximum', hint: '1,000 per minute' },
];

export const DEFAULT_BODY = 'Hi {{customer.firstName|there}},\n\n';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Plain text (blank line = new paragraph) to simple email HTML. */
export const textToHtml = (t: string) => t.trim().split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('\n');

export const parseMode = (raw: string): SendMode => (raw === 'email' || raw === 'both' ? raw : 'whatsapp');
export const channelsOf = (mode: SendMode): Channel[] => (mode === 'both' ? ['whatsapp', 'email'] : [mode]);
export const channelLabel = (c: Channel) => (c === 'email' ? 'Email' : 'WhatsApp');

/** True when a datetime-local value is now or in the past. */
export const isPast = (value: string) => new Date(value).getTime() <= Date.now();
