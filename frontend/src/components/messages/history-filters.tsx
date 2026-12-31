'use client';
import { useQuery } from '@tanstack/react-query';
import { Select } from '@/components/ui';
import { SearchInput } from '@/components/shared/search-input';
import { api } from '@/lib/api-client';
import { formatDate, formatNumber } from '@/lib/utils';
import type { ContactFiles } from '@/types/api';

interface Props { params: Record<string, unknown>; set: (patch: Record<string, unknown>) => void; showChannel: boolean; /** One line per person: no direction or message status, those have their own tabs. */ people?: boolean }

/** Search, Excel/CSV file, channel, direction and exact status. */
export function HistoryFilters({ params, set, showChannel, people }: Props) {
  const files = useQuery({ queryKey: ['customers', 'files'], queryFn: () => api.get<ContactFiles>('/customers/files') });
  const select = (key: string) => ({ value: String(params[key] ?? ''), onChange: (e: React.ChangeEvent<HTMLSelectElement>) => set({ [key]: e.target.value || undefined }) });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-64"><SearchInput value={String(params.search ?? '')} onChange={(v) => set({ search: v || undefined })} placeholder={people ? 'Search name, phone, email' : 'Search name, phone, email, subject'} /></div>
      <div className="w-64"><Select aria-label="Excel or CSV file" {...select('importId')}>
        <option value="">All Excel / CSV files</option>
        {files.data?.files.map((f) => <option key={f._id} value={f._id}>{f.fileName} ({formatNumber(f.contacts)}, {formatDate(f.createdAt)})</option>)}
        <option value="none">People not from a file</option>
      </Select></div>
      {showChannel && (
        <div className="w-48"><Select aria-label="Channel" {...select('channel')}>
          <option value="">WhatsApp + Email</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option>
        </Select></div>
      )}
      {!people && <><div className="w-48"><Select aria-label="Direction" {...select('direction')}>
        <option value="">Sent + received</option><option value="outbound">Sent by us</option><option value="inbound">From customers</option>
      </Select></div>
      <div className="w-52"><Select aria-label="Exact status" {...select('status')}>
        <option value="">Any status</option>
        <option value="done">Sent (all)</option>
        <option value="pending">Pending (all)</option>
        <option value="problem">Problems (all)</option>
        <option value="queued">Waiting to send</option>
        <option value="sent">Sent, not delivered yet</option>
        <option value="delivered">Delivered</option>
        <option value="read">Read / opened</option>
        <option value="arrived">Arrived (delivered or opened)</option>
        <option value="failed">Failed (all)</option>
        <option value="returned">Came back (bounced)</option>
        <option value="not_sent">Could not send</option>
        <option value="blocked">Not sent (blocked)</option>
        <option value="cancelled">Cancelled</option>
      </Select></div></>}
    </div>
  );
}
