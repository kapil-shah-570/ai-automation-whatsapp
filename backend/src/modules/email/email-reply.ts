import { MessageModel } from '../conversations/message.model';
import { IntegrationModel } from '../integrations/integration.model';
import { queueEmail } from './email.service';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const textToHtml = (t: string) => t.trim().split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('\n');

/**
 * Replies inside the customer's email thread: same subject ("Re: …"), In-Reply-To/References headers,
 * sent from the support mailbox the customer wrote to when it is connected (else the default sender).
 */
export const replyInEmailThread = async (orgId: string, conversationId: string, customerId: string, text: string, opts: {
  source: 'agent' | 'ai' | 'system'; sentBy?: string; idempotencyKey?: string; throwIfBlocked?: boolean; subject?: string;
  ai?: { confidence: number; intent: string; sources: string[] };
}) => {
  const lastIn = await MessageModel.findOne({ organizationId: orgId, conversationId, channel: 'email', direction: 'inbound' }).sort({ createdAt: -1, _id: -1 }).select('subject interactive').lean();
  const meta = (lastIn?.interactive ?? {}) as { provider?: string; accountKey?: string; messageId?: string; references?: string[] };
  const viaMailbox = meta.provider === 'mailbox' && !!(await IntegrationModel.exists({ organizationId: orgId, provider: 'mailbox', accountKey: meta.accountKey, status: 'connected' }));
  const base = (opts.subject ?? lastIn?.subject ?? '').trim();
  const subject = !base ? 'Re: Your message' : /^re:/i.test(base) || opts.subject ? base : `Re: ${base}`;
  const headers = meta.messageId ? { 'In-Reply-To': meta.messageId, References: [...(meta.references ?? []), meta.messageId].slice(-20).join(' ') } : undefined;
  const r = await queueEmail({
    organizationId: orgId, customerId, subject, html: textToHtml(text), text, source: opts.source, purpose: 'service',
    provider: viaMailbox ? 'mailbox' : undefined, accountKey: viaMailbox ? meta.accountKey : undefined, headers,
    sentBy: opts.sentBy, idempotencyKey: opts.idempotencyKey, throwIfBlocked: opts.throwIfBlocked,
  });
  if (opts.ai && r.message?._id) await MessageModel.updateOne({ _id: r.message._id }, { ai: opts.ai });
  return r;
};
