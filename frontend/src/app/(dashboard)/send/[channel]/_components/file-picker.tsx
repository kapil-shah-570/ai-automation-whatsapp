'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet } from 'lucide-react';
import { Checkbox, ErrorState, Field, Select, Spinner } from '@/components/ui';
import { api } from '@/lib/api-client';
import { formatDateTime, formatNumber } from '@/lib/utils';
import type { ContactFiles } from '@/types/api';
import type { SentBefore } from '../_lib/send-utils';

const READY = ['completed', 'failed', 'cancelled']; // a file still being imported does not have all its people yet

/** Choose one or more imported Excel or CSV files; only the people in them get the message. */
export function FilePicker({ selected, onChange, sentBefore, setSentBefore }: { selected: string[]; onChange: (ids: string[]) => void; sentBefore: SentBefore; setSentBefore: (s: SentBefore) => void }) {
  const q = useQuery({ queryKey: ['customers', 'files'], queryFn: () => api.get<ContactFiles>('/customers/files'), refetchOnMount: 'always' });
  if (q.isLoading) return <Spinner />;
  if (!q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const files = q.data.files.filter((f) => f.contacts > 0 && READY.includes(f.status));
  if (!files.length) return <p className="text-sm text-muted">No Excel or CSV file with contacts yet. <Link href="/imports" className="underline">Import one</Link> first.</p>;
  return (
    <div>
      <ul className="max-h-72 divide-y divide-[var(--border)] overflow-auto rounded-lg border border-default">
        {files.map((f) => (
          <li key={f._id} className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1"><Checkbox label={f.fileName} checked={selected.includes(f._id)} onChange={(e) => onChange(e.target.checked ? [...selected, f._id] : selected.filter((id) => id !== f._id))} /></div>
            <span className="flex shrink-0 items-center gap-1 text-xs text-muted" title={formatDateTime(f.createdAt)}><FileSpreadsheet className="h-3.5 w-3.5" aria-hidden /> {formatNumber(f.contacts)} {f.contacts === 1 ? 'contact' : 'contacts'}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-muted">You can choose more than one. A person who is in two files gets the message once.</p>
      <div className="mt-3"><Field label="Who in these files?" hint="Counts bulk messages on this channel, sent or waiting to go out. Failed ones count as not sent.">
        <Select value={sentBefore} onChange={(e) => setSentBefore(e.target.value as SentBefore)}>
          <option value="">Everyone</option><option value="no">Only people not sent yet (pending)</option><option value="yes">Only people already sent</option>
        </Select>
      </Field></div>
    </div>
  );
}
