'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Button, Card, PageLoader, ErrorState } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { PLATFORM_LABEL } from '@/components/social/composer';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { CalendarEntry } from '@/types/api';

const DOT: Record<string, string> = { facebook: 'bg-blue-600', instagram: 'bg-pink-500', linkedin: 'bg-sky-700', tiktok: 'bg-gray-900 dark:bg-gray-100', email: 'bg-amber-500', whatsapp: 'bg-green-600' };

export default function ContentCalendarPage() {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const gridStart = useMemo(() => { const d = new Date(month); d.setDate(1 - ((d.getDay() + 6) % 7)); return d; }, [month]);
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i)), [gridStart]);
  const from = days[0]!; const to = new Date(days[41]!.getTime() + 86_400_000 - 1);
  const q = useQuery({ queryKey: ['calendar', from.toISOString()], queryFn: () => api.get<CalendarEntry[]>(`/social/calendar?from=${from.toISOString()}&to=${to.toISOString()}`) });
  const byDay = useMemo(() => {
    const m = new Map<string, CalendarEntry[]>();
    q.data?.forEach((e) => { const k = new Date(e.date).toDateString(); m.set(k, [...(m.get(k) ?? []), e]); });
    return m;
  }, [q.data]);
  const today = new Date().toDateString();
  return (
    <RequirePermission permission="social:read">
      <PageHeader title="Content Calendar" description="Scheduled and published social posts and campaigns in one view." actions={<div className="flex items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft className="h-4 w-4" /></Button>
        <span className="w-36 text-center font-medium">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
        <Button variant="outline" size="icon" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight className="h-4 w-4" /></Button>
        <Button variant="ghost" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Today</Button>
      </div>} />
      <div className="mb-3 flex flex-wrap gap-3 text-xs text-muted">{Object.entries(DOT).map(([k, c]) => <span key={k} className="flex items-center gap-1"><span className={cn('h-2 w-2 rounded-full', c)} />{PLATFORM_LABEL[k]}</span>)}</div>
      {q.isLoading ? <PageLoader /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-default bg-surface-2 text-center text-xs font-medium text-muted">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="py-2">{d}</div>)}</div>
          <div className="grid grid-cols-7">{days.map((d) => {
            const entries = byDay.get(d.toDateString()) ?? [];
            return (
              <div key={d.toISOString()} className={cn('min-h-28 border-r border-b border-default p-1.5 text-xs', d.getMonth() !== month.getMonth() && 'bg-surface-2/50 text-muted')}>
                <div className={cn('mb-1 flex h-5 w-5 items-center justify-center rounded-full', d.toDateString() === today && 'bg-brand-600 text-white')}>{d.getDate()}</div>
                <ul className="space-y-1">{entries.slice(0, 4).map((e) => (
                  <li key={`${e.kind}-${e.id}`}><Link href={e.kind === 'social' ? `/social-media?post=${e.id}` : `/campaigns/${e.id}`} className="flex items-center gap-1 truncate rounded bg-surface px-1 py-0.5 shadow-sm hover:bg-surface-2" title={`${e.title} (${e.status})`}>
                    {e.platforms.map((p) => <span key={p} className={cn('h-2 w-2 shrink-0 rounded-full', DOT[p] ?? 'bg-gray-400')} />)}
                    <span className={cn('truncate', e.status === 'failed' && 'text-red-600', e.status === 'cancelled' && 'line-through')}>{new Date(e.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} {e.title}</span>
                  </Link></li>
                ))}{entries.length > 4 && <li className="text-muted">+{entries.length - 4} more</li>}</ul>
              </div>
            );
          })}</div>
        </Card>
      )}
    </RequirePermission>
  );
}
