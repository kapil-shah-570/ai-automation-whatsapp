'use client';
import Link from 'next/link';
import { DataTable, type Column } from '@/components/tables/data-table';
import { Button, Card, StatusBadge } from '@/components/ui';
import { cn, timeAgo, titleCase } from '@/lib/utils';
import type { TeamMember } from '../lib/types';

const num = (v: number, warn = false) => <span className={cn('tabular-nums', warn && v > 0 && 'font-semibold text-red-600')}>{v}</span>;

/** One row per person: what they are working on now and what they did in the period. */
export const TeamTable = ({ team, days, loading, error, onRetry, onOpen }: { team?: TeamMember[]; days: number; loading?: boolean; error?: unknown; onRetry?: () => void; onOpen: (id: string) => void }) => {
  const columns: Column<TeamMember>[] = [
    { key: 'name', header: 'Person', cell: (u) => <button className="text-left hover:underline" onClick={() => onOpen(u.id)}><p className="font-medium">{u.fullName}</p><p className="text-xs text-muted">{titleCase(u.role)}</p></button> },
    { key: 'status', header: 'Status', cell: (u) => <div className="space-y-1"><StatusBadge status={u.status} /><p className="text-xs text-muted">active {timeAgo(u.lastActiveAt)}</p></div> },
    { key: 'open', header: 'Open tasks', cell: (u) => <Link className="hover:underline" href={`/tasks?assignedTo=${u.id}`}>{num(u.working.openTasks)}</Link> },
    { key: 'overdue', header: 'Overdue', cell: (u) => num(u.working.overdueTasks, true) },
    { key: 'chats', header: 'Open chats', cell: (u) => num(u.working.openConversations) },
    { key: 'doneTasks', header: `Tasks done (${days}d)`, cell: (u) => num(u.done.tasksCompleted) },
    { key: 'wa', header: `WhatsApp (${days}d)`, cell: (u) => <Link className="hover:underline" href={`/messages?userId=${u.id}&channel=whatsapp`}>{num(u.done.whatsappSent)}</Link> },
    { key: 'mail', header: `Emails (${days}d)`, cell: (u) => <Link className="hover:underline" href={`/messages?userId=${u.id}&channel=email`}>{num(u.done.emailsSent)}</Link> },
    { key: 'actions', header: `Actions (${days}d)`, cell: (u) => num(u.done.actions) },
    { key: 'open-panel', header: '', className: 'text-right', cell: (u) => <Button size="sm" variant="ghost" onClick={() => onOpen(u.id)}>View & control</Button> },
  ];
  return <Card><DataTable columns={columns} rows={team} rowKey={(u) => u.id} loading={loading} error={error} onRetry={onRetry} /></Card>;
};
