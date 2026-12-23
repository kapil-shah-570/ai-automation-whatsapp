import { registerProvider } from '../../integrations/provider-registry';
import type { Sender } from './shared/email-provider';
import { smtpProvider, smtpSend } from './smtp';
import { resendProvider, resendSend } from './resend';
import { sesProvider, sesSend } from './ses';
import { gmailProvider, gmailSend } from './gmail';

/**
 * All email sending providers. Each provider lives in its own folder (smtp/, resend/, ses/, gmail/, mailbox/)
 * with its sender (how an email is sent) and its provider definition (connect form, setup steps, "Save & test").
 * Code elsewhere keeps importing from this file.
 */
export * from './shared/email-provider';
export { sendViaSmtp } from './smtp';
export { gmailAccessToken } from './gmail';

export const EMAIL_SENDERS: Record<string, Sender> = { smtp: smtpSend, resend: resendSend, ses: sesSend, gmail: gmailSend };
export const EMAIL_PROVIDERS = Object.keys(EMAIL_SENDERS) as ('smtp' | 'resend' | 'ses' | 'gmail')[];

/** Same order as before: it is the order the Connections page lists them in. */
export const registerEmailProviders = () => [smtpProvider, resendProvider, sesProvider, gmailProvider].forEach(registerProvider);
