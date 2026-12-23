'use client';
import { WebhookUrlField } from '../shared/webhook-url-field';

/** Amazon SES: delivery, bounce and complaint updates arrive through an SNS topic subscription. */
export function SesDelivery({ webhookUrl }: { webhookUrl: string }) {
  return <WebhookUrlField url={webhookUrl} label="SNS subscription endpoint (HTTPS)" hint="Subscribe it to the SNS topic used by your configuration set. The subscription is confirmed automatically after signature verification." />;
}
