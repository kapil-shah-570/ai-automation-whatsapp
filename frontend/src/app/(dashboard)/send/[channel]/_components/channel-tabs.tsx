import Link from 'next/link';
import { Layers, Mail, MessageCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SendMode } from '../_lib/send-utils';

const TABS: { mode: SendMode; label: string; icon: typeof Mail }[] = [
  { mode: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { mode: 'email', label: 'Email', icon: Mail },
  { mode: 'both', label: 'Both at once', icon: Layers },
];

/** Switch between sending by WhatsApp, email, or both together. */
export function ChannelTabs({ mode }: { mode: SendMode }) {
  return (
    <div className="mb-6 flex w-fit max-w-full flex-wrap rounded-xl border border-default bg-surface p-1">
      {TABS.map(({ mode: m, label, icon: Icon }) => (
        <Link key={m} href={`/send/${m}`} className={cn('flex items-center gap-2 rounded-lg px-3 py-2 sm:px-4 text-sm font-medium', m === mode ? 'bg-brand-600 text-white' : 'text-muted hover:bg-surface-2')}>
          <Icon className="h-4 w-4" /> {label}
        </Link>
      ))}
    </div>
  );
}
