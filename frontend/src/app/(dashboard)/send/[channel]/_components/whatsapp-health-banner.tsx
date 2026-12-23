'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { api } from '@/lib/api-client';

interface Health { testNumberLikely: boolean; testNumberRefusals: number; everReceived: boolean; lastInboundAt: string | null }

/** Problems outside this app that stop WhatsApp messages, learned from what actually happened. */
export function WhatsAppHealthBanner() {
  const q = useQuery({ queryKey: ['wa-health'], queryFn: () => api.get<Health>('/whatsapp/health'), staleTime: 60_000, retry: false });
  const h = q.data;
  if (!h || (!h.testNumberLikely && h.everReceived)) return null;
  return (
    <div className="mb-4 space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
      <p className="flex items-center gap-2 font-semibold text-default"><AlertTriangle className="h-4 w-4 text-amber-600" /> WhatsApp needs two things set up in Meta</p>
      <ul className="list-disc space-y-1.5 pl-5 text-xs text-default">
        {h.testNumberLikely && (
          <li><b>You are using Meta&apos;s test number.</b> WhatsApp refused {h.testNumberRefusals} recent message(s) with “Recipient phone number not in allowed list”. The test number only messages up to 5 numbers you add in Meta (WhatsApp → API Setup → “To”), even with approved templates. To message your contacts, add your own business phone number in Meta and reconnect it on <Link href="/integrations" className="underline">Connections</Link>.</li>
        )}
        {!h.everReceived && (
          <li><b>No customer message has ever reached this app.</b> Without that, auto-replies cannot run and nobody counts as “wrote to you in the last 24 hours”, so written messages and instant templates reach nobody. Set the webhook in Meta (WhatsApp → Configuration); the callback URL and verify token are in <Link href="/settings?tab=whatsapp" className="underline">Settings → WhatsApp Integration</Link>.</li>
        )}
      </ul>
    </div>
  );
}
