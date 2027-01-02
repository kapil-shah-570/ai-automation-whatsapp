import { embed, tryResolveAiConfig } from './ai.client';
import { relearnKnowledge } from '../knowledge-base/knowledge.service';
import { relearnTrained } from '../trained-answers/match';
import { relearnMemory } from '../chat-memory/chat-memory.service';
import { enqueue, QUEUES } from '../../queue/queues';
import { logger } from '../../common/logger';

/** Can the "search by meaning" AI really be used now? Two texts, because a single one may come from the cache. */
const searchWorks = async (orgId: string) => {
  const cfg = await tryResolveAiConfig(orgId, 'embed');
  if (!cfg) return false;
  try { return (await embed(orgId, ['price', 'opening hours'], cfg)).model === cfg.embeddingModel; } catch { return false; }
};

/**
 * Runs when an AI is connected or chosen: it reads all past chats (WhatsApp and email), and everything that was saved
 * for word search or for another AI is made ready for this one. Only what is new or outdated costs anything.
 */
export const learnEverything = async (orgId: string) => {
  // Chats first: that needs no AI credits. Long histories continue in batches by themselves.
  await enqueue(QUEUES.ai, 'chat-memory-learn', { organizationId: orgId }, { idempotencyKey: `chat-learn-${orgId}-all-${Date.now()}`, attempts: 1 });
  if (!(await searchWorks(orgId))) return { chats: true, search: false };
  const run = (what: string, job: Promise<unknown>) => job.catch((err) => logger.warn({ err, orgId, what }, 'Learning after an AI change failed for one part'));
  await Promise.all([run('knowledge', relearnKnowledge(orgId)), run('trained answers', relearnTrained(orgId)), run('chats', relearnMemory(orgId))]);
  return { chats: true, search: true };
};
