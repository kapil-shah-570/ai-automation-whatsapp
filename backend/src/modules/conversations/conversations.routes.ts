import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { BadRequest } from '../../common/errors';
import { paginationSchema } from '../../common/utils/pagination';
import * as svc from './conversations.service';
import { queueWhatsAppMessage } from '../whatsapp/whatsapp.service';
import { outboundSchema } from '../whatsapp/whatsapp.routes';
import { audit } from '../audit-logs/audit-logs.service';
import { ConversationModel } from './conversation.model';
import { replyInEmailThread } from '../email/sending/email-reply';

export const conversationsRouter = Router();
conversationsRouter.use(authenticate);
const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idP = z.object({ id: oid });
const bool = z.enum(['true', 'false']).optional().transform((v) => v === 'true');

conversationsRouter.get('/', authorize('conversations:read'), validate({ query: paginationSchema.extend({ status: z.enum(['open', 'pending', 'closed']).optional(), channel: z.enum(['whatsapp', 'email']).optional(), assignedTo: oid.optional(), mode: z.enum(['ai', 'human']).optional(), unread: bool, escalated: bool }) }), h(async (req, res) => {
  const r = await svc.listConversations(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
/** Unacknowledged hand-offs, for the agent alarm. Declared before /:id. */
conversationsRouter.get('/escalations/pending', authorize('conversations:read'), h(async (req, res) => ok(res, await svc.pendingEscalations(req.auth!.orgId))));
conversationsRouter.get('/:id', authorize('conversations:read'), validate({ params: idP }), h(async (req, res) => ok(res, await svc.getConversation(req.auth!.orgId, req.params.id as string))));
conversationsRouter.get('/:id/messages', authorize('conversations:read'), validate({ params: idP, query: paginationSchema.extend({ limit: z.coerce.number().int().min(1).max(200).default(50), before: oid.optional(), after: oid.optional() }) }), h(async (req, res) => {
  const r = await svc.listMessages(req.auth!.orgId, req.params.id as string, req.vquery);
  ok(res, r.items, r.meta);
}));
conversationsRouter.post('/:id/read', authorize('conversations:read'), validate({ params: idP }), h(async (req, res) => { await svc.markConversationRead(req.auth!.orgId, req.params.id as string); ok(res, { ok: true }); }));
conversationsRouter.patch('/:id', authorize('conversations:reply'), validate({ params: idP, body: z.object({ status: z.enum(['open', 'pending', 'closed']).optional(), mode: z.enum(['ai', 'human']).optional(), assignedTo: oid.nullable().optional() }) }), h(async (req, res) => {
  const c = await svc.updateConversation(req.auth!.orgId, req.params.id as string, req.body);
  await audit(req, 'conversation.updated', 'conversation', req.params.id as string, req.body);
  ok(res, c);
}));
conversationsRouter.post('/:id/acknowledge', authorize('conversations:reply'), validate({ params: idP }), h(async (req, res) => {
  ok(res, await svc.acknowledgeEscalation(req.auth!.orgId, req.params.id as string, req.auth!.userId));
}));
conversationsRouter.post('/:id/takeover', authorize('conversations:reply'), validate({ params: idP }), h(async (req, res) => {
  const c = await svc.takeOverConversation(req.auth!.orgId, req.params.id as string, req.auth!.userId);
  await audit(req, 'conversation.taken_over', 'conversation', req.params.id as string);
  ok(res, c);
}));
/** Resolve: closes the conversation and clears the hand-off; resumeAi lets the AI answer the customer's next message. */
conversationsRouter.post('/:id/resolve', authorize('conversations:reply'), validate({ params: idP, body: z.object({ resumeAi: z.boolean().optional() }) }), h(async (req, res) => {
  const c = await svc.updateConversation(req.auth!.orgId, req.params.id as string, { status: 'closed', ...(req.body.resumeAi ? { mode: 'ai' } : {}) });
  await audit(req, 'conversation.resolved', 'conversation', req.params.id as string, req.body);
  ok(res, c);
}));
/** Agent reply. Sending as an agent implies human takeover (AI goes silent) unless keepAi is set. */
conversationsRouter.post('/:id/messages', authorize('conversations:reply'), validate({ params: idP, body: z.object({ message: outboundSchema, keepAi: z.boolean().optional(), idempotencyKey: z.string().max(100).optional() }) }), h(async (req, res) => {
  const convo = await svc.getConversation(req.auth!.orgId, req.params.id as string);
  if (convo.channel === 'email') {
    const m = req.body.message as { type: string; text?: string | { body?: string } };
    const text = typeof m.text === 'string' ? m.text : m.text?.body;
    if (m.type !== 'text' || !text?.trim()) throw BadRequest('Email replies must be text');
    const r = await replyInEmailThread(req.auth!.orgId, String(convo._id), String((convo.customerId as { _id: unknown })._id), text, { source: 'agent', sentBy: req.auth!.userId, idempotencyKey: req.body.idempotencyKey, throwIfBlocked: true });
    if (!req.body.keepAi) await ConversationModel.updateOne({ _id: convo._id }, { mode: 'human', assignedTo: convo.assignedTo ?? req.auth!.userId, unreadCount: 0 });
    if (convo.escalated?.at && !convo.escalated.acknowledgedAt) await svc.acknowledgeEscalation(req.auth!.orgId, String(convo._id), req.auth!.userId);
    created(res, r.message);
    return;
  }
  const r = await queueWhatsAppMessage({ organizationId: req.auth!.orgId, customerId: String((convo.customerId as { _id: unknown })._id), message: req.body.message, source: 'agent', purpose: 'service', sentBy: req.auth!.userId, idempotencyKey: req.body.idempotencyKey, throwIfBlocked: true });
  if (!req.body.keepAi) await ConversationModel.updateOne({ _id: convo._id }, { mode: 'human', assignedTo: convo.assignedTo ?? req.auth!.userId, unreadCount: 0 });
  // Replying answers the alert: the alarm stops for the rest of the team.
  if (convo.escalated?.at && !convo.escalated.acknowledgedAt) await svc.acknowledgeEscalation(req.auth!.orgId, String(convo._id), req.auth!.userId);
  created(res, r.message);
}));
