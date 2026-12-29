import { ApprovalModel, type ApprovalType } from './approval.model';
import { notify } from '../notifications/notifications.service';
import { bus } from '../../events/bus';
import { publishRealtime } from '../../events/realtime';
import { Conflict, Forbidden, NotFound } from '../../common/errors';
import { pageMeta, toSkip } from '../../common/utils/pagination';
import { recordAudit } from '../audit-logs/audit-logs.service';
import { OrganizationModel } from '../organizations/organization.model';
import { UserModel } from '../users/user.model';
import { ROLE_PERMISSIONS, type Role } from '../permissions/permissions';

export type Decision = 'approved' | 'rejected' | 'changes_requested';
type Handler = (a: { organizationId: string; resourceId: string; status: Decision; decidedBy: string; note?: string }) => Promise<void>;
const handlers = new Map<ApprovalType, Handler>();
/** Modules register what happens to their resource when an approval is decided. */
export const registerApprovalHandler = (type: ApprovalType, fn: Handler) => handlers.set(type, fn);

const LINKS: Record<ApprovalType, (id: string) => string> = {
  campaign: (id) => `/campaigns/${id}`,
  social_post: (id) => `/social-media?post=${id}`,
  marketing_content: (id) => `/marketing?content=${id}`,
  ai_response: () => `/conversations`,
  workflow: (id) => `/automation/runs/${id}`,
};

/** Which org policy flags require approval for which action. */
export type ApprovalPolicy = 'bulkWhatsapp' | 'bulkEmail' | 'socialPublish' | 'aiPublicContent' | 'promotionalOffers' | 'sensitiveResponses' | 'messageTemplates';
/** Policies that are off unless an admin turns them on. Everything else defaults to "approval required". */
const POLICY_DEFAULTS: Partial<Record<ApprovalPolicy, boolean>> = { messageTemplates: false, bulkWhatsapp: false, bulkEmail: false };

/**
 * One time, for organizations made before bulk sends stopped needing approval: turn that approval off.
 * Runs at start-up; an admin who turns it back on later keeps their choice (the version marks it done).
 */
export const moveToNoBulkApproval = async () => {
  const r = await OrganizationModel.updateMany(
    { 'settings.approvals.defaultsVersion': { $ne: 2 } },
    { $set: { 'settings.approvals.bulkWhatsapp': false, 'settings.approvals.bulkEmail': false, 'settings.approvals.defaultsVersion': 2 } },
  );
  return r.modifiedCount;
};
export const approvalRequired = async (orgId: string, key: ApprovalPolicy) => {
  const org = await OrganizationModel.findById(orgId).select('settings.approvals').lean();
  const v = (org?.settings?.approvals as Record<string, boolean> | undefined)?.[key];
  return v ?? POLICY_DEFAULTS[key] ?? true; // default safe: require approval
};

export const requestApproval = async (input: { organizationId: string; type: ApprovalType; resourceId: string; title: string; summary?: string; snapshot?: unknown; requestedBy?: string }) => {
  const existing = await ApprovalModel.findOne({ type: input.type, resourceId: input.resourceId, status: 'pending' });
  if (existing) return existing;
  const a = await new ApprovalModel({ ...input, status: 'pending' }).save();
  await notify({ organizationId: input.organizationId, category: 'approvals', title: `Approval needed: ${input.title}`, body: input.summary, link: `/approvals?id=${a._id}`, permission: 'approvals:decide', dedupeKey: `approval-${a._id}` });
  await publishRealtime(input.organizationId, 'approval.created', { id: String(a._id), type: input.type });
  return a;
};

export const listApprovals = async (orgId: string, q: { page: number; limit: number; status?: string; type?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.status) filter.status = q.status;
  if (q.type) filter.type = q.type;
  const [items, total] = await Promise.all([
    ApprovalModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('requestedBy decidedBy', 'fullName email').populate('comments.userId', 'fullName').lean(),
    ApprovalModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};

export const getApproval = async (orgId: string, id: string) => {
  const a = await ApprovalModel.findOne({ _id: id, organizationId: orgId }).populate('requestedBy decidedBy', 'fullName email').populate('comments.userId', 'fullName').lean();
  if (!a) throw NotFound('Approval');
  return a;
};

export const decideApproval = async (orgId: string, id: string, userId: string, status: Decision, note?: string, opts: { allowSelfApproval?: boolean } = {}) => {
  const a = await ApprovalModel.findOne({ _id: id, organizationId: orgId });
  if (!a) throw NotFound('Approval');
  if (a.status !== 'pending') throw Conflict(`Approval already ${a.status}`);
  if (!opts.allowSelfApproval && a.requestedBy && String(a.requestedBy) === userId && status === 'approved') {
    // Separation of duties: requester cannot approve their own request unless they are the only approver.
    const approvers = await UserModel.countDocuments({ organizationId: orgId, status: 'active', role: { $in: (Object.keys(ROLE_PERMISSIONS) as Role[]).filter((r) => r !== 'super_admin' && ROLE_PERMISSIONS[r].includes('approvals:decide')) }, _id: { $ne: userId } });
    if (approvers > 0) throw Forbidden('You cannot approve your own request');
  }
  // Atomic transition guards against double-decisions.
  const updated = await ApprovalModel.findOneAndUpdate({ _id: id, status: 'pending' }, { status, decidedBy: userId, decidedAt: new Date(), decisionNote: note }, { returnDocument: 'after' });
  if (!updated) throw Conflict('Approval was decided concurrently');
  const handler = handlers.get(updated.type as ApprovalType);
  if (handler) await handler({ organizationId: orgId, resourceId: String(updated.resourceId), status, decidedBy: userId, note });
  await recordAudit({ orgId, actorId: userId, action: `approval.${status}`, resourceType: updated.type, resourceId: String(updated.resourceId), metadata: { approvalId: id, note } });
  if (updated.requestedBy) {
    await notify({ organizationId: orgId, category: 'approvals', title: `${updated.title}: ${status.replace('_', ' ')}`, body: note, link: LINKS[updated.type as ApprovalType](String(updated.resourceId)), userIds: [String(updated.requestedBy)], severity: status === 'approved' ? 'success' : 'warning' });
  }
  bus.emit('approval.decided', { organizationId: orgId, approvalId: id, status, resourceType: updated.type, resourceId: String(updated.resourceId) });
  await publishRealtime(orgId, 'approval.decided', { id, status });
  return updated.toObject();
};

export const commentOnApproval = async (orgId: string, id: string, userId: string, body: string) => {
  const a = await ApprovalModel.findOneAndUpdate({ _id: id, organizationId: orgId }, { $push: { comments: { userId, body, at: new Date() } } }, { returnDocument: 'after' });
  if (!a) throw NotFound('Approval');
  return a.toObject();
};

/** Cancel open approvals when the underlying resource is withdrawn. */
export const cancelApprovalsFor = (type: ApprovalType, resourceId: string) => ApprovalModel.updateMany({ type, resourceId, status: 'pending' }, { status: 'cancelled' });
