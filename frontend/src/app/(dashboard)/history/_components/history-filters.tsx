'use client';
import { Select } from '@/components/ui';
import { SearchInput } from '@/components/shared/search-input';

interface Props { params: Record<string, unknown>; set: (patch: Record<string, unknown>) => void }

/** Search box + three simple dropdowns. */
export function HistoryFilters({ params, set }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-64"><SearchInput value={String(params.search ?? '')} onChange={(v) => set({ search: v || undefined })} placeholder="Search name, phone or email" /></div>
      <Select className="w-40" aria-label="Channel" value={String(params.channel ?? '')} onChange={(e) => set({ channel: e.target.value || undefined })}>
        <option value="">WhatsApp + Email</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option>
      </Select>
      <Select className="w-40" aria-label="Direction" value={String(params.direction ?? '')} onChange={(e) => set({ direction: e.target.value || undefined })}>
        <option value="">Sent + received</option><option value="outbound">Sent by us</option><option value="inbound">From customers</option>
      </Select>
      <Select className="w-44" aria-label="Status" value={String(params.status ?? '')} onChange={(e) => set({ status: e.target.value || undefined })}>
        <option value="">Any status</option>
        <option value="problem">Problems only</option>
        <option value="queued">Waiting to send</option>
        <option value="sent">Sent</option>
        <option value="delivered">Delivered</option>
        <option value="read">Read</option>
      </Select>
    </div>
  );
}
