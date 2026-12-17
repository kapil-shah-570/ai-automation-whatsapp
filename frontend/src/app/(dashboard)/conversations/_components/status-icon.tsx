'use client';
import { Check, CheckCheck, Clock, XCircle } from 'lucide-react';

export const StatusIcon = ({ s }: { s: string }) =>
  s === 'read' ? <CheckCheck className="h-3.5 w-3.5 text-sky-500" aria-label="Read" /> : s === 'delivered' ? <CheckCheck className="h-3.5 w-3.5" aria-label="Delivered" /> : s === 'sent' ? <Check className="h-3.5 w-3.5" aria-label="Sent" />
    : s === 'failed' || s === 'blocked' ? <XCircle className="h-3.5 w-3.5 text-red-500" aria-label={s} /> : <Clock className="h-3.5 w-3.5" aria-label={s} />;
