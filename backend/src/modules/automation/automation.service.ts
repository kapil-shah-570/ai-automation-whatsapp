import crypto from 'node:crypto';
import { Types } from 'mongoose';
import { WorkflowModel, WorkflowRunModel } from './workflow.model';
import { definitionSchema, settingsSchema, validateDefinition, type Definition } from './workflow.types';
import { cancelRun, nextScheduledRun, startRun, syncSchedule } from './automation.engine';
import { getTemplate, WORKFLOW_TEMPLATES } from './workflow-templates';
import { listSocialAccounts } from '../social/social.service';
import { SegmentModel } from '../customer-segments/segment.model';
import { UserModel } from '../users/user.model';
import { CustomerModel } from '../customers/customer.model';
import { BadRequest, Conflict, NotFound, Unprocessable } from '../../common/errors';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';
import { env } from '../../config/env';

const MAX_VERSIONS = 50;
const newHookKey = () => crypto.randomBytes(18).toString('base64url');
const newSecret = () => `whsec_${crypto.randomBytes(24).toString('base64url')}`;
export const hookUrl = (key: string) => `${env.API_PUBLIC_URL}/api/v1/hooks/${key}`;

export const emptyDefinition = (): Record<string, unknown> => ({ trigger: { type: 'manual', config: {} }, conditions: { match: 'all', conditions: [] }, steps: [] });

/** Schema check of a (possibly incomplete) draft: returns readable issues instead of throwing. */
export const draftIssues = (draft: unknown): string[] => {
  const r = definitionSchema.safeParse(draft);
  if (!r.success) return r.error.issues.slice(0, 30).map((i) => `${i.path.join('.') || 'definition'}: ${i.message}`);
  return validateDefinition(r.data);
};

/** Org-scoped reference checks (ids that must exist in this organization). */
const referenceIssues = async (orgId: string, wfId: string, d: Definition): Promise<string[]> => {
  const errors: string[] = [];
  const segIds = [d.conditions.segmentId, ...d.steps.map((s) => (s.type === 'branch' ? s.config.segmentId : undefined)), d.trigger.type === 'schedule' ? d.trigger.config.audience?.segmentId : undefined].filter(Boolean) as string[];
  if (segIds.length && (await SegmentModel.countDocuments({ _id: { $in: segIds }, organizationId: orgId })) !== new Set(segIds).size) errors.push('A referenced segment does not exist');
  const userIds = d.steps.flatMap((s) => (s.type === 'create_task' && s.config.userId ? [s.config.userId] : s.type === 'assign_owner' && s.config.userId ? [s.config.userId] : s.type === 'notify_team' ? s.config.userIds ?? [] : []));
  if (userIds.length && (await UserModel.countDocuments({ _id: { $in: userIds }, organizationId: orgId })) !== new Set(userIds).size) errors.push('A referenced user is not in this organization');
  for (const s of d.steps) {
    if (s.type !== 'run_workflow') continue;
    if (s.config.workflowId === wfId) errors.push(`Step "${s.id}" cannot run its own workflow`);
    else if (!(await WorkflowModel.exists({ _id: s.config.workflowId, organizationId: orgId }))) errors.push(`Step "${s.id}": workflow not found`);
  }
  return errors;
};

const view = (w: Record<string, any>): Record<string, any> => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const published = w.versions?.find((v: { version: number }) => v.version === w.publishedVersion);
  const { versions, hookSecret: _s, ...rest } = w;
  const triggerType = (w.draft as Definition | undefined)?.trigger?.type;
  return {
    ...rest,
    published: published ? { version: published.version, definition: published.definition, publishedAt: published.publishedAt, publishedBy: published.publishedBy } : null,
    versionCount: versions?.length ?? 0,
    hasUnpublishedChanges: !published || JSON.stringify(published.definition) !== JSON.stringify(w.draft),
    hookUrl: ['form.submitted', 'webhook.received'].includes(triggerType ?? '') || ['form.submitted', 'webhook.received'].includes(w.triggerType) ? hookUrl(w.hookKey) : undefined,
  };
};

export const listWorkflows = async (orgId: string, q: { page: number; limit: number; status?: string; search?: string; triggerType?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId, status: q.status ?? { $ne: 'archived' } };
  if (q.search) filter.name = { $regex: escapeRegex(q.search), $options: 'i' };
  if (q.triggerType) filter.triggerType = q.triggerType;
  const [items, total] = await Promise.all([
    WorkflowModel.find(filter).select('-versions.definition').sort({ updatedAt: -1 }).skip(toSkip(q)).limit(q.limit).lean(),
    WorkflowModel.countDocuments(filter),
  ]);
  return { items: items.map((w) => ({ ...w, draftTrigger: (w.draft as Definition)?.trigger?.type, stepCount: (w.draft as Definition)?.steps?.length ?? 0, versions: undefined, versionCount: w.versions?.length ?? 0 })), meta: pageMeta(q, total) };
};

const load = async (orgId: string, id: string) => {
  const w = await WorkflowModel.findOne({ _id: id, organizationId: orgId });
  if (!w) throw NotFound('Workflow');
  return w;
};

export const getWorkflow = async (orgId: string, id: string): Promise<Record<string, any>> => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const w = (await load(orgId, id)).toObject();
  const nextRunAt = w.status === 'active' && w.triggerType === 'schedule' ? await nextScheduledRun(id) : null;
  return { ...view(w), issues: draftIssues(w.draft), nextRunAt };
};

export const createWorkflow = async (orgId: string, userId: string, input: { name: string; description?: string; definition?: unknown; settings?: unknown; templateKey?: string }) => {
  const w = await new WorkflowModel({
    organizationId: orgId, name: input.name, description: input.description, draft: input.definition ?? emptyDefinition(),
    settings: settingsSchema.parse(input.settings ?? {}), hookKey: newHookKey(), hookSecret: newSecret(), templateKey: input.templateKey, createdBy: userId, updatedBy: userId,
  }).save();
  return getWorkflow(orgId, String(w._id));
};

export const updateWorkflow = async (orgId: string, userId: string, id: string, patch: { name?: string; description?: string; definition?: unknown; settings?: unknown }) => {
  const w = await load(orgId, id);
  if (w.status === 'archived') throw Conflict('Restore the workflow before editing it');
  if (patch.name !== undefined) w.name = patch.name;
  if (patch.description !== undefined) w.description = patch.description;
  if (patch.definition !== undefined) { w.draft = patch.definition; w.draftUpdatedAt = new Date(); w.markModified('draft'); }
  if (patch.settings !== undefined) w.settings = settingsSchema.parse(patch.settings);
  w.updatedBy = new Types.ObjectId(userId);
  await w.save();
  return getWorkflow(orgId, id);
};

export const publishWorkflow = async (orgId: string, userId: string, id: string, note?: string) => {
  const w = await load(orgId, id);
  if (w.status === 'archived') throw Conflict('Restore the workflow before publishing');
  const parsed = definitionSchema.safeParse(w.draft);
  if (!parsed.success) throw Unprocessable('Workflow has errors', { errors: draftIssues(w.draft) });
  const errors = [...validateDefinition(parsed.data), ...(await referenceIssues(orgId, id, parsed.data))];
  if (errors.length) throw Unprocessable('Workflow has errors', { errors });
  const version = (w.versions.at(-1)?.version ?? 0) + 1;
  w.versions.push({ version, definition: parsed.data, publishedAt: new Date(), publishedBy: new Types.ObjectId(userId), note });
  if (w.versions.length > MAX_VERSIONS) w.versions.splice(0, w.versions.length - MAX_VERSIONS);
  w.draft = parsed.data; // normalised (defaults applied)
  w.markModified('draft');
  w.publishedVersion = version;
  w.triggerType = parsed.data.trigger.type;
  await w.save();
  await syncSchedule(w.toObject());
  return getWorkflow(orgId, id);
};

export const setWorkflowStatus = async (orgId: string, id: string, action: 'activate' | 'pause' | 'archive' | 'restore') => {
  const w = await load(orgId, id);
  let cancelled = 0;
  switch (action) {
    case 'activate':
      if (!w.publishedVersion) throw Conflict('Publish the workflow before activating it');
      if (w.status === 'archived') throw Conflict('Restore the workflow first');
      w.status = 'active'; break;
    case 'pause': if (w.status !== 'active') throw Conflict('Only active workflows can be paused'); w.status = 'paused'; break;
    case 'archive': {
      w.status = 'archived';
      // Archiving stops everything in flight; pausing only stops new runs.
      const active = await WorkflowRunModel.find({ workflowId: id, status: { $in: ['running', 'waiting', 'waiting_approval'] } }).select('_id').lean();
      for (const r of active) if (await cancelRun(orgId, String(r._id))) cancelled++;
      break;
    }
    case 'restore': if (w.status !== 'archived') throw Conflict('Workflow is not archived'); w.status = w.publishedVersion ? 'paused' : 'draft'; break;
  }
  await w.save();
  await syncSchedule(w.toObject());
  return { ...(await getWorkflow(orgId, id)), cancelledRuns: cancelled };
};

export const deleteWorkflow = async (orgId: string, id: string) => {
  const w = await load(orgId, id);
  if (w.status === 'active') throw Conflict('Pause or archive the workflow before deleting it');
  if (await WorkflowRunModel.exists({ workflowId: id, status: { $in: ['running', 'waiting', 'waiting_approval'] } })) throw Conflict('Workflow has runs in progress; archive it to cancel them first');
  w.status = 'archived';
  await syncSchedule(w.toObject());
  await WorkflowRunModel.deleteMany({ workflowId: id, organizationId: orgId });
  await w.deleteOne();
};

export const duplicateWorkflow = async (orgId: string, userId: string, id: string) => {
  const w = await load(orgId, id);
  return createWorkflow(orgId, userId, { name: `${w.name} (copy)`.slice(0, 160), description: w.description ?? undefined, definition: w.draft, settings: w.settings });
};

export const listVersions = async (orgId: string, id: string) => {
  const w = await load(orgId, id);
  return [...w.versions].reverse().map((v) => ({ version: v.version, publishedAt: v.publishedAt, publishedBy: v.publishedBy, note: v.note, definition: v.definition, current: v.version === w.publishedVersion }));
};

export const restoreVersion = async (orgId: string, userId: string, id: string, version: number) => {
  const w = await load(orgId, id);
  const v = w.versions.find((x) => x.version === version);
  if (!v) throw NotFound('Version');
  return updateWorkflow(orgId, userId, id, { definition: v.definition });
};

export const getHook = async (orgId: string, id: string) => {
  const w = await WorkflowModel.findOne({ _id: id, organizationId: orgId }).select('+hookSecret hookKey').lean();
  if (!w) throw NotFound('Workflow');
  return { url: hookUrl(w.hookKey), secret: w.hookSecret, signatureHeader: 'X-ABA-Signature', signatureFormat: 't=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>' };
};

export const rotateHook = async (orgId: string, id: string) => {
  const r = await WorkflowModel.updateOne({ _id: id, organizationId: orgId }, { hookKey: newHookKey(), hookSecret: newSecret() });
  if (!r.matchedCount) throw NotFound('Workflow');
  return getHook(orgId, id);
};

/** "Run now": starts the published version for a customer (or without one), bypassing the trigger and re-entry rules. */
export const runManually = async (orgId: string, userId: string, id: string, input: { customerId?: string; payload?: Record<string, unknown> }) => {
  const w = await WorkflowModel.findOne({ _id: id, organizationId: orgId }).lean();
  if (!w) throw NotFound('Workflow');
  if (!w.publishedVersion) throw Conflict('Publish the workflow before running it');
  if (w.status === 'archived') throw Conflict('Workflow is archived');
  if (input.customerId && !(await CustomerModel.exists({ _id: input.customerId, organizationId: orgId }))) throw NotFound('Customer');
  const r = await startRun(w as never, { customerId: input.customerId, triggerType: 'manual', eventKey: `manual:${crypto.randomUUID()}`, payload: input.payload ?? {}, startedBy: userId, manual: true });
  if (!r.run) throw Unprocessable(`Run not started: ${r.skipped?.replace(/_/g, ' ')}`, { reason: r.skipped });
  return { runId: String(r.run._id) };
};

// ---------- Runs ----------
export const listRuns = async (orgId: string, q: { page: number; limit: number; workflowId?: string; status?: string; customerId?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.workflowId) filter.workflowId = q.workflowId;
  if (q.status) filter.status = q.status;
  if (q.customerId) filter.customerId = q.customerId;
  const [items, total] = await Promise.all([
    WorkflowRunModel.find(filter).select('-definition -vars -steps.output -trigger.payload').populate('customerId', 'fullName phone email').sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).lean(),
    WorkflowRunModel.countDocuments(filter),
  ]);
  return { items: items.map((r) => ({ ...r, stepCount: r.steps.length, steps: undefined, lastStep: r.steps.at(-1) })), meta: pageMeta(q, total) };
};

export const getRun = async (orgId: string, id: string) => {
  const r = await WorkflowRunModel.findOne({ _id: id, organizationId: orgId }).populate('customerId', 'fullName phone email').populate('cancelledBy', 'fullName').lean();
  if (!r) throw NotFound('Run');
  return r;
};

export const automationStats = async (orgId: string, days = 30) => {
  const since = new Date(Date.now() - days * 86400_000);
  const oid = new Types.ObjectId(orgId);
  const [byStatus, byDay, workflows, topFailing] = await Promise.all([
    WorkflowRunModel.aggregate([{ $match: { organizationId: oid, createdAt: { $gte: since } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    WorkflowRunModel.aggregate([
      { $match: { organizationId: oid, createdAt: { $gte: since } } },
      { $group: { _id: { d: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, s: '$status' }, n: { $sum: 1 } } },
      { $sort: { '_id.d': 1 } },
    ]),
    WorkflowModel.aggregate([{ $match: { organizationId: oid } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    WorkflowRunModel.aggregate([
      { $match: { organizationId: oid, status: 'failed', createdAt: { $gte: since } } },
      { $group: { _id: '$workflowId', name: { $first: '$workflowName' }, failed: { $sum: 1 }, lastError: { $last: '$error' } } },
      { $sort: { failed: -1 } }, { $limit: 5 },
    ]),
  ]);
  const days_: Record<string, Record<string, number>> = {};
  for (const r of byDay) (days_[r._id.d] ??= {})[r._id.s] = r.n;
  return {
    days,
    runs: Object.fromEntries(byStatus.map((r) => [r._id, r.n])),
    workflows: Object.fromEntries(workflows.map((r) => [r._id, r.n])),
    daily: Object.entries(days_).map(([date, v]) => ({ date, ...v })),
    topFailing: topFailing.map((t) => ({ workflowId: String(t._id), name: t.name, failed: t.failed, lastError: t.lastError })),
  };
};

// ---------- Templates ----------
export const listTemplates = () => WORKFLOW_TEMPLATES.map(({ definition, ...t }) => ({ ...t, preview: definition({ socialTargets: [] }) }));

export const useTemplate = async (orgId: string, userId: string, key: string, name?: string) => {
  const t = getTemplate(key);
  if (!t) throw BadRequest('Unknown template');
  const accounts = t.category === 'social' ? await listSocialAccounts(orgId) : [];
  const socialTargets = (accounts as { provider: string; accountKey: string; status?: string }[]).filter((a) => a.status === 'connected').map((a) => ({ provider: a.provider, accountKey: a.accountKey }));
  return createWorkflow(orgId, userId, { name: name || t.name, description: t.description, definition: t.definition({ socialTargets }), settings: t.settings, templateKey: t.key });
};
