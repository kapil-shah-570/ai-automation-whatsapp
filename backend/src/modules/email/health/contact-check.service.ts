import { Types } from 'mongoose';
import type { Job } from 'bullmq';
import { CustomerModel } from '../../customers/customer.model';
import { MessageModel } from '../../conversations/message.model';
import { SuppressionModel } from '../../suppressions/suppression.model';
import { acquireLock } from '../../../database/redis';
import { enqueue, QUEUES } from '../../../queue/queues';
import { isBadRecipient, judgeAddress, type Verdict } from './email-check';

/** What is known about each contact's email address, saved on the contact (customer.emailCheck). */
export interface CheckableContact { _id: unknown; email?: string | null; emailChangedAt?: Date | null }

const short = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 300);
const save = (v: Verdict) => ({ status: v.status, reason: v.reason, suggestion: v.suggestion, checkedAt: new Date() });

interface History { _id: Types.ObjectId; proofAt?: Date | null; failed?: { at: Date; code?: string; message?: string } | null }
/** Per contact: the newest sign that email arrives (delivered, opened, or they wrote), and the newest failure. */
const mailHistory = async (orgId: string, contacts: CheckableContact[]) => {
  const oid = (c: CheckableContact) => new Types.ObjectId(String(c._id));
  const changed = contacts.filter((c) => c.emailChangedAt);
  const same = { customerId: { $in: contacts.filter((c) => !c.emailChangedAt).map(oid) } };
  const rows = await MessageModel.aggregate<History>([
    { $match: { organizationId: new Types.ObjectId(orgId), channel: 'email', $or: [same, ...changed.map((c) => ({ customerId: oid(c), createdAt: { $gte: c.emailChangedAt! } }))] } },
    { $group: {
      _id: '$customerId',
      proofAt: { $max: { $cond: [{ $or: [{ $eq: ['$direction', 'inbound'] }, { $and: [{ $gt: ['$deliveredAt', null] }, { $ne: ['$status', 'failed'] }] }] }, '$createdAt', null] } },
      failed: { $max: { $cond: [{ $and: [{ $eq: ['$status', 'failed'] }, { $in: ['$error.code', ['RETURNED', 'PROVIDER']] }] }, { at: '$createdAt', code: '$error.code', message: '$error.message' }, null] } },
    } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r]));
};

/** Checks up to a few hundred contacts of one organization and saves the result on each. */
export const checkContacts = async (orgId: string, contacts: CheckableContact[]) => {
  const list = contacts.filter((c) => c.email);
  const results = new Map<string, Verdict>();
  if (!list.length) return results;
  const [bounced, history] = await Promise.all([
    SuppressionModel.find({ organizationId: orgId, channel: 'email', value: { $in: list.map((c) => c.email!) }, reason: { $in: ['hard_bounce', 'invalid'] } }).select('value note').lean(),
    mailHistory(orgId, list),
  ]);
  const notes = new Map(bounced.map((b) => [b.value, b.note]));
  const verdict = async (c: CheckableContact): Promise<Verdict> => {
    if (notes.has(c.email!)) return { status: 'bad', reason: short(`An earlier email came back. ${notes.get(c.email!) ?? ''}`) };
    const h = history.get(String(c._id));
    if (h?.failed && !(h.proofAt && h.proofAt > h.failed.at)) {
      if (isBadRecipient(h.failed.message)) return { status: 'bad', reason: short(`An earlier email was refused. ${h.failed.message}`) };
      if (h.failed.code === 'RETURNED') return { status: 'risky', reason: short(`The last email came back. ${h.failed.message ?? ''}`) };
    }
    if (h?.proofAt) return { status: 'verified', reason: 'Emails arrive here, or this person wrote to you' };
    return judgeAddress(c.email!);
  };
  // A few at a time: a big Excel file can hold thousands of different domains.
  for (let i = 0; i < list.length; i += 25) {
    await Promise.all(list.slice(i, i + 25).map(async (c) => { results.set(String(c._id), await verdict(c)); }));
  }
  await CustomerModel.bulkWrite(list.map((c) => ({
    // Only if the address is still the one that was checked.
    updateOne: { filter: { _id: c._id as Types.ObjectId, organizationId: new Types.ObjectId(orgId), email: c.email! }, update: { $set: { emailCheck: save(results.get(String(c._id))!) } }, timestamps: false },
  })), { ordered: false });
  return results;
};

export const checkContact = async (orgId: string, customerId: string) => {
  const c = await CustomerModel.findOne({ _id: customerId, organizationId: orgId }).select('email emailChangedAt').lean();
  return c ? (await checkContacts(orgId, [c])).get(String(c._id)) : undefined;
};

/** An email arrived or was opened: the address is real. */
export const markArrived = (orgId: string, customerId: string) =>
  CustomerModel.updateOne({ _id: customerId, organizationId: orgId, email: { $type: 'string' }, 'emailCheck.status': { $nin: ['verified', 'bad'] } }, { $set: { emailCheck: save({ status: 'verified', reason: 'An email arrived here' }) } }, { timestamps: false });

/** The address does not exist: skipped from now on. */
export const markBad = (orgId: string, email: string, why?: string) =>
  CustomerModel.updateMany({ organizationId: orgId, email: email.toLowerCase() }, { $set: { emailCheck: save({ status: 'bad', reason: short(`An email came back. ${why ?? ''}`) }) } }, { timestamps: false });

/** Taken off the "never send" list by a person: forget what happened before, and look again. */
export const forgetPast = (orgId: string, email: string) =>
  CustomerModel.updateMany({ organizationId: orgId, email: email.toLowerCase() }, { $set: { emailChangedAt: new Date() }, $unset: { emailCheck: 1 } }, { timestamps: false });

const HOUR = 3600_000;
const BATCH = 500;
const MAX_RUN_MS = 4 * 60_000;
/**
 * Checks contacts that were never checked (new, imported, address changed), could not be checked, or were called bad long
 * ago. Runs every few minutes for everyone, or at once for one organization. What does not fit is left for the next run.
 */
export const checkWaitingContacts = async (job: Pick<Job, 'data'>) => {
  const orgId = (job.data as { organizationId?: string }).organizationId;
  const release = await acquireLock(`contact-check:${orgId ?? 'all'}`, MAX_RUN_MS + 60_000);
  if (!release) return { skipped: 'running' };
  const started = Date.now();
  let checked = 0;
  try {
    const scope = { archivedAt: null, email: { $type: 'string' as const }, ...(orgId ? { organizationId: orgId } : {}) };
    const due: Record<string, unknown>[] = [
      { 'emailCheck.status': null },
      { 'emailCheck.status': 'unknown', 'emailCheck.checkedAt': { $lt: new Date(started - 6 * HOUR) } },
      { 'emailCheck.status': 'bad', 'emailCheck.checkedAt': { $lt: new Date(started - 30 * 24 * HOUR) } },
    ];
    for (const what of due) {
      for (;;) {
        if (Date.now() - started > MAX_RUN_MS) {
          if (orgId) await enqueue(QUEUES.scheduled, 'contact-check', { organizationId: orgId }, { delay: 2000 });
          return { checked, more: true };
        }
        const batch = await CustomerModel.find({ ...scope, ...what }).select('organizationId email emailChangedAt').limit(BATCH).lean();
        if (!batch.length) break;
        for (const org of new Set(batch.map((c) => String(c.organizationId)))) await checkContacts(org, batch.filter((c) => String(c.organizationId) === org));
        checked += batch.length;
        if (batch.length < BATCH) break;
      }
    }
    return { checked };
  } finally {
    await release();
  }
};

/** Starts checking an organization's contacts now. again: also those checked before (not the proven ones). */
export const startCheck = async (orgId: string, again = false) => {
  if (again) await CustomerModel.updateMany({ organizationId: orgId, 'emailCheck.status': { $in: ['ok', 'risky', 'bad', 'unknown'] } }, { $unset: { emailCheck: 1 } }, { timestamps: false });
  await enqueue(QUEUES.scheduled, 'contact-check', { organizationId: orgId }, { idempotencyKey: `contact-check-${orgId}-${Math.floor(Date.now() / 5000)}` });
};
