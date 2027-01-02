import Link from 'next/link';
import { CheckCircle2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui';
import type { AiProviderId } from '@/types/api';
import { providerLabel } from '../_lib/ai-providers';

/** One press to let Grok answer the customers (or to connect it first). */
export function UseGrokCard({ connected, replies, onUse }: { connected: boolean; replies?: AiProviderId; onUse: () => void }) {
  if (connected && replies === 'grok') {
    return <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" /> Grok answers your customers.</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-default bg-surface-2 p-3 text-sm">
      <Sparkles className="h-5 w-5 shrink-0 text-brand-600" />
      <p className="min-w-0 flex-1 basis-48">
        {connected ? `Grok is connected.${replies ? ` Now ${providerLabel(replies)} answers your customers.` : ''}` : 'Want Grok to answer your customers? Connect it with a key from console.x.ai.'}
      </p>
      {connected ? <Button size="sm" onClick={onUse}>Use Grok for customer replies</Button> : <Link href="/integrations"><Button size="sm" variant="outline">Connect Grok</Button></Link>}
    </div>
  );
}
