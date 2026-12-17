import { registerProcessor } from '../../queue/registry';
import { enqueue, QUEUES } from '../../queue/queues';
import { bus } from '../../events/bus';
import { registerOpenAIProvider } from './openai.provider';
import { autoReply, autoReplyEmail } from './support.service';
import { ingestDocument } from '../knowledge-base/knowledge.service';

export const registerAiJobs = () => {
  registerOpenAIProvider();
  registerProcessor(QUEUES.ai, 'kb-ingest', (job) => ingestDocument(job.data as { organizationId: string; documentId: string }));
  registerProcessor(QUEUES.ai, 'support-reply', (job) => autoReply(job.data as { organizationId: string; conversationId: string; messageId: string }));
  registerProcessor(QUEUES.ai, 'email-reply', (job) => autoReplyEmail(job.data as { organizationId: string; conversationId: string; messageId: string }));
};

export const registerAiSubscriptions = () => {
  // A few seconds' pause lets bursts ("hi" / "price?" / "delivery?") coalesce: only the latest message's job answers, covering the whole burst.
  bus.on('whatsapp.message_received', (e) =>
    enqueue(QUEUES.ai, 'support-reply', { organizationId: e.organizationId, conversationId: e.conversationId, messageId: e.messageId }, { idempotencyKey: `ai-reply-${e.messageId}`, delay: 6000 }));
  // Emails: a short delay lets several emails from the same sender coalesce into one reply.
  bus.on('email.message_received', (e) =>
    enqueue(QUEUES.ai, 'email-reply', { organizationId: e.organizationId, conversationId: e.conversationId, messageId: e.messageId }, { idempotencyKey: `ai-email-reply-${e.messageId}`, delay: 5000 }));
};
