'use client';
import { useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Button, Input, Textarea } from '@/components/ui';
import { rowProblem, type DraftRow } from '../_lib/from-table';

const PAGE = 20;

/** The questions and answers that will be added: each one can be changed or taken out first. */
export function ReviewRows({ rows, onChange }: { rows: DraftRow[]; onChange: (rows: DraftRow[]) => void }) {
  const [wanted, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const page = Math.min(wanted, pages - 1);
  const set = (i: number, p: Partial<DraftRow>) => onChange(rows.map((r, n) => (n === i ? { ...r, ...p } : r)));
  return (
    <div className="space-y-2">
      <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
        {rows.slice(page * PAGE, (page + 1) * PAGE).map((r, n) => {
          const i = page * PAGE + n;
          const problem = rowProblem(r);
          return (
            <li key={i} className="flex gap-2 rounded-lg border border-default p-2">
              <span className="w-7 shrink-0 pt-2 text-right text-xs text-muted">{i + 1}</span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <Input aria-label={`Question ${i + 1}`} value={r.question} onChange={(e) => set(i, { question: e.target.value })} />
                <Textarea aria-label={`Answer ${i + 1}`} rows={2} value={r.answer} onChange={(e) => set(i, { answer: e.target.value })} />
                {!!r.variations?.length && <p className="truncate text-xs text-muted" title={r.variations.join(' · ')}>Also asked as: {r.variations.join(' · ')}</p>}
                {problem && <p className="text-xs text-red-600">{problem}. This one is not added.</p>}
              </div>
              <Button size="icon" variant="ghost" aria-label={`Remove question ${i + 1}`} onClick={() => onChange(rows.filter((_, x) => x !== i))}><X className="h-4 w-4" /></Button>
            </li>
          );
        })}
      </ul>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs text-muted">
          <Button size="icon" variant="ghost" aria-label="Previous page" disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
          Page {page + 1} of {pages}
          <Button size="icon" variant="ghost" aria-label="Next page" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      )}
    </div>
  );
}
