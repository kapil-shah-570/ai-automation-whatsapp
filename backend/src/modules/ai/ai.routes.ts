import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { rateLimit } from '../../middleware/rate-limit';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok } from '../../common/responses';
import { pageMeta, paginationSchema, toSkip } from '../../common/utils/pagination';
import { NotFound } from '../../common/errors';
import { AiInteractionModel } from './ai-interaction.model';
import { aiStats, askAssistant, draftForConversation, generateSupportAnswer, summarizeConversation } from './support.service';
import { aiOverview, resolveAiConfig } from './ai.client';
import { relearnKnowledge, staleKnowledge } from '../knowledge-base/knowledge.service';
import { relearnTrained, staleTrained } from '../trained-answers/match';
import { relearnMemory, unlearnAnswer } from '../chat-memory/chat-memory.service';
import { audit } from '../audit-logs/audit-logs.service';

const oid = z.string().regex(/^[a-f0-9]{24}$/);
export const aiRouter = Router();
aiRouter.use(authenticate);
// AI calls cost money: per-user limit on top of the global API limit.
const aiLimit = rateLimit({ windowSec: 60, max: 30, prefix: 'ai', key: (req) => req.auth?.userId ?? req.ip ?? 'anon' });

aiRouter.get('/status', authorize('ai:use'), h(async (req, res) => {
  try {
    const c = await resolveAiConfig(req.auth!.orgId);
    ok(res, { configured: true, provider: c.provider, source: c.source, chatModel: c.chatModel, embeddingModel: c.embeddingModel });
  } catch {
    ok(res, { configured: false });
  }
}));
/** Which AI does each job (replies, writing, photos, knowledge search, voice) and what needs re-learning after a switch. */
aiRouter.get('/providers', authorize('ai:use'), h(async (req, res) => {
  const orgId = req.auth!.orgId;
  const [overview, kb, trained] = await Promise.all([aiOverview(orgId), staleKnowledge(orgId), staleTrained(orgId)]);
  ok(res, { ...overview, relearn: { knowledge: kb.stale, trained, model: kb.model } });
}));
/** After switching AI (e.g. OpenAI → Gemini): re-learn knowledge, trained answers and past chats with the new search model. */
aiRouter.post('/relearn', authorize('knowledge:manage'), rateLimit({ windowSec: 300, max: 3, prefix: 'ai-relearn', key: (req) => req.auth?.orgId ?? 'anon' }), h(async (req, res) => {
  const orgId = req.auth!.orgId;
  const knowledge = await relearnKnowledge(orgId);
  const [trained, memory] = await Promise.all([relearnTrained(orgId), relearnMemory(orgId)]);
  await audit(req, 'ai.relearn', 'ai', undefined, { knowledge: knowledge.queued, trained, memory });
  ok(res, { knowledge: knowledge.queued, trained, memory });
}));
aiRouter.post('/support/conversations/:id/draft', authorize('ai:use'), aiLimit, validate({ params: z.object({ id: oid }) }), h(async (req, res) => {
  ok(res, await draftForConversation(req.auth!.orgId, req.params.id as string, req.auth!.userId));
}));
aiRouter.post('/support/conversations/:id/summarize', authorize('ai:use'), aiLimit, validate({ params: z.object({ id: oid }) }), h(async (req, res) => {
  ok(res, await summarizeConversation(req.auth!.orgId, req.params.id as string));
}));
aiRouter.post('/assistant/ask', authorize('ai:use'), aiLimit, validate({ body: z.object({ question: z.string().trim().min(2).max(2000) }) }), h(async (req, res) => {
  ok(res, await askAssistant(req.auth!.orgId, req.auth!.userId, req.body.question));
}));
/** Evaluation: run test questions against the knowledge base and check expected keywords. Nothing is sent to customers. */
aiRouter.post('/evaluate', authorize('knowledge:manage'), aiLimit, validate({ body: z.object({ cases: z.array(z.object({ question: z.string().trim().min(2).max(1000), expected: z.array(z.string().max(100)).max(10).default([]) })).min(1).max(20) }) }), h(async (req, res) => {
  const results = [];
  for (const c of req.body.cases as { question: string; expected: string[] }[]) {
    const a = await generateSupportAnswer(req.auth!.orgId, c.question);
    const missing = c.expected.filter((k) => !a.reply.toLowerCase().includes(k.toLowerCase()));
    results.push({ question: c.question, reply: a.reply, confidence: a.confidence, escalate: a.escalate, escalationReason: a.escalationReason, sources: a.sources, passed: missing.length === 0 && (c.expected.length > 0 || !a.escalate), missing });
    await new AiInteractionModel({ organizationId: req.auth!.orgId, kind: 'evaluation', userId: req.auth!.userId, input: c.question, output: a.reply, confidence: a.confidence, sources: a.sources, escalated: a.escalate, action: 'answered', model: a.model, usage: a.usage, latencyMs: a.latencyMs }).save();
  }
  await audit(req, 'ai.evaluation_run', 'ai', undefined, { cases: results.length, passed: results.filter((r) => r.passed).length });
  ok(res, { passed: results.filter((r) => r.passed).length, total: results.length, results });
}));
aiRouter.get('/interactions', authorize('ai:use'), validate({ query: paginationSchema.extend({ kind: z.string().optional(), action: z.string().optional(), conversationId: oid.optional() }) }), h(async (req, res) => {
  const q = req.vquery;
  const filter: Record<string, unknown> = { organizationId: req.auth!.orgId };
  for (const k of ['kind', 'action', 'conversationId'] as const) if (q[k]) filter[k] = q[k];
  const [items, total] = await Promise.all([AiInteractionModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('customerId', 'fullName').lean(), AiInteractionModel.countDocuments(filter)]);
  ok(res, items, pageMeta(q, total));
}));
aiRouter.post('/interactions/:id/feedback', authorize('ai:use'), validate({ params: z.object({ id: oid }), body: z.object({ rating: z.enum(['up', 'down']), note: z.string().max(500).optional() }) }), h(async (req, res) => {
  const r = await AiInteractionModel.updateOne({ _id: req.params.id, organizationId: req.auth!.orgId }, { feedback: { rating: req.body.rating, note: req.body.note, by: req.auth!.userId, at: new Date() } });
  if (!r.matchedCount) throw NotFound('Interaction');
  if (req.body.rating === 'down') await unlearnAnswer(req.auth!.orgId, req.params.id as string);
  ok(res, { saved: true });
}));
aiRouter.get('/stats', authorize('analytics:read'), validate({ query: z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }) }), h(async (req, res) => ok(res, await aiStats(req.auth!.orgId, req.vquery.days))));
