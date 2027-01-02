import { Types } from 'mongoose';
import type { Step } from './workflow.types';
import { postJson, resolveWebhookTarget } from './webhook.client';
import { CustomerModel, LEAD_STATUSES } from '../customers/customer.model';
import { UserModel } from '../users/user.model';
import { logActivity } from '../customers/activity.service';
import { queueWhatsAppMessage } from '../whatsapp/whatsapp.service';
import { queueEmail } from '../email/sending/email.service';
import { createTask } from '../crm/crm.service';
import { notify } from '../notifications/notifications.service';
import { requestApproval } from '../approvals/approvals.service';
import { chatJson } from '../ai/ai.client';
import { changedMeanwhile, generateSupportAnswer, historyFor } from '../ai/support.service';
import { messageTextForAi } from '../ai/media-understanding';
import { ConversationModel } from '../conversations/conversation.model';
import { MessageModel } from '../conversations/message.model';
import { WorkflowRunModel } from './workflow.model';
import { AiInteractionModel } from '../ai/ai-interaction.model';
import { escalateConversation } from '../conversations/conversations.service';
import { createGenerated, submitContent } from '../ai-marketing/marketing.service';
import { createPost, submitPost } from '../social/social.service';
import { renderTemplate, customerTemplateVars, escapeHtml } from '../../common/utils/template';
import { BadRequest, Unprocessable } from '../../common/errors';
import { redis } from '../../database/redis';
import { bus, type WfOrigin } from '../../events/bus';

export type LeanCustomer = Record<string, any> & { _id: Types.ObjectId; fullName: string; tags?: string[]; assignedTo?: Types.ObjectId }; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface ExecContext {
  orgId: string;
  runId: string;
  workflowId: string;
  workflowName: string;
  /** User the workflow acts on behalf of (publisher) for resources that need an owner. */
  actorId?: string;
  customer: LeanCustomer | null;
  trigger: Record<string, unknown>;
  vars: Record<string, unknown>;
  origin: WfOrigin;
  /** Starts a child workflow (injected by the engine to avoid a module cycle). */
  startChild: (workflowId: string, stepId: string) => Promise<{ runId?: string; skipped?: string }>;
}

export interface ActionResult {
  output?: unknown;
  vars?: Record<string, unknown>;
  /** Override the successor (branch, approval). undefined = default successor, null = end. */
  next?: string | null;
  pause?: { kind: 'wait'; until: Date } | { kind: 'approval'; approvalId: string };
  /** Step did nothing on purpose (e.g. policy blocked a message). */
  skipped?: string;
}

export const templateVars = (ctx: Pick<ExecContext, 'customer' | 'trigger' | 'vars' | 'runId' | 'workflowName'>) => ({
  ...(ctx.customer ? customerTemplateVars(ctx.customer as never) : { customer: {} }),
  trigger: ctx.trigger, vars: ctx.vars, workflow: { name: ctx.workflowName }, run: { id: ctx.runId },
});
const render = (ctx: ExecContext, s: string) => renderTemplate(s, templateVars(ctx));
const renderHtml = (ctx: ExecContext, s: string) => renderTemplate(s, templateVars(ctx), escapeHtml);

/**
 * The chat an AI answer goes to, when the workflow was started by a customer's WhatsApp message: what was said before, and a
 * reason not to answer (a person is handling it, or it was answered already).
 */
const openChat = async (ctx: ExecContext) => {
  const { conversationId, messageId } = ctx.trigger;
  if (typeof conversationId !== 'string' || typeof messageId !== 'string') return null;
  const chat = { conversationId, messageId, earlier: [] as string[], history: [] as Awaited<ReturnType<typeof historyFor>>, skip: undefined as string | undefined, message: await MessageModel.findOne({ _id: messageId, organizationId: ctx.orgId }).select('_id body type media').lean() };
  const convo = await ConversationModel.findOne({ _id: conversationId, organizationId: ctx.orgId }).select('mode').lean();
  if (!convo) return null;
  if (convo.mode !== 'ai') return { ...chat, skip: HUMAN };
  if (chat.message?.type === 'reaction') return { ...chat, skip: 'A reaction needs no answer' };
  const replied = { conversationId, direction: 'outbound' as const, source: { $in: ['agent' as const, 'ai' as const] }, workflowRunId: { $ne: new Types.ObjectId(ctx.runId) } };
  if (await MessageModel.exists({ ...replied, _id: { $gt: messageId } })) return { ...chat, skip: 'This message was already answered' };
  const last = await MessageModel.findOne({ ...replied, _id: { $lt: messageId } }).sort({ _id: -1 }).select('_id').lean();
  const open = await MessageModel.find({ conversationId, direction: 'inbound', type: 'text', _id: { $lt: messageId, ...(last ? { $gt: last._id } : {}) }, createdAt: { $gte: new Date(Date.now() - 10 * 60_000) } }).sort({ _id: -1 }).limit(4).select('_id body').lean();
  chat.earlier = open.reverse().map((m) => String(m.body ?? '').trim()).filter(Boolean);
  chat.history = await historyFor(conversationId, [messageId, ...open.map((m) => String(m._id))]);
  return chat;
};
const HUMAN = 'A person on your team is handling this conversation';

/** Checked again once the answer is written. A newer message is left to its own run of this workflow, which answers both. */
const stillMine = async (ctx: ExecContext, chat: { conversationId: string; messageId: string }) => {
  const changed = await changedMeanwhile(chat.conversationId, chat.messageId);
  if (changed === 'human_mode') return HUMAN;
  if (changed !== 'superseded') return undefined;
  const newer = await MessageModel.find({ conversationId: chat.conversationId, direction: 'inbound', _id: { $gt: chat.messageId } }).select('_id').limit(20).lean();
  const own = await WorkflowRunModel.exists({ workflowId: ctx.workflowId, customerId: ctx.customer?._id, 'trigger.payload.messageId': { $in: newer.map((m) => String(m._id)) }, status: { $nin: ['failed', 'cancelled'] } });
  return own ? 'The customer wrote again: the newer message is answered instead' : undefined;
};

const needCustomer = (ctx: ExecContext) => {
  if (!ctx.customer) throw Unprocessable('This step needs a customer, but the run has none');
  return ctx.customer;
};
const idem = (ctx: ExecContext, step: Step) => `wf-${ctx.runId}-${step.id}`;
const wfEventOrigin = (ctx: ExecContext): WfOrigin => ({ depth: ctx.origin.depth + 1, chain: [...ctx.origin.chain], runId: ctx.runId });
const activity = (ctx: ExecContext, title: string, body?: string) =>
  ctx.customer ? logActivity({ organizationId: ctx.orgId, customerId: String(ctx.customer._id), type: 'workflow', title, body, refType: 'workflow_run', refId: ctx.runId }) : Promise.resolve();

const messageResult = (r: { message: unknown; duplicate?: boolean; blocked?: boolean; reason?: string }): ActionResult => {
  const m = r.message as { _id: unknown; status: string } | null;
  const output = { messageId: m ? String(m._id) : undefined, status: m?.status, duplicate: !!r.duplicate };
  return r.blocked ? { output, skipped: `Not sent: ${r.reason}` } : { output };
};

const truncate = (v: unknown, max = 8000): unknown => {
  const s = typeof v === 'string' ? v : JSON.stringify(v ?? null);
  if (s.length <= max) return v;
  return `${s.slice(0, max)}… (truncated)`;
};

type Exec<T extends Step['type']> = (ctx: ExecContext, step: Extract<Step, { type: T }>) => Promise<ActionResult>;
const executors: { [K in Step['type']]: Exec<K> } = {
  send_whatsapp_template: async (ctx, step) => {
    const c = needCustomer(ctx);
    const params = step.config.bodyParams.map((p) => ({ type: 'text', text: render(ctx, p) || '-' }));
    const r = await queueWhatsAppMessage({
      organizationId: ctx.orgId, customerId: String(c._id), source: 'workflow', purpose: step.config.purpose, workflowRunId: ctx.runId,
      idempotencyKey: idem(ctx, step), personalize: false,
      message: { type: 'template', template: { name: step.config.templateName, language: step.config.language, components: params.length ? [{ type: 'body', parameters: params }] : [] } },
    });
    return messageResult(r);
  },

  send_whatsapp_text: async (ctx, step) => {
    const c = needCustomer(ctx);
    const r = await queueWhatsAppMessage({
      organizationId: ctx.orgId, customerId: String(c._id), source: 'workflow', purpose: step.config.purpose, workflowRunId: ctx.runId,
      idempotencyKey: idem(ctx, step), personalize: false, message: { type: 'text', text: render(ctx, step.config.text) },
    });
    return messageResult(r);
  },

  send_email: async (ctx, step) => {
    const c = needCustomer(ctx);
    const r = await queueEmail({
      organizationId: ctx.orgId, customerId: String(c._id), source: 'workflow', purpose: step.config.purpose, workflowRunId: ctx.runId,
      idempotencyKey: idem(ctx, step), accountKey: step.config.accountKey, subject: render(ctx, step.config.subject), html: renderHtml(ctx, step.config.html),
    });
    return messageResult(r);
  },

  generate_ai_response: async (ctx, step) => {
    const chat = step.config.mode === 'send_if_confident' ? await openChat(ctx) : null;
    if (chat?.skip) return { skipped: chat.skip, output: { action: 'skipped', reason: chat.skip } };
    // A voice note, photo or document has no text of its own: it is transcribed or described first.
    const input = render(ctx, step.config.input).trim() || (chat?.message ? ((await messageTextForAi(ctx.orgId, chat.message)) ?? '').trim() : '');
    if (!input) throw Unprocessable('Nothing to answer: the input is empty');
    // Messages sent just before this one and still without an answer are answered together with it.
    const question = [...(chat?.earlier ?? []), input].join('\n');
    const a = await generateSupportAnswer(ctx.orgId, question, chat?.history ?? [], { customerName: chat ? ctx.customer?.fullName : undefined });
    const late = chat ? await stillMine(ctx, chat) : undefined;
    if (late) return { skipped: late, output: { action: 'skipped', reason: late } };
    const vars = { aiReply: a.reply, aiIntent: a.intent, aiConfidence: a.confidence, aiEscalate: a.escalate };
    const conversationId = typeof ctx.trigger.conversationId === 'string' ? ctx.trigger.conversationId : undefined;
    let action: 'drafted' | 'auto_sent' | 'escalated' | 'blocked' = 'drafted';
    let sent: ActionResult | undefined;
    if (step.config.mode === 'send_if_confident') {
      if (a.escalate) {
        action = 'escalated';
        if (conversationId) await escalateConversation(ctx.orgId, conversationId, a.escalationReason ?? 'AI escalation from workflow', { messageId: chat?.messageId });
      } else {
        const c = needCustomer(ctx);
        sent = messageResult(await queueWhatsAppMessage({
          organizationId: ctx.orgId, customerId: String(c._id), source: 'ai', purpose: 'service', workflowRunId: ctx.runId, idempotencyKey: idem(ctx, step),
          personalize: false, message: { type: 'text', text: a.reply }, ai: { confidence: a.confidence, intent: a.intent, sources: a.sources.map((s) => s.documentId) },
        }));
        action = sent.skipped ? 'blocked' : 'auto_sent';
      }
    }
    await AiInteractionModel.create({
      organizationId: ctx.orgId, kind: action === 'auto_sent' ? 'support_reply' : 'support_draft', conversationId, customerId: ctx.customer?._id,
      input: question.slice(0, 8000), output: a.reply, intent: a.intent, confidence: a.confidence, retrievalScore: a.retrievalScore, sources: a.sources,
      escalated: a.escalate, escalationReason: a.escalationReason, action, model: a.model, usage: a.usage, latencyMs: a.latencyMs,
    });
    return { vars, output: { action, intent: a.intent, confidence: a.confidence, escalate: a.escalate, reason: a.escalationReason, message: sent?.output }, skipped: sent?.skipped };
  },

  generate_marketing_content: async (ctx, step) => {
    if (!ctx.actorId) throw Unprocessable('Workflow has no publishing user to own generated content');
    const brief = Object.fromEntries(Object.entries(step.config.brief).map(([k, v]) => [k, render(ctx, String(v ?? ''))]));
    const doc = await createGenerated(ctx.orgId, ctx.actorId, step.config.contentType, brief, step.config.title ? render(ctx, step.config.title) : undefined);
    const v = doc.versions.find((x) => x.n === doc.currentVersion)!;
    const body = [v.body, v.cta, v.hashtags?.length ? v.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ') : ''].filter(Boolean).join('\n\n');
    let approval: unknown;
    if (step.config.submitForApproval) approval = await submitContent(ctx.orgId, String(doc._id), ctx.actorId);
    return {
      vars: { marketingContentId: String(doc._id), marketingTitle: doc.title, marketingSubject: v.subject, marketingBody: body },
      output: { contentId: String(doc._id), title: doc.title, warnings: v.warnings, submitted: !!approval },
    };
  },

  publish_social_post: async (ctx, step) => {
    if (!ctx.actorId) throw Unprocessable('Workflow has no publishing user to own the post');
    const scheduledAt = step.config.scheduleInHours ? new Date(Date.now() + step.config.scheduleInHours * 3600_000) : undefined;
    const post = await createPost(ctx.orgId, ctx.actorId, {
      text: render(ctx, step.config.text).trim(), mediaUrl: step.config.mediaUrl ? render(ctx, step.config.mediaUrl) : undefined,
      link: step.config.link ? render(ctx, step.config.link) : undefined, targets: step.config.targets, scheduledAt,
    });
    const r = await submitPost(ctx.orgId, String(post._id), ctx.actorId, { scheduledAt });
    return { vars: { socialPostId: String(post._id) }, output: { postId: String(post._id), status: r.post.status, approvalRequired: r.approvalRequired } };
  },

  create_task: async (ctx, step) => {
    const c = ctx.customer;
    const assignedTo = step.config.assignTo === 'user' ? step.config.userId : step.config.assignTo === 'owner' && c?.assignedTo ? String(c.assignedTo) : undefined;
    const t = await createTask(ctx.orgId, undefined, {
      customerId: c ? String(c._id) : undefined, title: render(ctx, step.config.title).slice(0, 200), description: step.config.description ? render(ctx, step.config.description) : undefined,
      type: step.config.taskType, dueAt: step.config.dueInHours !== undefined ? new Date(Date.now() + step.config.dueInHours * 3600_000) : undefined, assignedTo,
    }, 'workflow');
    return { output: { taskId: String(t._id), assignedTo: assignedTo ?? null }, vars: { taskId: String(t._id) } };
  },

  assign_owner: async (ctx, step) => {
    const c = needCustomer(ctx);
    let userId: string;
    if (step.config.mode === 'user') {
      const u = await UserModel.findOne({ _id: step.config.userId, organizationId: ctx.orgId, status: 'active' }).select('_id').lean();
      if (!u) throw Unprocessable('Selected user is not an active member of the organization');
      userId = String(u._id);
    } else {
      const users = await UserModel.find({ organizationId: ctx.orgId, status: 'active', role: { $in: step.config.roles } }).select('_id').sort({ _id: 1 }).lean();
      if (!users.length) throw Unprocessable(`No active users with role ${step.config.roles.join(' / ')} to assign`);
      const n = await redis().incr(`wf:rr:${ctx.workflowId}:${step.id}`);
      userId = String(users[(n - 1) % users.length]!._id);
    }
    await CustomerModel.updateOne({ _id: c._id, organizationId: ctx.orgId }, { assignedTo: new Types.ObjectId(userId), lastActivityAt: new Date() });
    c.assignedTo = new Types.ObjectId(userId);
    await logActivity({ organizationId: ctx.orgId, customerId: String(c._id), type: 'assigned', title: `Assigned by workflow "${ctx.workflowName}"`, metadata: { assignedTo: userId }, refType: 'workflow_run', refId: ctx.runId });
    await notify({ organizationId: ctx.orgId, userIds: [userId], category: 'system', title: `Customer assigned to you: ${c.fullName}`, link: `/customers/${c._id}`, dedupeKey: `wf-assign-${ctx.runId}-${step.id}` });
    bus.emit('customer.updated', { organizationId: ctx.orgId, customerId: String(c._id), changes: ['assignedTo'], _wf: wfEventOrigin(ctx) });
    return { output: { assignedTo: userId }, vars: { assignedTo: userId } };
  },

  add_tag: async (ctx, step) => {
    const c = needCustomer(ctx);
    const added = step.config.tags.filter((t) => !(c.tags ?? []).includes(t));
    if (!added.length) return { output: { added: [] }, skipped: 'Customer already has these tags' };
    await CustomerModel.updateOne({ _id: c._id, organizationId: ctx.orgId }, { $addToSet: { tags: { $each: added } } });
    c.tags = [...(c.tags ?? []), ...added];
    await activity(ctx, `Tags added by workflow "${ctx.workflowName}"`, added.join(', '));
    bus.emit('tag.added', { organizationId: ctx.orgId, customerId: String(c._id), tags: added, _wf: wfEventOrigin(ctx) });
    return { output: { added } };
  },

  remove_tag: async (ctx, step) => {
    const c = needCustomer(ctx);
    const removed = step.config.tags.filter((t) => (c.tags ?? []).includes(t));
    if (!removed.length) return { output: { removed: [] }, skipped: 'Customer has none of these tags' };
    await CustomerModel.updateOne({ _id: c._id, organizationId: ctx.orgId }, { $pull: { tags: { $in: removed } } });
    c.tags = (c.tags ?? []).filter((t) => !removed.includes(t));
    await activity(ctx, `Tags removed by workflow "${ctx.workflowName}"`, removed.join(', '));
    return { output: { removed } };
  },

  update_field: async (ctx, step) => {
    const c = needCustomer(ctx);
    let value: unknown = render(ctx, step.config.value).trim();
    const f = step.config.field;
    if (f === 'leadStatus' && !(LEAD_STATUSES as readonly string[]).includes(String(value))) throw Unprocessable(`"${value}" is not a valid lead status`);
    if (f === 'country') { value = String(value).toUpperCase(); if (!/^[A-Z]{2}$/.test(String(value))) throw Unprocessable('Country must be a 2-letter ISO code'); }
    const update = value === '' && f.startsWith('customFields.') ? { $unset: { [f]: 1 } } : { $set: { [f]: value, lastActivityAt: new Date() } };
    await CustomerModel.updateOne({ _id: c._id, organizationId: ctx.orgId }, update, { runValidators: true });
    await activity(ctx, `Updated by workflow "${ctx.workflowName}"`, `${f} = ${String(value).slice(0, 200)}`);
    bus.emit('customer.updated', { organizationId: ctx.orgId, customerId: String(c._id), changes: [f], _wf: wfEventOrigin(ctx) });
    return { output: { field: f, value } };
  },

  wait: async (_ctx, step) => {
    const ms = step.config.amount * { minutes: 60_000, hours: 3_600_000, days: 86_400_000 }[step.config.unit];
    const until = new Date(Date.now() + ms);
    return { pause: { kind: 'wait', until }, output: { until } };
  },

  branch: async () => { throw new Error('branch is evaluated by the engine'); },

  ai_classify: async (ctx, step) => {
    const text = render(ctx, step.config.input).trim();
    if (!text) return { vars: { classification: 'unknown', classificationConfidence: 0 }, skipped: 'Nothing to classify', output: { label: 'unknown' } };
    const labels = step.config.labels;
    const r = await chatJson<{ label?: string; confidence?: number }>(ctx.orgId, [
      { role: 'system', content: `You classify customer messages for a business. Choose exactly one label from: ${JSON.stringify(labels)}. ${step.config.instructions ?? ''}\nRespond as JSON: {"label": "<one of the labels>", "confidence": <0..1>}` },
      { role: 'user', content: text.slice(0, 4000) },
    ], { temperature: 0, maxTokens: 60 });
    const label = labels.find((l) => l.toLowerCase() === String(r.data.label ?? '').toLowerCase()) ?? 'unknown';
    const confidence = Math.max(0, Math.min(1, Number(r.data.confidence ?? 0)));
    return { vars: { classification: label, classificationConfidence: confidence }, output: { label, confidence, model: r.model } };
  },

  notify_team: async (ctx, step) => {
    const userIds = [...(step.config.userIds ?? [])];
    if (step.config.includeOwner && ctx.customer?.assignedTo) userIds.push(String(ctx.customer.assignedTo));
    const roles = step.config.roles?.length ? step.config.roles : undefined;
    const base = { organizationId: ctx.orgId, category: 'system' as const, title: render(ctx, step.config.title).slice(0, 200), body: step.config.body ? render(ctx, step.config.body) : undefined, severity: step.config.severity, link: ctx.customer ? `/customers/${ctx.customer._id}` : `/automation/runs/${ctx.runId}`, dedupeKey: `wf-${ctx.runId}-${step.id}` };
    if (userIds.length) await notify({ ...base, userIds: [...new Set(userIds)] });
    if (roles || !userIds.length) await notify({ ...base, ...(roles ? { roles } : { permission: 'automation:manage' as const }) });
    return { output: { users: userIds.length, roles: roles ?? (userIds.length ? [] : ['automation:manage']) } };
  },

  call_webhook: async (ctx, step) => {
    const target = await resolveWebhookTarget(ctx.orgId, step.config);
    const c = ctx.customer;
    const body = {
      event: ctx.trigger.type ?? 'workflow', workflow: { id: ctx.workflowId, name: ctx.workflowName }, run: { id: ctx.runId, step: step.id },
      customer: step.config.includeCustomer && c ? { id: String(c._id), fullName: c.fullName, email: c.email, phone: c.phone, tags: c.tags, leadStatus: c.leadStatus, country: c.country } : undefined,
      data: step.config.payload ? Object.fromEntries(Object.entries(step.config.payload).map(([k, v]) => [k, render(ctx, v)])) : undefined,
      sentAt: new Date().toISOString(),
    };
    const r = await postJson(target.url, body, { method: step.config.method, secret: target.secret, bearer: target.bearer, idempotencyKey: idem(ctx, step) });
    const host = new URL(target.url).host;
    return { output: { host, status: r.status, response: truncate(r.data, 2000) }, vars: { webhookResponse: r.data && typeof r.data === 'object' && JSON.stringify(r.data).length <= 8000 ? r.data : truncate(r.data, 2000) } };
  },

  request_approval: async (ctx, step) => {
    const a = await requestApproval({
      organizationId: ctx.orgId, type: 'workflow', resourceId: ctx.runId, title: render(ctx, step.config.title).slice(0, 300),
      summary: step.config.summary ? render(ctx, step.config.summary).slice(0, 2000) : `Workflow "${ctx.workflowName}"${ctx.customer ? ` for ${ctx.customer.fullName}` : ''}`,
      snapshot: { workflow: ctx.workflowName, step: step.name ?? step.id, customer: ctx.customer ? { id: String(ctx.customer._id), name: ctx.customer.fullName } : null, vars: truncate(ctx.vars, 4000) },
    });
    return { pause: { kind: 'approval', approvalId: String(a._id) }, output: { approvalId: String(a._id) } };
  },

  run_workflow: async (ctx, step) => {
    if (step.config.workflowId === ctx.workflowId || ctx.origin.chain.includes(step.config.workflowId)) throw Unprocessable('A workflow cannot start itself (directly or through another workflow)');
    const r = await ctx.startChild(step.config.workflowId, step.id);
    if (!r.runId) return { skipped: `Child workflow not started: ${r.skipped}`, output: r };
    return { output: { childRunId: r.runId }, vars: { childRunId: r.runId } };
  },
};

export const executeStep = (ctx: ExecContext, step: Step): Promise<ActionResult> => {
  const fn = executors[step.type] as Exec<typeof step.type>;
  if (!fn) throw BadRequest(`Unknown step type ${step.type}`);
  return fn(ctx, step as never);
};
