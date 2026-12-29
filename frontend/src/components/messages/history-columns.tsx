import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, Mail, MessageCircle } from 'lucide-react';
import type { Column } from '@/components/tables/data-table';
import { formatDateTime } from '@/lib/utils';
import type { HistoryMessage } from '@/types/api';
import { MessageStatusPill } from '@/components/shared/message-status-pill';

const preview = (m: HistoryMessage) =>
  m.subject ?? (m.template ? `Template: ${m.template.name}` : m.body ? m.body.slice(0, 120) : m.type === 'text' ? '' : `[${m.type}]`);

export const historyColumns: Column<HistoryMessage>[] = [
  {
    key: 'when', header: 'When', className: 'whitespace-nowrap',
    cell: (m) => <span className="text-xs text-muted">{formatDateTime(m.createdAt)}</span>,
  },
  {
    key: 'who', header: 'Contact',
    cell: (m) => m.customerId ? (
      <Link href={`/customers/${m.customerId._id}`} className="hover:underline">
        <span className="font-medium">{m.customerId.fullName}</span>
        <span className="block text-xs text-muted">{m.channel === 'email' ? m.customerId.email : m.customerId.phone}</span>
      </Link>
    ) : <span className="text-muted">Deleted contact</span>,
  },
  {
    key: 'message', header: 'Message',
    cell: (m) => (
      <span className="flex items-start gap-2">
        {m.channel === 'whatsapp' ? <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-green-600" /> : <Mail className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />}
        {m.direction === 'inbound' ? <ArrowDownLeft className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-label="From customer" /> : <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-label="Sent by us" />}
        <span className="min-w-0">
          <span className="line-clamp-2">{preview(m) || <i className="text-muted">(no text)</i>}</span>
          <span className="block text-xs text-muted">
            {m.direction === 'inbound' ? 'From customer' : m.source === 'ai' ? 'AI reply' : m.campaignId ? <>Bulk send: <Link className="hover:underline" href={`/campaigns/${m.campaignId._id}`}>{m.campaignId.name}</Link></> : m.source === 'workflow' ? 'Automation' : 'Sent by your team'}
          </span>
        </span>
      </span>
    ),
  },
  {
    key: 'status', header: 'Status',
    cell: (m) => (
      <span>
        <MessageStatusPill status={m.status} />
        {m.waitsUntil && <span className="mt-1 block text-xs text-muted">Goes out {formatDateTime(m.waitsUntil)} (sending limit)</span>}
        {m.error?.message && <span className="mt-1 block max-w-xs text-xs text-red-700 dark:text-red-400">{m.error.message}</span>}
      </span>
    ),
  },
];
