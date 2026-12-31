import { Types } from 'mongoose';
import { escapeRegex } from '../../common/utils/pagination';
import type { ListCustomersQuery } from './customers.validators';
import { rulesToMongo, type RuleSet } from '../customer-segments/segment-rules';

/** Contacts of the given imported file(s), or of no file ('none'). Those imported before importIds existed only carry importId. */
export const fileCondition = (files: string | string[]): Record<string, unknown> => {
  if (files === 'none') return { importId: null, 'importIds.0': { $exists: false } };
  const ids = { $in: [files].flat().map((f) => new Types.ObjectId(f)) };
  return { $or: [{ importIds: ids }, { importId: ids }] };
};

/** Translates list filters (+ optional segment rules) into a tenant-scoped Mongo filter. */
export const buildCustomerFilter = (orgId: string, q: Partial<ListCustomersQuery>, segmentRules?: RuleSet) => {
  const and: Record<string, unknown>[] = [{ organizationId: new Types.ObjectId(orgId) }];
  if (q.archived === 'true') and.push({ archivedAt: { $ne: null } });
  else if (q.archived !== 'all') and.push({ archivedAt: null });
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    and.push({ $or: [{ fullName: rx }, { email: rx }, { phone: rx }, { companyName: rx }] });
  }
  if (q.tags?.length) and.push({ tags: { $all: q.tags } });
  if (q.leadStatus) and.push({ leadStatus: q.leadStatus });
  if (q.category) and.push({ category: q.category });
  if (q.country) and.push({ country: q.country.toUpperCase() });
  if (q.source) and.push({ source: q.source });
  if (q.importId) and.push(fileCondition(q.importId));
  if (q.assignedTo) and.push({ assignedTo: new Types.ObjectId(q.assignedTo) });
  if (q.consentWhatsapp) and.push({ 'consent.whatsapp.status': q.consentWhatsapp });
  if (q.consentEmail) and.push({ 'consent.email.status': q.consentEmail });
  if (q.emailStatus) and.push({ email: { $type: 'string' }, 'emailCheck.status': q.emailStatus === 'unchecked' ? { $in: [null, 'unknown'] } : q.emailStatus });
  if (q.createdFrom || q.createdTo) and.push({ createdAt: { ...(q.createdFrom ? { $gte: q.createdFrom } : {}), ...(q.createdTo ? { $lte: q.createdTo } : {}) } });
  const rules = rulesToMongo(segmentRules);
  if (Object.keys(rules).length) and.push(rules);
  return { $and: and };
};
