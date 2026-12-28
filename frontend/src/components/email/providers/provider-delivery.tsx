'use client';
import type { EmailAccount } from '@/types/api';
import { ResendDelivery } from './resend';
import { SesDelivery } from './amazon-ses';
import { SmtpDelivery } from './smtp';
import { GmailDelivery } from './gmail';

/** How delivery updates reach us for this sender account: each provider shows its own part. */
export function ProviderDelivery({ account: a }: { account: EmailAccount }) {
  if (a.webhookUrl) return a.provider === 'ses' ? <SesDelivery webhookUrl={a.webhookUrl} /> : <ResendDelivery webhookUrl={a.webhookUrl} />;
  if (a.provider === 'smtp') return <SmtpDelivery />;
  if (a.provider === 'gmail' || a.provider === 'microsoft') return <GmailDelivery />;
  return <p className="text-xs text-muted" />;
}
