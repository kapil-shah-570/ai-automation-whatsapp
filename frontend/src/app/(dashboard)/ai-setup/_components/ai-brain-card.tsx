'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Brain, RefreshCw } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { AiJob, AiProviders } from '@/types/api';
import { JOB_LABEL } from '../_lib/ai-providers';
import type { AiSettings, SaveAi } from '../_lib/types';
import { AiChoiceSelect } from './ai-choice-select';
import { UseGrokCard } from './use-grok-card';

const JOBS: AiJob[] = ['reply', 'chat', 'vision', 'embed', 'transcribe'];

/** Which AI writes replies (OpenAI, Gemini, Grok…), what each job uses right now, and re-learning after a switch. */
export function AiBrainCard({ ai, editable, canTeach, save }: { ai: AiSettings; editable: boolean; canTeach: boolean; save: SaveAi }) {
  const q = useQuery({ queryKey: ['ai-providers'], queryFn: () => api.get<AiProviders>('/ai/providers') });
  const relearn = useMutationToast(() => api.post<{ knowledge: number; trained: number; memory: number }>('/ai/relearn'), {
    success: 'Re-learning started. Knowledge sources update in the background.', invalidate: [['ai-providers'], ['kb-docs-count']],
  });
  const change = (patch: AiSettings) => save(patch);
  const connected = new Set(q.data?.available.map((a) => a.provider) ?? []);
  const stale = (q.data?.relearn.knowledge ?? 0) + (q.data?.relearn.trained ?? 0);

  return (
    <Card>
      <CardHeader title="AI brain" description="Connect OpenAI, Google Gemini, Grok or another AI, then choose which one does what." actions={<Link href="/integrations"><Button size="sm" variant="outline">Connect an AI</Button></Link>} />
      <CardBody className="space-y-4">
        {q.data && editable && <UseGrokCard connected={connected.has('grok')} replies={q.data.jobs.reply?.provider} onUse={() => change({ replyProvider: 'grok' })} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <AiChoiceSelect label="Replies to customers" hint="WhatsApp and email auto-replies." value={ai.replyProvider ?? 'auto'} autoLabel="Same as below" connected={connected} disabled={!editable}
            onChange={(replyProvider) => change({ replyProvider })} />
          <AiChoiceSelect label="Everything else" hint="Writing, photos, knowledge search, voice." value={ai.provider ?? 'auto'} autoLabel="Automatic (first connected)" connected={connected} disabled={!editable}
            onChange={(provider) => change({ provider })} />
        </div>

        {q.data && (
          <ul className="grid gap-1.5 rounded-lg bg-surface-2 p-3 text-sm sm:grid-cols-2">
            {JOBS.map((j) => {
              const job = q.data.jobs[j];
              return (
                <li key={j} className="flex flex-wrap items-center justify-between gap-x-2">
                  <span className="text-muted">{JOB_LABEL[j]}</span>
                  {job ? <span className="truncate font-medium" title={job.model}>{job.label}{job.source === 'platform' && <span className="ml-1 text-xs font-normal text-muted">(platform)</span>}</span>
                    : <Badge tone={j === 'embed' ? 'yellow' : 'gray'}>{j === 'embed' ? 'Word matching' : 'Off'}</Badge>}
                </li>
              );
            })}
          </ul>
        )}
        {q.data && !q.data.jobs.embed && q.data.jobs.reply && <p className="text-xs text-muted">{q.data.jobs.reply.provider === 'grok' ? 'Grok reads your whole knowledge for each reply. If it gets long (over about 10 pages), only the parts with matching words are used: connect Gemini or OpenAI too for a big knowledge base.' : 'Knowledge is matched by words. Connect OpenAI or Gemini too, so the AI also finds answers asked with different words.'}</p>}

        {stale > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-700 dark:bg-amber-900/20">
            <Brain className="h-5 w-5 shrink-0 text-amber-600" />
            <p className="flex-1">Some things were learned with another AI, or saved for word search only while the AI was not working. {q.data!.relearn.knowledge ? `${q.data!.relearn.knowledge} knowledge source${q.data!.relearn.knowledge > 1 ? 's' : ''}` : ''}{q.data!.relearn.knowledge && q.data!.relearn.trained ? ' and ' : ''}{q.data!.relearn.trained ? `${q.data!.relearn.trained} trained answer${q.data!.relearn.trained > 1 ? 's' : ''}` : ''} should be re-learned so search by meaning keeps working.</p>
            {canTeach && <Button size="sm" loading={relearn.isPending} onClick={() => relearn.mutate()}><RefreshCw className="h-4 w-4" /> Re-learn now</Button>}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
