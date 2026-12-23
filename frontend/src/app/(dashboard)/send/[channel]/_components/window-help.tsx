'use client';
import Link from 'next/link';
import { Lightbulb } from 'lucide-react';
import { Button } from '@/components/ui';
import { SubmitForReviewButton } from '@/components/whatsapp/submit-for-review-button';
import { formatNumber } from '@/lib/utils';
import type { WaTemplate } from '@/types/api';

interface Props {
  /** People who would get it with a template approved by WhatsApp. */
  reachableWithApproved: number;
  /** The instant template picked, if any (it can be sent for review from here). */
  instantTemplate: WaTemplate | null;
  onUseTemplate: () => void;
}

/** Shown when a written message or instant template reaches nobody: how to reach these people now. */
export function WindowHelp({ reachableWithApproved, instantTemplate, onUseTemplate }: Props) {
  return (
    <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
      <p className="flex items-center gap-2 font-medium text-default"><Lightbulb className="h-4 w-4 text-amber-600" /> How to reach {formatNumber(reachableWithApproved)} people now</p>
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
        <li>Your contacts are fine. WhatsApp only lets a business start a chat with a <b>template it approved</b>. Written messages and instant templates are for replying to people who wrote to you in the last 24 hours.</li>
        <li>Nobody here has written to you in the last 24 hours as far as this app knows. If customers did write, incoming WhatsApp messages are not reaching the app: set up the WhatsApp webhook (see <Link href="/settings?tab=whatsapp" className="underline">Settings → WhatsApp Integration</Link>).</li>
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={onUseTemplate}>Use an approved template</Button>
        {instantTemplate && <SubmitForReviewButton t={instantTemplate} />}
      </div>
      {instantTemplate && <p className="text-xs text-muted">Sending “{instantTemplate.name}” for review keeps its text. Once WhatsApp approves it (usually minutes), pick it again and it reaches everyone.</p>}
    </div>
  );
}
