import crypto from 'node:crypto';
import type { Job } from 'bullmq';
import { WorkflowModel, WorkflowRunModel } from './workflow.model';
import { nextOf, type Conditions, type Definition, type Step, type Trigger, type TriggerType } from './workflow.types';
import { executeStep, type ExecContext, type LeanCustomer } from './automation.actions';
import { WebhookCallError } from './webhook.client';
import { CustomerModel } from '../customers/customer.model';
import { OrganizationModel } from '../organizations/organization.model';
import { evaluateRules, rulesToMongo, type RuleSet } from '../customer-segments/segment-rules';
import { resolveSegmentRules } from '../customers/customers.service';
import { registerApprovalHandler, cancelApprovalsFor } from '../approvals/approvals.service';
import { notify } from '../notifications/notifications.service';
import { AiProviderError } from '../ai/ai.client';
import { handOverUnanswered } from '../ai/support.service';
import { ConversationModel } from '../conversations/conversation.model';
import { AppError } from '../../common/errors';
import { logger } from '../../common/logger';
import { enqueue, getQueue, QUEUES } from '../../queue/queues';
import { delayJob } from '../../queue/delay-job';
import { bus, type WfOrigin } from '../../events/bus';
import { publishRealtime } from '../../events/realtime';

/** Max workflow-to-workflow hops caused by workflow actions (prevents event storms / infinite loops). */
export const MAX_DEPTH = 3;
const MAX_FANOUT = 5000;
const JOB_BUDGET_MS = 60_000; // hand off to a continuation job well before the queue timeout
const LOCK_MS = 150_000;
const ACTIVE = ['running', 'waiting', 'waiting_approval'] as const;

export interface TriggerEvent {
  organizationId: string;
  type: TriggerType;
  eventKey: string;
  customerId?: string;
  payload: Record<string, unknown>;
  origin?: WfOrigin;
  hookKey?: string;
}

type WorkflowLean = { _id: unknown; name: string; organizationId: unknown; status: string; publishedVersion: number; settings?: { allowReentry?: boolean; reentryCooldownHours?: number }; versions: { version: number; definition: unknown; publishedBy?: unknown }[] };
const publishedOf = (wf: WorkflowLean) => {
  const v = wf.versions.find((x) => x.version === wf.publishedVersion);
  return v ? { version: v.version, definition: v.definition as Definition, publishedBy: v.publishedBy ? String(v.publishedBy) : undefined } : null;
};
const hash = (s: string) => crypto.createHash('sha1').update(s).digest('hex');

// ---------- Condition evaluation ----------
const localNow = (tz: string) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', weekday: 'short' }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday!);
  const pad = (n: string) => n.padStart(2, '0');
  return { hour: Number(parts.hour), weekday, dayOfMonth: Number(parts.day), month: Number(parts.month), date: `${parts.year}-${pad(parts.month!)}-${pad(parts.day!)}` };
};
const orgTz = async (orgId: string) => ((await OrganizationModel.findById(orgId).select('settings.timezone').lean())?.settings?.timezone as string | undefined) || 'UTC';

export const conditionSubject = (customer: LeanCustomer | null, trigger: Record<string, unknown>, vars: Record<string, unknown>, tz: string) => ({
  ...(customer ?? {}), trigger, vars, now: localNow(tz),
});

/**
 * On a customer, lastInboundAt is their last WhatsApp message (it decides WhatsApp's 24-hour window). A workflow that asks
 * "did they reply?" means a reply on any channel, so an email counts too.
 */
const withLastReply = async (orgId: string, customer: LeanCustomer | null, conds: Conditions | undefined) => {
  if (!customer || !conds?.conditions.some((c) => c.field === 'lastInboundAt')) return customer;
  const last = await ConversationModel.findOne({ organizationId: orgId, customerId: customer._id, lastInboundAt: { $ne: null } }).sort({ lastInboundAt: -1 }).select('lastInboundAt').lean();
  const times = [customer.lastInboundAt, last?.lastInboundAt].filter(Boolean).map((d) => new Date(d as Date).getTime());
  return times.length ? { ...customer, lastInboundAt: new Date(Math.max(...times)) } : customer;
};

/** A workflow that answers each WhatsApp message with AI and never pauses: every message needs its own run, also when two arrive together. */
const answersEachMessage = (def: Definition) => def.trigger.type === 'whatsapp.message_received'
  && def.steps.some((s) => s.type === 'generate_ai_response' && s.config.mode === 'send_if_confident')
  && !def.steps.some((s) => s.type === 'wait' || s.type === 'request_approval');

export const conditionsMatch = async (orgId: string, conds: Conditions | undefined, subject: Record<string, unknown>, customerId?: string) => {
  if (!conds) return true;
  if (!evaluateRules(subject, { match: conds.match, conditions: conds.conditions } as RuleSet)) return false;
  if (conds.segmentId) {
    if (!customerId) return false;
    const rules = await resolveSegmentRules(orgId, conds.segmentId);
    return !!(await CustomerModel.exists({ _id: customerId, organizationId: orgId, ...rulesToMongo(rules) }));
  }
  return true;
};

// ---------- Trigger matching ----------
export const triggerMatches = (t: Trigger, e: TriggerEvent): boolean => {
  const p = e.payload;
  switch (t.type) {
    case 'customer.created': return !t.config.source || t.config.source === p.source;
    case 'customer.updated': return !t.config.fields?.length || (p.changes as string[] | undefined ?? []).some((f) => t.config.fields!.includes(f));
    case 'tag.added': return (p.tags as string[] | undefined ?? []).includes(t.config.tag);
    case 'whatsapp.message_received': {
      if (!t.config.keywords?.length) return true;
      const text = String(p.text ?? '').toLowerCase();
      return t.config.keywords.some((k) => new RegExp(`(^|[^\\p{L}\\p{N}])${k.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u').test(text));
    }
    case 'email.event': return !t.config.events?.length || t.config.events.includes(p.event as never);
    case 'campaign.scheduled':
    case 'campaign.completed': return !t.config.campaignId || t.config.campaignId === p.campaignId;
    case 'custom.event': return t.config.name === p.name;
    case 'customers.imported':
    case 'form.submitted':
    case 'webhook.received':
    case 'schedule':
    case 'manual': return true;
  }
};

/** Bus handler side: cheap pre-check, then a durable trigger job (deduped per event). */
export const enqueueTrigger = async (e: TriggerEvent) => {
  if (e.origin && e.origin.depth >= MAX_DEPTH) return;
  const any = await WorkflowModel.exists({ organizationId: e.organizationId, status: 'active', triggerType: e.type, ...(e.hookKey ? { hookKey: e.hookKey } : {}) });
  if (!any) return;
  await enqueue(QUEUES.workflows, 'trigger', e, { idempotencyKey: `wft-${hash(`${e.organizationId}|${e.type}|${e.eventKey}`)}` });
};

/** Trigger job: find matching active workflows and start runs (fan-out for imports). */
export const processTrigger = async (e: TriggerEvent) => {
  const wfs = await WorkflowModel.find({ organizationId: e.organizationId, status: 'active', triggerType: e.type, ...(e.hookKey ? { hookKey: e.hookKey } : {}) }).lean<WorkflowLean[]>();
  let started = 0;
  for (const wf of wfs) {
    const pub = publishedOf(wf);
    if (!pub || !triggerMatches(pub.definition.trigger, e)) continue;
    const wfId = String(wf._id);
    if (e.origin?.chain.includes(wfId)) continue; // never re-trigger a workflow from its own actions
    const t = pub.definition.trigger;
    if (t.type === 'customers.imported' && t.config.mode === 'per_customer') {
      for (const cid of (e.payload.customerIds as string[] | undefined ?? []).slice(0, MAX_FANOUT)) {
        const r = await startRun(wf, { customerId: cid, triggerType: e.type, eventKey: `${e.eventKey}:${cid}`, payload: { importId: e.payload.importId }, origin: e.origin });
        if (r.run) started++;
      }
      continue;
    }
    const r = await startRun(wf, { customerId: e.customerId, triggerType: e.type, eventKey: e.eventKey, payload: e.payload, origin: e.origin });
    if (r.run) started++;
  }
  return { workflows: wfs.length, started };
};

// ---------- Starting runs ----------
export interface StartOpts { customerId?: string; triggerType: string; eventKey: string; payload: Record<string, unknown>; origin?: WfOrigin; startedBy?: string; parentRunId?: string; manual?: boolean }

const stripPayload = (p: Record<string, unknown>) => {
  const s = JSON.stringify(p ?? {});
  return s.length > 16_000 ? { truncated: true, preview: s.slice(0, 16_000) } : p;
};

export const startRun = async (wf: WorkflowLean, o: StartOpts): Promise<{ run?: { _id: unknown }; skipped?: string }> => {
  const pub = publishedOf(wf);
  if (!pub) return { skipped: 'not_published' };
  const orgId = String(wf.organizationId);
  const wfId = String(wf._id);
  const def = pub.definition;
  let customer: LeanCustomer | null = null;
  if (o.customerId) {
    customer = await CustomerModel.findOne({ _id: o.customerId, organizationId: orgId, archivedAt: null }).lean<LeanCustomer>({ flattenMaps: true });
    if (!customer) return { skipped: 'customer_not_found' };
    if (!answersEachMessage(def) && await WorkflowRunModel.exists({ workflowId: wfId, customerId: o.customerId, status: { $in: ACTIVE } })) return { skipped: 'already_in_progress' };
    if (!o.manual) {
      const s = wf.settings ?? {};
      const prior = s.allowReentry
        ? await WorkflowRunModel.exists({ workflowId: wfId, customerId: o.customerId, createdAt: { $gte: new Date(Date.now() - (s.reentryCooldownHours ?? 24) * 3600_000) } })
        : await WorkflowRunModel.exists({ workflowId: wfId, customerId: o.customerId });
      if (prior) return { skipped: s.allowReentry ? 'reentry_cooldown' : 'already_entered' };
    }
  }
  const payload = { type: o.triggerType, ...o.payload };
  const subject = conditionSubject(await withLastReply(orgId, customer, def.conditions), payload, {}, await orgTz(orgId));
  if (!(await conditionsMatch(orgId, def.conditions, subject, o.customerId))) return { skipped: 'conditions_not_met' };
  const first = def.steps[0];
  if (!first) return { skipped: 'no_steps' };
  const depth = o.origin ? o.origin.depth + 1 : 0;
  let run;
  try {
    run = await new WorkflowRunModel({
      organizationId: orgId, workflowId: wfId, workflowName: wf.name, version: pub.version, definition: def, customerId: o.customerId,
      trigger: { type: o.triggerType, eventKey: o.eventKey, payload: stripPayload(payload) }, idempotencyKey: o.eventKey,
      status: 'running', currentStepId: first.id, depth, chain: [...(o.origin?.chain ?? []), wfId], parentRunId: o.parentRunId, startedBy: o.startedBy,
    }).save();
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return { skipped: 'duplicate_event' };
    throw err;
  }
  await WorkflowModel.updateOne({ _id: wfId }, { $inc: { 'stats.runs': 1 }, $set: { 'stats.lastRunAt': new Date() } });
  await enqueue(QUEUES.workflows, 'step', { organizationId: orgId, runId: String(run._id), stepId: first.id }, { idempotencyKey: `wfr-${run._id}-start` });
  await publishRealtime(orgId, 'workflow.run_updated', { runId: String(run._id), workflowId: wfId, status: 'running' });
  return { run };
};

// ---------- Executing ----------
export interface StepJob { organizationId: string; runId: string; stepId: string; resume?: 'wait' | 'approval'; decision?: string; retry?: boolean }

const isRetryable = (err: unknown) => {
  if (err instanceof WebhookCallError || err instanceof AiProviderError) return err.retryable;
  if (err instanceof AppError) return err.statusCode >= 500;
  return true; // network / database / unexpected errors
};
const errMessage = (err: unknown) => (err instanceof AppError && err.details && typeof err.details === 'object' && 'errors' in err.details ? `${err.message}: ${(err.details as { errors: string[] }).errors.join('; ')}` : (err as Error).message) ?? String(err);

type RunDoc = { _id: unknown; organizationId: unknown; workflowId: unknown; workflowName?: string; definition: Definition; customerId?: unknown; trigger: { type: string; payload?: Record<string, unknown> }; vars?: Record<string, unknown>; depth: number; chain: string[]; status: string; currentStepId?: string; retries: number; startedBy?: unknown; approvalId?: unknown };

const finishRun = async (run: RunDoc, status: 'completed' | 'failed' | 'cancelled', extra: Record<string, unknown> = {}) => {
  const r = await WorkflowRunModel.updateOne({ _id: run._id, status: 'running' }, { $set: { status, finishedAt: new Date(), lockedUntil: null, ...extra } });
  if (!r.modifiedCount) return false;
  if (status !== 'cancelled') await WorkflowModel.updateOne({ _id: run.workflowId }, { $inc: { [`stats.${status}`]: 1 } });
  await publishRealtime(String(run.organizationId), 'workflow.run_updated', { runId: String(run._id), workflowId: String(run.workflowId), status });
  return true;
};

const failRun = async (run: RunDoc, step: Step, message: string) => {
  if (!(await finishRun(run, 'failed', { error: message.slice(0, 2000), failedStepId: step.id, currentStepId: step.id }))) return;
  const orgId = String(run.organizationId);
  await notify({
    organizationId: orgId, category: 'failures', severity: 'error', permission: 'automation:manage',
    title: `Workflow failed: ${run.workflowName}`, body: `Step "${step.name ?? step.id}" failed: ${message.slice(0, 300)}`,
    link: `/automation/runs/${run._id}`, dedupeKey: `wf-run-failed-${run._id}-${run.retries}`,
  });
  // The AI could not answer a customer's message: nobody else will, so the team takes over.
  const { conversationId, messageId } = (run.trigger.payload ?? {}) as { conversationId?: unknown; messageId?: unknown };
  if (answersEachMessage(run.definition) && typeof conversationId === 'string' && typeof messageId === 'string') {
    await handOverUnanswered(orgId, conversationId, messageId, `AI unavailable: ${message.slice(0, 300)}`).catch((err) => logger.error({ err, runId: String(run._id) }, 'Hand-over after a failed workflow did not work'));
  }
  // Lets "failed automation" workflows react (template E). Chain guard stops a failing handler from looping.
  bus.emit('custom.event', {
    organizationId: orgId, name: 'workflow.failed', eventId: `${run._id}:${run.retries}`, customerId: run.customerId ? String(run.customerId) : undefined,
    payload: { workflowId: String(run.workflowId), workflowName: run.workflowName, runId: String(run._id), stepId: step.id, error: message.slice(0, 500) },
    _wf: { depth: run.depth, chain: run.chain, runId: String(run._id) },
  });
};

/** Step job: executes steps from job.stepId until the run ends, pauses (wait/approval) or the time budget is used. */
export const processStep = async (job: Job<StepJob>, token?: string) => {
  const { runId, stepId } = job.data;
  const now = new Date();
  // Resume jobs must match the exact paused step (stale resumes are ignored). Other jobs (start, continuation,
  // BullMQ retries, manual retry) continue from wherever the run's persisted cursor is.
  const statusFilter: { status: string; currentStepId?: string } = job.data.resume === 'wait' ? { status: 'waiting', currentStepId: stepId } : job.data.resume === 'approval' ? { status: 'waiting_approval', currentStepId: stepId } : { status: 'running' };
  const claimed = await WorkflowRunModel.findOneAndUpdate(
    { _id: runId, ...statusFilter, $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] } as Record<string, unknown>,
    { $set: { lockedUntil: new Date(now.getTime() + LOCK_MS), status: 'running' }, $unset: { resumeAt: 1 } },
    { returnDocument: 'after' },
  ).lean<RunDoc>();
  if (!claimed) {
    const cur = await WorkflowRunModel.findById(runId).select('status currentStepId lockedUntil').lean();
    if (!cur || cur.status !== statusFilter.status || (job.data.resume && cur.currentStepId !== stepId)) return { skipped: cur?.status ?? 'missing' };
    // Usually left locked by a server that stopped in the middle. Wait for the lock to end: the normal retries are over
    // before that, and the run would then stay "running" forever.
    if (token && cur.lockedUntil) return delayJob(QUEUES.workflows, `wfr-${runId}`, job, token, Math.max(Date.now(), cur.lockedUntil.getTime()) + 1000);
    throw new Error('Run is being processed by another worker; will retry');
  }
  const run = claimed;
  const orgId = String(run.organizationId);
  const def = run.definition;
  const byId = new Map(def.steps.map((s) => [s.id, s]));
  const wf = await WorkflowModel.findById(run.workflowId).select('versions.version versions.publishedBy').lean();
  const actorId = run.startedBy ? String(run.startedBy) : wf?.versions?.find((v) => v.version === (run as unknown as { version: number }).version)?.publishedBy?.toString();
  const customer = run.customerId ? await CustomerModel.findOne({ _id: run.customerId, organizationId: orgId }).lean<LeanCustomer>({ flattenMaps: true }) : null;
  const tz = await orgTz(orgId);
  const vars: Record<string, unknown> = { ...(run.vars ?? {}) };
  const trigger = { ...(run.trigger.payload ?? {}), type: run.trigger.type };
  const ctx: ExecContext = {
    orgId, runId: String(run._id), workflowId: String(run.workflowId), workflowName: run.workflowName ?? 'Workflow', actorId, customer, trigger, vars,
    origin: { depth: run.depth, chain: run.chain, runId: String(run._id) },
    startChild: async (childId, sid) => {
      const child = await WorkflowModel.findOne({ _id: childId, organizationId: orgId, status: 'active' }).lean<WorkflowLean>();
      if (!child) return { skipped: 'workflow_not_active' };
      if (run.depth + 1 >= MAX_DEPTH) return { skipped: 'max_depth' };
      const r = await startRun(child, { customerId: customer ? String(customer._id) : undefined, triggerType: 'workflow', eventKey: `run:${run._id}:${sid}`, payload: { parentRunId: String(run._id), parentWorkflow: run.workflowName }, origin: ctx.origin, parentRunId: String(run._id), manual: true });
      return { runId: r.run ? String(r.run._id) : undefined, skipped: r.skipped };
    },
  };

  /**
   * Once the pause itself is behind us, this job is an ordinary one: a retry must continue from the saved cursor.
   * Still marked as a resume, it would look for a paused run, find a running one, and leave that run stuck forever.
   */
  const resumed = () => job.updateData({ ...job.data, resume: undefined, decision: undefined });

  /** Persists progress only while the run is still ours and running (cancellation wins). */
  const persist = async (set: Record<string, unknown>, log?: Record<string, unknown>) => {
    const r = await WorkflowRunModel.updateOne({ _id: run._id, status: 'running' }, { $set: { ...set, vars }, ...(log ? { $push: { steps: log } } : {}) });
    return r.matchedCount > 0;
  };

  let current: string | null = job.data.resume ? stepId : run.currentStepId ?? stepId;
  let resume = job.data.resume;
  const started = Date.now();
  const attempt = job.attemptsMade + 1;
  const lastAttempt = attempt >= (job.opts.attempts ?? 1);

  while (current) {
    const step = byId.get(current);
    if (!step) { await finishRun(run, 'failed', { error: `Unknown step "${current}"`, failedStepId: current }); return { failed: current }; }

    // Resuming a paused step: record its outcome and move on.
    if (resume) {
      const r = resume; resume = undefined;
      if (r === 'wait') {
        const nxt = nextOf(def.steps, step);
        if (!(await persist({ currentStepId: nxt }, { stepId: step.id, type: step.type, name: step.name, status: 'success', output: { resumedAt: new Date() }, startedAt: new Date(), finishedAt: new Date() }))) return { stopped: true };
        await resumed();
        current = nxt; continue;
      }
      const decision = job.data.decision;
      const approved = decision === 'approved';
      const nxt = approved ? nextOf(def.steps, step) : step.type === 'request_approval' && step.onRejected !== undefined ? step.onRejected : undefined;
      if (!(await persist({ currentStepId: nxt ?? step.id }, { stepId: step.id, type: step.type, name: step.name, status: approved ? 'success' : 'skipped', output: { decision }, startedAt: new Date(), finishedAt: new Date() }))) return { stopped: true };
      if (nxt === undefined) { await finishRun(run, 'cancelled', { error: `Stopped: approval ${String(decision).replace('_', ' ')}` }); return { stopped: 'rejected' }; }
      await resumed();
      current = nxt; continue;
    }

    // Hand off to a continuation job if this one has run long (keeps well inside the queue timeout).
    if (Date.now() - started > JOB_BUDGET_MS) {
      if (!(await persist({ currentStepId: step.id, lockedUntil: null }))) return { stopped: true };
      await enqueue(QUEUES.workflows, 'step', { organizationId: orgId, runId: String(run._id), stepId: step.id }, { idempotencyKey: `wfr-${run._id}-c${run.retries}-${step.id}` });
      return { continued: step.id };
    }

    const t0 = new Date();
    try {
      let next: string | null;
      let log: Record<string, unknown>;
      if (step.type === 'branch') {
        const ok = await conditionsMatch(orgId, step.config, conditionSubject(await withLastReply(orgId, customer, step.config), trigger, vars, tz), customer ? String(customer._id) : undefined);
        const target = ok ? step.onTrue : step.onFalse;
        next = target === undefined ? nextOf(def.steps, step) : target;
        log = { stepId: step.id, type: step.type, name: step.name, status: 'success', output: { result: ok, next }, attempt, startedAt: t0, finishedAt: new Date() };
      } else {
        const res = await executeStep(ctx, step);
        Object.assign(vars, res.vars ?? {});
        if (res.pause) {
          const pauseLog = { stepId: step.id, type: step.type, name: step.name, status: 'waiting', output: res.output, attempt, startedAt: t0 };
          if (res.pause.kind === 'wait') {
            if (!(await persist({ status: 'waiting', currentStepId: step.id, resumeAt: res.pause.until, lockedUntil: null }, pauseLog))) return { stopped: true };
            await enqueue(QUEUES.workflows, 'step', { organizationId: orgId, runId: String(run._id), stepId: step.id, resume: 'wait' }, { delay: Math.max(0, res.pause.until.getTime() - Date.now()), idempotencyKey: `wfr-${run._id}-w${run.retries}-${step.id}` });
          } else {
            if (!(await persist({ status: 'waiting_approval', currentStepId: step.id, approvalId: res.pause.approvalId, lockedUntil: null }, pauseLog))) return { stopped: true };
          }
          await publishRealtime(orgId, 'workflow.run_updated', { runId: String(run._id), status: res.pause.kind === 'wait' ? 'waiting' : 'waiting_approval' });
          return { paused: res.pause.kind, stepId: step.id };
        }
        next = res.next !== undefined ? res.next : nextOf(def.steps, step);
        log = { stepId: step.id, type: step.type, name: step.name, status: res.skipped ? 'skipped' : 'success', output: res.output, error: res.skipped, attempt, startedAt: t0, finishedAt: new Date() };
      }
      if (!(await persist({ currentStepId: next ?? step.id }, log))) return { stopped: true };
      current = next;
    } catch (err) {
      const message = errMessage(err);
      const retryable = isRetryable(err);
      if (retryable && !lastAttempt) {
        await persist({ currentStepId: step.id, lockedUntil: null }, { stepId: step.id, type: step.type, name: step.name, status: 'failed', error: `${message} (attempt ${attempt}, will retry)`, attempt, startedAt: t0, finishedAt: new Date() });
        throw err; // BullMQ retries this job from the same step with backoff
      }
      const log = { stepId: step.id, type: step.type, name: step.name, status: 'failed', error: message, attempt, startedAt: t0, finishedAt: new Date() };
      if (step.continueOnError) {
        const nxt = nextOf(def.steps, step);
        if (!(await persist({ currentStepId: nxt ?? step.id }, log))) return { stopped: true };
        current = nxt; continue;
      }
      await persist({}, log);
      await failRun(run, step, message);
      logger.warn({ runId: String(run._id), step: step.id, err: message }, 'Workflow run failed');
      if (retryable) throw err; // exhausted retries: let the worker dead-letter the job
      return { failed: step.id };
    }
  }
  await finishRun(run, 'completed', { currentStepId: null });
  return { completed: true };
};

// ---------- Control ----------
export const cancelRun = async (orgId: string, runId: string, userId?: string) => {
  const run = await WorkflowRunModel.findOneAndUpdate(
    { _id: runId, organizationId: orgId, status: { $in: ACTIVE } },
    { $set: { status: 'cancelled', finishedAt: new Date(), cancelledBy: userId, lockedUntil: null } },
    { returnDocument: 'after' },
  ).lean();
  if (!run) return null;
  if (run.currentStepId) await getQueue(QUEUES.workflows).remove(`wfr-${runId}-w${run.retries}-${run.currentStepId}`).catch(() => 0);
  await cancelApprovalsFor('workflow', runId);
  await publishRealtime(orgId, 'workflow.run_updated', { runId, status: 'cancelled' });
  return run;
};

/** Safe manual retry: resumes a failed run at the failed step. Message steps are idempotent per run+step. */
export const retryRun = async (orgId: string, runId: string) => {
  const run = await WorkflowRunModel.findOneAndUpdate(
    { _id: runId, organizationId: orgId, status: 'failed' },
    { $set: { status: 'running', lockedUntil: null }, $unset: { error: 1, finishedAt: 1 }, $inc: { retries: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!run) return null;
  const stepId = run.failedStepId ?? run.currentStepId!;
  await WorkflowRunModel.updateOne({ _id: runId }, { $set: { currentStepId: stepId }, $unset: { failedStepId: 1 } });
  await WorkflowModel.updateOne({ _id: run.workflowId, 'stats.failed': { $gt: 0 } }, { $inc: { 'stats.failed': -1 } });
  await enqueue(QUEUES.workflows, 'step', { organizationId: orgId, runId, stepId, retry: true }, { idempotencyKey: `wfr-${runId}-retry-${run.retries}` });
  return run;
};

registerApprovalHandler('workflow', async ({ organizationId, resourceId, status }) => {
  const run = await WorkflowRunModel.findOne({ _id: resourceId, organizationId, status: 'waiting_approval' }).lean();
  if (!run || !run.currentStepId) return;
  await enqueue(QUEUES.workflows, 'step', { organizationId, runId: resourceId, stepId: run.currentStepId, resume: 'approval', decision: status }, { idempotencyKey: `wfr-${resourceId}-a-${run.approvalId}` });
});

// ---------- Schedules ----------
const schedulerId = (workflowId: string) => `wf-sched-${workflowId}`;

export const syncSchedule = async (wf: { _id: unknown; organizationId: unknown; status: string; publishedVersion: number; versions: { version: number; definition: unknown }[] }) => {
  const id = schedulerId(String(wf._id));
  const def = wf.versions.find((v) => v.version === wf.publishedVersion)?.definition as Definition | undefined;
  const q = getQueue(QUEUES.workflows);
  if (wf.status !== 'active' || def?.trigger.type !== 'schedule') { await q.removeJobScheduler(id); return null; }
  const c = def.trigger.config;
  const repeat = c.cron ? { pattern: c.cron, tz: c.timezone || (await orgTz(String(wf.organizationId))) } : { every: c.everyMinutes! * 60_000 };
  await q.upsertJobScheduler(id, repeat, { name: 'schedule-tick', data: { organizationId: String(wf.organizationId), workflowId: String(wf._id) } });
  return repeat;
};

export const nextScheduledRun = async (workflowId: string) => {
  const s = await getQueue(QUEUES.workflows).getJobScheduler(schedulerId(workflowId));
  return s?.next ? new Date(s.next) : null;
};

export const processScheduleTick = async (job: Job<{ organizationId: string; workflowId: string }>) => {
  const wf = await WorkflowModel.findOne({ _id: job.data.workflowId, organizationId: job.data.organizationId, status: 'active' }).lean<WorkflowLean>();
  const pub = wf && publishedOf(wf);
  if (!wf || !pub || pub.definition.trigger.type !== 'schedule') return { skipped: true };
  const tick = `sched:${job.id ?? job.timestamp}`;
  const audience = pub.definition.trigger.config.audience;
  const payload = { scheduledAt: new Date(job.timestamp).toISOString() };
  if (!audience) return startRun(wf, { triggerType: 'schedule', eventKey: tick, payload });
  const orgId = job.data.organizationId;
  const segRules = audience.segmentId ? await resolveSegmentRules(orgId, audience.segmentId) : undefined;
  const filter = { organizationId: orgId, archivedAt: null, $and: [rulesToMongo(audience.rules), rulesToMongo(segRules)].filter((x) => Object.keys(x).length) };
  if (!filter.$and.length) delete (filter as Record<string, unknown>).$and;
  let started = 0;
  for await (const c of CustomerModel.find(filter).select('_id').sort({ _id: 1 }).limit(Math.min(audience.limit, MAX_FANOUT)).lean().cursor()) {
    const r = await startRun(wf, { customerId: String(c._id), triggerType: 'schedule', eventKey: `${tick}:${c._id}`, payload });
    if (r.run) started++;
  }
  return { started };
};

// ---------- Event subscriptions ----------
const rid = () => crypto.randomUUID();
export const registerAutomationSubscriptions = () => {
  const on = (e: TriggerEvent) => enqueueTrigger(e).catch((err) => logger.error({ err, type: e.type }, 'Failed to enqueue workflow trigger'));
  bus.on('customer.created', (p) => on({ organizationId: p.organizationId, type: 'customer.created', eventKey: `cc:${p.customerId}`, customerId: p.customerId, payload: { customerId: p.customerId, source: p.source } }));
  bus.on('customer.updated', (p) => on({ organizationId: p.organizationId, type: 'customer.updated', eventKey: `cu:${p.customerId}:${rid()}`, customerId: p.customerId, payload: { customerId: p.customerId, changes: p.changes }, origin: p._wf }));
  bus.on('customers.imported', (p) => on({ organizationId: p.organizationId, type: 'customers.imported', eventKey: `imp:${p.importId}`, payload: { importId: p.importId, createdCount: p.createdCount, customerIds: p.customerIds } }));
  bus.on('tag.added', (p) => on({ organizationId: p.organizationId, type: 'tag.added', eventKey: `tag:${p.customerId}:${p.tags.join(',')}:${rid()}`, customerId: p.customerId, payload: { customerId: p.customerId, tags: p.tags }, origin: p._wf }));
  bus.on('whatsapp.message_received', (p) => on({ organizationId: p.organizationId, type: 'whatsapp.message_received', eventKey: `wa:${p.messageId}`, customerId: p.customerId, payload: { customerId: p.customerId, conversationId: p.conversationId, messageId: p.messageId, text: p.text } }));
  bus.on('email.event', (p) => on({ organizationId: p.organizationId, type: 'email.event', eventKey: `em:${p.messageId}:${p.event}`, customerId: p.customerId, payload: { customerId: p.customerId, messageId: p.messageId, event: p.event } }));
  bus.on('campaign.scheduled', (p) => on({ organizationId: p.organizationId, type: 'campaign.scheduled', eventKey: `camp-s:${p.campaignId}:${rid()}`, payload: { campaignId: p.campaignId } }));
  bus.on('campaign.completed', (p) => on({ organizationId: p.organizationId, type: 'campaign.completed', eventKey: `camp-c:${p.campaignId}`, payload: { campaignId: p.campaignId } }));
  bus.on('form.submitted', (p) => on({ organizationId: p.organizationId, type: 'form.submitted', eventKey: `form:${p.formKey}:${p.eventId ?? rid()}`, customerId: p.customerId, hookKey: p.formKey, payload: { ...p.data, customerId: p.customerId } }));
  bus.on('webhook.received', (p) => on({ organizationId: p.organizationId, type: 'webhook.received', eventKey: `hook:${p.hookKey}:${p.eventId ?? rid()}`, customerId: p.customerId, hookKey: p.hookKey, payload: { body: p.payload as Record<string, unknown>, customerId: p.customerId } }));
  bus.on('custom.event', (p) => on({ organizationId: p.organizationId, type: 'custom.event', eventKey: `ce:${p.name}:${p.eventId ?? rid()}`, customerId: p.customerId, payload: { name: p.name, ...p.payload }, origin: p._wf }));
};
