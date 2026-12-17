import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import type { Writable } from 'node:stream';
import { Types } from 'mongoose';
import { FREQUENCIES, ReportRunModel, ScheduledReportModel, type ReportType } from './report.model';
import { CustomerModel } from '../customers/customer.model';
import { MessageModel } from '../conversations/message.model';
import { CampaignModel } from '../campaigns/campaign.model';
import { WorkflowRunModel } from '../automation/workflow.model';
import { AiInteractionModel } from '../ai/ai-interaction.model';
import { AuditLogModel } from '../audit-logs/audit-log.model';
import { OrganizationModel } from '../organizations/organization.model';
import { UserModel } from '../users/user.model';
import { notify } from '../notifications/notifications.service';
import { UPLOAD_ROOT, safeUnlink } from '../../storage/local-storage';
import { BadRequest, NotFound } from '../../common/errors';
import { pageMeta, toSkip } from '../../common/utils/pagination';
import { logger } from '../../common/logger';
import type { Permission } from '../permissions/permissions';

export const MAX_ROWS = 200_000;
const RETENTION_DAYS = 30;

/** RFC 4180 quoting + spreadsheet formula-injection protection. */
export const csvCell = (v: unknown): string => {
  if (v === undefined || v === null) return '';
  let s = v instanceof Date ? v.toISOString() : Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
interface ReportDef { label: string; description: string; permissions: Permission[]; columns: [string, (r: Row) => unknown][]; cursor: (orgId: Types.ObjectId, from: Date, to: Date) => AsyncIterable<Row> }

export const REPORTS: Record<ReportType, ReportDef> = {
  customers: {
    label: 'Customers', description: 'Customers created in the period, with consent status.', permissions: ['reports:manage', 'customers:export'],
    columns: [['Name', (r) => r.fullName], ['Phone', (r) => r.phone], ['Email', (r) => r.email], ['Company', (r) => r.companyName], ['Country', (r) => r.country], ['Tags', (r) => r.tags], ['Lead status', (r) => r.leadStatus], ['Source', (r) => r.source], ['WhatsApp consent', (r) => r.consent?.whatsapp?.status], ['Email consent', (r) => r.consent?.email?.status], ['Created', (r) => r.createdAt], ['Last contacted', (r) => r.lastContactedAt]],
    cursor: (org, from, to) => CustomerModel.find({ organizationId: org, createdAt: { $gte: from, $lt: to } }).sort({ createdAt: 1 }).limit(MAX_ROWS).lean().cursor(),
  },
  messages: {
    label: 'Messages', description: 'All WhatsApp and email messages in the period with delivery status.', permissions: ['reports:manage', 'customers:export'],
    columns: [['Time', (r) => r.createdAt], ['Channel', (r) => r.channel], ['Direction', (r) => r.direction], ['Status', (r) => r.status], ['Source', (r) => r.source], ['Customer', (r) => r.customerId?.fullName], ['Type', (r) => r.type], ['Template', (r) => r.template?.name], ['Campaign id', (r) => r.campaignId], ['Error', (r) => r.error?.message]],
    cursor: (org, from, to) => MessageModel.find({ organizationId: org, createdAt: { $gte: from, $lt: to } }).select('-body -statusHistory').populate('customerId', 'fullName').sort({ createdAt: 1 }).limit(MAX_ROWS).lean().cursor(),
  },
  campaigns: {
    label: 'Campaigns', description: 'Campaigns launched in the period with delivery results.', permissions: ['reports:manage'],
    columns: [['Name', (r) => r.name], ['Channel', (r) => r.channel], ['Status', (r) => r.status], ['Audience', (r) => r.audienceSize], ['Targeted', (r) => r.stats?.targeted], ['Sent', (r) => r.stats?.sent], ['Delivered', (r) => r.stats?.delivered], ['Read/opened', (r) => r.stats?.read], ['Failed', (r) => r.stats?.failed], ['Blocked by policy', (r) => r.stats?.blocked], ['Launched', (r) => r.launchedAt], ['Completed', (r) => r.completedAt]],
    cursor: (org, from, to) => CampaignModel.find({ organizationId: org, createdAt: { $gte: from, $lt: to } }).sort({ createdAt: 1 }).limit(MAX_ROWS).lean().cursor(),
  },
  workflow_runs: {
    label: 'Workflow runs', description: 'Automation executions with outcome and error.', permissions: ['reports:manage'],
    columns: [['Started', (r) => r.startedAt], ['Workflow', (r) => r.workflowName], ['Version', (r) => r.version], ['Status', (r) => r.status], ['Trigger', (r) => r.trigger?.type], ['Customer', (r) => r.customerId?.fullName], ['Steps executed', (r) => r.steps?.length], ['Retries', (r) => r.retries], ['Finished', (r) => r.finishedAt], ['Error', (r) => r.error]],
    cursor: (org, from, to) => WorkflowRunModel.find({ organizationId: org, createdAt: { $gte: from, $lt: to } }).select('-definition -vars -trigger.payload -steps.output').populate('customerId', 'fullName').sort({ createdAt: 1 }).limit(MAX_ROWS).lean().cursor(),
  },
  ai_interactions: {
    label: 'AI interactions', description: 'AI replies, drafts and escalations with confidence and token usage.', permissions: ['reports:manage'],
    columns: [['Time', (r) => r.createdAt], ['Kind', (r) => r.kind], ['Action', (r) => r.action], ['Intent', (r) => r.intent], ['Confidence', (r) => r.confidence], ['Escalated', (r) => r.escalated], ['Escalation reason', (r) => r.escalationReason], ['Model', (r) => r.model], ['Prompt tokens', (r) => r.usage?.promptTokens], ['Completion tokens', (r) => r.usage?.completionTokens], ['Latency ms', (r) => r.latencyMs], ['Feedback', (r) => r.feedback?.rating]],
    cursor: (org, from, to) => AiInteractionModel.find({ organizationId: org, createdAt: { $gte: from, $lt: to } }).select('-input -output').sort({ createdAt: 1 }).limit(MAX_ROWS).lean().cursor(),
  },
  audit_logs: {
    label: 'Audit log', description: 'Who did what, when (security review).', permissions: ['reports:manage', 'audit:read'],
    columns: [['Time', (r) => r.createdAt], ['Actor', (r) => r.actorId?.fullName ?? r.actorId], ['Action', (r) => r.action], ['Resource', (r) => r.resourceType], ['Resource id', (r) => r.resourceId], ['IP', (r) => r.ip], ['Details', (r) => r.metadata]],
    cursor: (org, from, to) => AuditLogModel.find({ organizationId: org, createdAt: { $gte: from, $lt: to } }).populate('actorId', 'fullName').sort({ createdAt: 1 }).limit(MAX_ROWS).lean().cursor(),
  },
};

export const listReportTypes = (perms: string[]) =>
  (Object.entries(REPORTS) as [ReportType, ReportDef][]).map(([type, d]) => ({ type, label: d.label, description: d.description, columns: d.columns.map((c) => c[0]), allowed: d.permissions.every((p) => perms.includes(p)) }));

export const assertReportAllowed = (type: ReportType, perms: string[]) => {
  const missing = REPORTS[type].permissions.filter((p) => !perms.includes(p));
  if (missing.length) throw BadRequest(`This report requires: ${missing.join(', ')}`);
};

/** Streams a report as CSV (UTF-8 BOM so Excel detects the encoding). Respects back-pressure. */
export const writeCsv = async (type: ReportType, orgId: string, from: Date, to: Date, out: Writable) => {
  if (from >= to) throw BadRequest('"from" must be before "to"');
  const def = REPORTS[type];
  const write = async (s: string) => { if (!out.write(s)) await once(out, 'drain'); };
  await write(`\uFEFF${def.columns.map((c) => csvCell(c[0])).join(',')}\r\n`);
  let rows = 0;
  for await (const r of def.cursor(new Types.ObjectId(orgId), from, to)) {
    await write(`${def.columns.map(([, f]) => csvCell(f(r))).join(',')}\r\n`);
    rows++;
  }
  return rows;
};

export const reportFilename = (type: ReportType, from: Date, to: Date) => `${type}_${from.toISOString().slice(0, 10)}_${to.toISOString().slice(0, 10)}.csv`;

/** Generates a stored report file (used by schedules and "generate & keep"). */
export const generateRun = async (orgId: string, type: ReportType, from: Date, to: Date, opts: { requestedBy?: string; scheduledReportId?: string } = {}) => {
  const run = await ReportRunModel.create({ organizationId: orgId, type, from, to, requestedBy: opts.requestedBy, scheduledReportId: opts.scheduledReportId, expiresAt: new Date(Date.now() + RETENTION_DAYS * 86400_000) });
  const dir = path.join(UPLOAD_ROOT, 'reports', orgId);
  const file = path.join(dir, `${run._id}.csv`);
  try {
    await fs.promises.mkdir(dir, { recursive: true });
    const out = fs.createWriteStream(file);
    const rows = await writeCsv(type, orgId, from, to, out);
    out.end();
    await once(out, 'finish');
    const { size } = await fs.promises.stat(file);
    await ReportRunModel.updateOne({ _id: run._id }, { status: 'completed', rows, bytes: size, filePath: file });
  } catch (err) {
    await safeUnlink(file);
    await ReportRunModel.updateOne({ _id: run._id }, { status: 'failed', error: (err as Error).message.slice(0, 500) });
    throw err;
  }
  return ReportRunModel.findById(run._id).lean();
};

export const listRuns = async (orgId: string, q: { page: number; limit: number }) => {
  const filter = { organizationId: orgId };
  const [items, total] = await Promise.all([
    ReportRunModel.find(filter).populate('scheduledReportId', 'name').populate('requestedBy', 'fullName').sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).lean(),
    ReportRunModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};

export const runFile = async (orgId: string, id: string) => {
  const r = await ReportRunModel.findOne({ _id: id, organizationId: orgId, status: 'completed' }).select('+filePath').lean();
  if (!r?.filePath || !fs.existsSync(r.filePath)) throw NotFound('Report file');
  if (!path.resolve(r.filePath).startsWith(path.resolve(UPLOAD_ROOT))) throw NotFound('Report file');
  return { path: r.filePath, filename: reportFilename(r.type as ReportType, r.from, r.to), type: r.type as ReportType };
};

// ---------- Schedules ----------
const localParts = (d: Date, tz: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: 'numeric', minute: 'numeric', day: 'numeric', weekday: 'short' }).formatToParts(d).map((x) => [x.type, x.value]));
  return { hour: Number(p.hour), minute: Number(p.minute), day: Number(p.day), weekday: p.weekday };
};
/** Next run strictly after `after`: daily at `hour`, weekly on Monday, monthly on the 1st (org time zone). */
export const computeNextRun = (frequency: string, hour: number, tz: string, after = new Date()) => {
  const t = new Date(after);
  t.setUTCMinutes(Math.floor(t.getUTCMinutes() / 15) * 15, 0, 0);
  // 15-minute steps cover zones with :30 / :45 offsets (e.g. Asia/Kathmandu).
  for (let i = 0; i < 96 * 32; i++) {
    t.setTime(t.getTime() + 900_000);
    const p = localParts(t, tz);
    if (p.hour !== hour || p.minute !== 0) continue;
    if (frequency === 'weekly' && p.weekday !== 'Mon') continue;
    if (frequency === 'monthly' && p.day !== 1) continue;
    return new Date(t);
  }
  throw new Error('Could not compute next run');
};
const PERIOD_MS: Record<string, number> = { daily: 86400_000, weekly: 7 * 86400_000, monthly: 31 * 86400_000 };
const orgTz = async (orgId: string) => ((await OrganizationModel.findById(orgId).select('settings.timezone').lean())?.settings?.timezone as string | undefined) || 'UTC';

const checkRecipients = async (orgId: string, ids: string[]) => {
  if ((await UserModel.countDocuments({ _id: { $in: ids }, organizationId: orgId, status: 'active' })) !== new Set(ids).size) throw BadRequest('Recipients must be active members of the organization');
};

export const listSchedules = (orgId: string) => ScheduledReportModel.find({ organizationId: orgId }).populate('recipients', 'fullName email').sort({ createdAt: -1 }).lean();

export const createSchedule = async (orgId: string, userId: string, input: { name: string; type: ReportType; frequency: (typeof FREQUENCIES)[number]; hour: number; recipients: string[] }) => {
  await checkRecipients(orgId, input.recipients);
  return (await new ScheduledReportModel({ ...input, organizationId: orgId, createdBy: userId, nextRunAt: computeNextRun(input.frequency, input.hour, await orgTz(orgId)) }).save()).toObject();
};

export const updateSchedule = async (orgId: string, id: string, patch: Partial<{ name: string; frequency: string; hour: number; recipients: string[]; active: boolean }>) => {
  const s = await ScheduledReportModel.findOne({ _id: id, organizationId: orgId });
  if (!s) throw NotFound('Scheduled report');
  if (patch.recipients) await checkRecipients(orgId, patch.recipients);
  s.set(patch);
  if (patch.frequency !== undefined || patch.hour !== undefined || patch.active) s.nextRunAt = computeNextRun(s.frequency, s.hour, await orgTz(orgId));
  await s.save();
  return s.toObject();
};

export const deleteSchedule = async (orgId: string, id: string) => {
  const r = await ScheduledReportModel.deleteOne({ _id: id, organizationId: orgId });
  if (!r.deletedCount) throw NotFound('Scheduled report');
};

/** Worker: runs due schedules (claimed atomically so two workers never run the same one) and purges expired files. */
export const runDueReports = async () => {
  const now = new Date();
  let ran = 0;
  for (;;) {
    const due = await ScheduledReportModel.findOne({ active: true, nextRunAt: { $lte: now } }).sort({ nextRunAt: 1 }).lean();
    if (!due) break;
    const orgId = String(due.organizationId);
    const next = computeNextRun(due.frequency, due.hour, await orgTz(orgId), now);
    const claimed = await ScheduledReportModel.findOneAndUpdate({ _id: due._id, nextRunAt: due.nextRunAt }, { nextRunAt: next, lastRunAt: now }, { returnDocument: 'after' }).lean();
    if (!claimed) continue;
    const from = due.lastRunAt ?? new Date(now.getTime() - PERIOD_MS[due.frequency]!);
    try {
      const run = await generateRun(orgId, due.type as ReportType, from, now, { scheduledReportId: String(due._id) });
      await ScheduledReportModel.updateOne({ _id: due._id }, { lastRunId: run!._id });
      await notify({ organizationId: orgId, userIds: due.recipients.map(String), category: 'system', title: `Report ready: ${due.name}`, body: `${run!.rows} rows, ${from.toISOString().slice(0, 10)} – ${now.toISOString().slice(0, 10)}. Sign in to download (kept ${RETENTION_DAYS} days).`, link: `/reports?run=${run!._id}`, dedupeKey: `report-${run!._id}` });
      ran++;
    } catch (err) {
      logger.error({ err, scheduledReportId: String(due._id) }, 'Scheduled report failed');
      await notify({ organizationId: orgId, userIds: due.recipients.map(String), category: 'failures', severity: 'error', title: `Report failed: ${due.name}`, body: (err as Error).message.slice(0, 300), link: '/reports' });
    }
  }
  const expired = await ReportRunModel.find({ expiresAt: { $lt: now } }).select('+filePath').limit(500).lean();
  for (const r of expired) await safeUnlink(r.filePath);
  if (expired.length) await ReportRunModel.deleteMany({ _id: { $in: expired.map((r) => r._id) } });
  return { ran, purged: expired.length };
};
