import { TaskModel } from './task.model';
import { CustomFieldModel } from './custom-field.model';
import { CustomerModel } from '../customers/customer.model';
import { UserModel } from '../users/user.model';
import { logActivity } from '../customers/activity.service';
import { notify } from '../notifications/notifications.service';
import { BadRequest, NotFound } from '../../common/errors';
import { pageMeta, toSkip } from '../../common/utils/pagination';

export interface TaskInput { customerId?: string; title: string; description?: string; type?: 'follow_up' | 'call' | 'email' | 'meeting' | 'other'; dueAt?: Date; assignedTo?: string | null; status?: 'open' | 'done' | 'cancelled' }

export const createTask = async (orgId: string, actorId: string | undefined, input: TaskInput, source: 'manual' | 'workflow' | 'ai' = 'manual') => {
  if (input.customerId && !(await CustomerModel.exists({ _id: input.customerId, organizationId: orgId }))) throw NotFound('Customer');
  if (input.assignedTo && !(await UserModel.exists({ _id: input.assignedTo, organizationId: orgId }))) throw BadRequest('Assignee not in organization');
  const t = await TaskModel.create({ ...input, organizationId: orgId, createdBy: actorId, source });
  if (t.customerId) await logActivity({ organizationId: orgId, customerId: String(t.customerId), type: 'task', title: `Task created: ${t.title}`, actorId, refType: 'task', refId: String(t._id) });
  if (t.assignedTo && String(t.assignedTo) !== actorId) {
    await notify({ organizationId: orgId, userIds: [String(t.assignedTo)], category: 'system', title: `New task assigned: ${t.title}`, body: t.dueAt ? `Due ${t.dueAt.toISOString()}` : undefined, link: t.customerId ? `/customers/${t.customerId}` : '/customers' });
  }
  return t;
};

export const listTasks = async (orgId: string, q: { page: number; limit: number; status?: string; customerId?: string; assignedTo?: string; due?: 'overdue' | 'today' | 'upcoming' }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.status) filter.status = q.status;
  if (q.customerId) filter.customerId = q.customerId;
  if (q.assignedTo) filter.assignedTo = q.assignedTo === 'none' ? null : q.assignedTo;
  const now = new Date();
  if (q.due === 'overdue') { filter.dueAt = { $lt: now }; filter.status ??= 'open'; } // a finished task is never overdue
  if (q.due === 'today') { const end = new Date(now); end.setHours(23, 59, 59, 999); filter.dueAt = { $gte: now, $lte: end }; }
  if (q.due === 'upcoming') filter.dueAt = { $gte: now };
  const [items, total] = await Promise.all([
    TaskModel.find(filter).sort({ status: 1, dueAt: 1, createdAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('customerId', 'fullName').populate('assignedTo', 'fullName').lean(),
    TaskModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};

export const updateTask = async (orgId: string, actorId: string, id: string, patch: Partial<TaskInput>) => {
  const t = await TaskModel.findOne({ _id: id, organizationId: orgId });
  if (!t) throw NotFound('Task');
  if (patch.assignedTo && !(await UserModel.exists({ _id: patch.assignedTo, organizationId: orgId }))) throw BadRequest('Assignee not in organization');
  const wasOpen = t.status === 'open';
  t.set(patch);
  if (patch.dueAt) t.reminderSentAt = undefined;
  if (wasOpen && t.status === 'done') t.completedAt = new Date();
  else if (t.status === 'open') t.completedAt = undefined;
  await t.save();
  if (wasOpen && t.status === 'done' && t.customerId) await logActivity({ organizationId: orgId, customerId: String(t.customerId), type: 'task', title: `Task completed: ${t.title}`, actorId, refType: 'task', refId: id });
  return t;
};

export const deleteTask = async (orgId: string, id: string) => {
  const r = await TaskModel.deleteOne({ _id: id, organizationId: orgId });
  if (!r.deletedCount) throw NotFound('Task');
};

/** Scheduled: notify assignees about due follow-ups (once per task). */
export const sendDueReminders = async () => {
  const due = await TaskModel.find({ status: 'open', dueAt: { $lte: new Date(Date.now() + 15 * 60_000) }, reminderSentAt: null }).limit(500);
  for (const t of due) {
    await notify({
      organizationId: String(t.organizationId), category: 'system', severity: 'warning',
      ...(t.assignedTo ? { userIds: [String(t.assignedTo)] } : { permission: 'tasks:manage' }),
      title: `Follow-up due: ${t.title}`, link: t.customerId ? `/customers/${t.customerId}` : '/customers', dedupeKey: `task-due-${t._id}-${t.dueAt!.getTime()}`, // a rescheduled task reminds again
    });
    t.reminderSentAt = new Date();
    await t.save();
  }
  return { reminded: due.length };
};

export const listCustomFields = (orgId: string) => CustomFieldModel.find({ organizationId: orgId }).sort({ label: 1 }).lean();
export const upsertCustomField = (orgId: string, input: { key: string; label: string; type: string; options?: string[]; required?: boolean }) =>
  CustomFieldModel.findOneAndUpdate({ organizationId: orgId, key: input.key }, { ...input, organizationId: orgId }, { upsert: true, returnDocument: 'after', runValidators: true }).lean();
export const deleteCustomField = async (orgId: string, id: string) => {
  const r = await CustomFieldModel.deleteOne({ _id: id, organizationId: orgId });
  if (!r.deletedCount) throw NotFound('Custom field');
};
