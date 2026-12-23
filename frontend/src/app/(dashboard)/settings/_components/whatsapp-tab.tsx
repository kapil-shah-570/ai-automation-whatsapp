'use client';
import { WebhookConfigCard } from '@/components/whatsapp/webhook-config-card';

/** Settings → WhatsApp Integration: the webhook Meta uses to deliver messages and updates. */
export function WhatsAppTab() {
  return <div className="max-w-4xl"><WebhookConfigCard /></div>;
}
