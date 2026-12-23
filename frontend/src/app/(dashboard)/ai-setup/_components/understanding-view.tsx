import { Eye } from 'lucide-react';
import { Badge } from '@/components/ui';
import type { MessageAnalysis } from '@/types/api';

const MOOD = { positive: 'green', neutral: 'gray', negative: 'red' } as const;

/** How the AI understood a message before answering it (step 1 of 2). */
export function UnderstandingView({ analysis }: { analysis: MessageAnalysis }) {
  return (
    <div className="rounded-lg bg-surface-2 p-3 text-xs">
      <p className="mb-1.5 flex items-center gap-1.5 font-medium text-default"><Eye className="h-3.5 w-3.5" /> How the AI understood it</p>
      {analysis.summary && <p className="text-muted">{analysis.summary}</p>}
      {analysis.questions.length > 1 && (
        <ol className="mt-1.5 list-decimal space-y-0.5 pl-5 text-muted">{analysis.questions.map((q) => <li key={q}>{q}</li>)}</ol>
      )}
      <p className="mt-2 flex flex-wrap gap-1.5">
        {analysis.language && <Badge>{analysis.language}</Badge>}
        {analysis.sentiment && <Badge tone={MOOD[analysis.sentiment]}>{analysis.sentiment}</Badge>}
        {analysis.urgency === 'high' && <Badge tone="yellow">urgent</Badge>}
        {analysis.needsHuman && <Badge tone="yellow">needs a person</Badge>}
      </p>
    </div>
  );
}
