'use client';
import { CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export const ChecklistItem = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => (
  <li className={cn('flex items-center gap-2', ok ? 'text-default' : 'text-muted')}>
    {ok ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <span className="h-4 w-4 rounded-full border-2 border-default" />}{children}
  </li>
);
