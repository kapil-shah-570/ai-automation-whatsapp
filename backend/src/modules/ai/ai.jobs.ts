import { registerProcessor } from '../../queue/registry';
import { enqueue, getQueue, QUEUES } from '../../queue/queues';
import { bus } from '../../events/bus';
import { registerOpenAIProvider } from './openai.provider';
import { registerGeminiProvider } from './gemini.provider';
import { registerGrokProvider } from './grok.provider';
import { learnEverything } from './learn-everything';
import { registerMetaAiProvider } from './meta-ai.provider';
import { registerOllamaProvider } from './ollama.provider';
import { registerOpenAiCompatibleProvider } from './openai-compatible.provider';
import { autoReply, autoReplyEmail } from './support.service';
import { ingestDocument } from '../knowledge-base/knowledge.service';
import { scanSuggestions } from '../trained-answers/trained-answers.service';
import { learnFromChats, orgsToLearn } from '../chat-memory/chat-memory.service';

const isLastAttempt = (job: { attemptsMade: number; opts: { attempts?: number } }) => job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

export const registerAiJobs = () => {
  registerOpenAIProvider();
  registerGeminiProvider();
  registerGrokProvider();
  registerMetaAiProvider();
  registerOpenAiCompatibleProvider();
  registerOllamaProvider();
  registerProcessor(QUEUES.ai, 'kb-ingest', (job) => ingestDocument(job.data as { organizationId: string; documentId: string }));
  registerProcessor(QUEUES.ai, 'support-reply', (job) => autoReply(job.data as { organizationId: string; conversationId: string; messageId: string }, { lastAttempt: isLastAttempt(job) }));
  registerProcessor(QUEUES.ai, 'trained-suggestions', (job) => scanSuggestions((job.data as { organizationId: string }).organizationId));
  registerProcessor(QUEUES.ai, 'learn-everything', (job) => learnEverything((job.data as { organizationId: string }).organizationId));
  registerProcessor(QUEUES.ai, 'chat-memory-learn', async (job) => {
    const orgId = (job.data as { organizationId: string }).organizationId;
    const r = await learnFromChats(orgId);
    // Long histories are read in batches: queue the next one right away.
    if ('more' in r && r.more) await enqueue(QUEUES.ai, 'chat-memory-learn', { organizationId: orgId }, { idempotencyKey: `chat-learn-${orgId}-${Date.now()}`, attempts: 1 });
    return r;
  });
  registerProcessor(QUEUES.ai, 'chat-memory-learn-all', async () => {
    const orgs = await orgsToLearn();
    for (const id of orgs) await enqueue(QUEUES.ai, 'chat-memory-learn', { organizationId: id }, { idempotencyKey: `chat-learn-${id}-${Math.floor(Date.now() / 600_000)}`, attempts: 1 });
    return { orgs: orgs.length };
  });
  registerProcessor(QUEUES.ai, 'email-reply', (job) => autoReplyEmail(job.data as { organizationId: string; conversationId: string; messageId: string }, { lastAttempt: isLastAttempt(job) }));
};

/** How soon after a team reply the AI learns from it (replies within this window are learned together). */
export const LEARN_SOON_MS = 2 * 60_000;

export const registerAiSubscriptions = () => {
  // A few seconds' pause lets bursts ("hi" / "price?" / "delivery?") coalesce: only the latest message's job answers, covering the whole burst.
  bus.on('whatsapp.message_received', (e) =>
    enqueue(QUEUES.ai, 'support-reply', { organizationId: e.organizationId, conversationId: e.conversationId, messageId: e.messageId }, { idempotencyKey: `ai-reply-${e.messageId}`, delay: 6000 }));
  // A person on the team replied: learn from it within a few minutes instead of waiting for the hourly run, so the
  // AI answers the next customer with the same question the way the team did. Replies close together share one run.
  bus.on('message.agent_sent', (e) =>
    enqueue(QUEUES.ai, 'chat-memory-learn', { organizationId: e.organizationId }, { idempotencyKey: `chat-learn-${e.organizationId}-soon-${Math.floor(Date.now() / LEARN_SOON_MS)}`, delay: LEARN_SOON_MS, attempts: 1 }));
  // A new or newly chosen AI first reads everything there is: knowledge, trained answers and all past chats.
  bus.on('ai.changed', (e) =>
    enqueue(QUEUES.ai, 'learn-everything', { organizationId: e.organizationId }, { idempotencyKey: `ai-learn-all-${e.organizationId}-${Date.now()}`, attempts: 1 }));
  // Emails: a short delay lets several emails from the same sender coalesce into one reply.
  bus.on('email.message_received', (e) =>
    enqueue(QUEUES.ai, 'email-reply', { organizationId: e.organizationId, conversationId: e.conversationId, messageId: e.messageId }, { idempotencyKey: `ai-email-reply-${e.messageId}`, delay: 5000 }));
};

/** Hourly: every business learns from the replies its team wrote since the last run. */
export const scheduleAiJobs = () => getQueue(QUEUES.ai).upsertJobScheduler('chat-memory-learn-all', { every: 60 * 60_000 }, { name: 'chat-memory-learn-all', data: {} });
