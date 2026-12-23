'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Field, Select } from '@/components/ui';
import { api } from '@/lib/api-client';
import type { EmailAccount } from '@/types/api';
import { EMAIL_PROVIDER_LABELS } from '../providers';

/** The account an email goes out from. null = automatic (the best connected sender). */
export type EmailSender = { provider: string; accountKey: string } | null;

const labelOf = (a: EmailAccount) => `${a.fromEmail ?? a.accountKey} (${EMAIL_PROVIDER_LABELS[a.provider] ?? a.provider})`;
const keyOf = (s: { provider: string; accountKey: string }) => `${s.provider}|${s.accountKey}`;

export const useEmailSenders = () =>
  useQuery({ queryKey: ['email-accounts'], queryFn: () => api.get<EmailAccount[]>('/email/accounts'), staleTime: 30_000, retry: false });

/** "Send from" choice, with a warning when the email would go out from a personal mailbox (gmail.com…). */
export function SenderPicker({ value, onChange }: { value: EmailSender; onChange: (s: EmailSender) => void }) {
  const q = useEmailSenders();
  const connected = (q.data ?? []).filter((a) => a.status === 'connected');
  if (!connected.length) return null;
  const best = connected.find((a) => a.isDefault) ?? connected[0]!;
  const chosen = (value && connected.find((a) => keyOf(a) === keyOf(value))) || best;
  return (
    <div className="space-y-1.5">
      <Field label="Send from" hint={connected.length > 1 ? 'Automatic picks your best sender: your own domain first, personal Gmail last.' : undefined}>
        <Select value={value ? keyOf(value) : ''} onChange={(e) => {
          const [provider, ...rest] = e.target.value.split('|');
          onChange(e.target.value ? { provider: provider!, accountKey: rest.join('|') } : null);
        }}>
          <option value="">Automatic: {labelOf(best)}</option>
          {connected.map((a) => <option key={a.id} value={keyOf(a)}>{labelOf(a)}{a.personal ? ' · personal mailbox' : ''}</option>)}
        </Select>
      </Field>
      {chosen.personal && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
          {chosen.fromEmail ?? chosen.accountKey} is a personal mailbox: about 500 emails a day, and bulk emails from it often land in spam.
          For promotions, send from your own domain. <Link href="/email?tab=accounts" className="underline">Email accounts</Link>
        </p>
      )}
    </div>
  );
}
