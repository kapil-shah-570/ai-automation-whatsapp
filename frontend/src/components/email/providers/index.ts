import { RESEND_LABEL } from './resend';
import { SES_LABEL } from './amazon-ses';
import { SMTP_LABEL } from './smtp';
import { GMAIL_LABEL } from './gmail';

/** Display name of each email sending provider (keyed by the provider id the API uses). */
export const EMAIL_PROVIDER_LABELS: Record<string, string> = { resend: RESEND_LABEL, ses: SES_LABEL, smtp: SMTP_LABEL, gmail: GMAIL_LABEL, microsoft: 'Microsoft 365' };

export { ProviderDelivery } from './provider-delivery';
export { WebhookUrlField } from './shared/webhook-url-field';
