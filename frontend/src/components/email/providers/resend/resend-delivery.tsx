'use client';
import { WebhookUrlField } from '../shared/webhook-url-field';

/** Resend: delivery, bounce and complaint updates arrive through a signed webhook. */
export function ResendDelivery({ webhookUrl }: { webhookUrl: string }) {
  return <WebhookUrlField url={webhookUrl} label="Webhook endpoint" hint="Add it in Resend → Webhooks and paste the signing secret into the integration." />;
}
