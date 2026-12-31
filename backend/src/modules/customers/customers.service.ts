import { Types } from 'mongoose';
import { CHANNELS, CustomerModel } from './customer.model';
import { ActivityModel } from './activity.model';
import { logActivity } from './activity.service';
import { ConversationModel } from '../conversations/conversation.model';
import { MessageModel } from '../conversations/message.model';
import { buildCustomerFilter } from './customer-filter';
import type { ListCustomersQuery } from './customers.validators';
import { SegmentModel } from '../customer-segments/segment.model';
import { OrganizationModel } from '../organizations/organization.model';
import { TaskModel } from '../crm/task.model';
import { CustomerImportModel } from '../customer-import/import.model';
import { UserModel } from '../users/user.model';
import { BadRequest, Conflict, NotFound } from '../../common/errors';
import { normalizePhone } from '../../common/utils/phone';
import { normalizeEmail } from '../../common/utils/email';
import { pageMeta, parseSort, toSkip } from '../../common/utils/pagination';
import { startCheck } from '../email/health/contact-check.service';
import { bus } from '../../events/bus';
import type { RuleSet } from '../customer-segments/segment-rules';

const SORTABLE = ['fullName', 'createdAt', 'lastActivityAt', 'leadStatus', 'companyName', 'country'];

const orgCountry = async (orgId: string) => (await OrganizationModel.findById(orgId).select('settings.defaultCountry').lean())?.settings?.defaultCountry ?? undefined;

/** Normalizes contact fields; throws on invalid phone/email. */
const normalizeContact = async (orgId: string, input: Record<string, any>) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const out = { ...input };
  if ('phone' in input) {
    if (!input.phone) out.phone = undefined;
    else {
      const p = normalizePhone(input.phone, input.country || (await orgCountry(orgId)));
      if (!p) throw BadRequest('Invalid phone number', [{ path: 'phone', message: 'Could not parse phone number (include country code)' }]);
      out.phone = p;
    }
  }
  if ('email' in input) {
    if (!input.email) out.email = undefined;
    else {
      const e = normalizeEmail(input.email);
      if (!e) throw BadRequest('Invalid email address');
      out.email = e;
    }
  }
  if (input.country === '') out.country = undefined;
  if (input.tags) out.tags = [...new Set((input.tags as string[]).map((t) => t.trim().toLowerCase()))];
  if (input.consent) {
    for (const ch of Object.keys(input.consent)) out.consent[ch] = { ...input.consent[ch], updatedAt: new Date(), source: input.consent[ch].source ?? 'manual' };
  }
  return out;
};

export const findDuplicate = async (orgId: string, phone?: string | null, email?: string | null, excludeId?: string) => {
  const or = [...(phone ? [{ phone }] : []), ...(email ? [{ email }] : [])];
  if (!or.length) return null;
  return CustomerModel.findOne({ organizationId: orgId, $or: or, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).select('fullName phone email').lean();
};

const assertAssignee = async (orgId: string, userId?: string | null) => {
  if (userId && !(await UserModel.exists({ _id: userId, organizationId: orgId }))) throw BadRequest('Assigned user does not belong to this organization');
};

export const resolveSegmentRules = async (orgId: string, segmentId?: string): Promise<RuleSet | undefined> => {
  if (!segmentId) return undefined;
  const seg = await SegmentModel.findOne({ _id: segmentId, organizationId: orgId }).lean();
  if (!seg) throw NotFound('Segment');
  return seg.rules as RuleSet;
};

export const listCustomers = async (orgId: string, q: ListCustomersQuery) => {
  const filter = buildCustomerFilter(orgId, q, await resolveSegmentRules(orgId, q.segmentId));
  const [items, total] = await Promise.all([
    CustomerModel.find(filter).sort(parseSort(q.sort, SORTABLE)).skip(toSkip(q)).limit(q.limit).populate('assignedTo', 'fullName email').lean({ flattenMaps: true }),
    CustomerModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};

export const getCustomer = async (orgId: string, id: string) => {
  const c = await CustomerModel.findOne({ _id: id, organizationId: orgId }).populate('assignedTo', 'fullName email').lean({ flattenMaps: true });
  if (!c) throw NotFound('Customer');
  return c;
};

export const createCustomer = async (orgId: string, actorId: string | undefined, input: Record<string, unknown>) => {
  const data = await normalizeContact(orgId, input);
  await assertAssignee(orgId, data.assignedTo);
  const dup = await findDuplicate(orgId, data.phone, data.email);
  if (dup) throw Conflict('A customer with this phone or email already exists', { duplicateId: String(dup._id), fullName: dup.fullName });
  const c = await CustomerModel.create({ ...data, organizationId: orgId, createdBy: actorId });
  await logActivity({ organizationId: orgId, customerId: String(c._id), type: 'created', title: 'Customer created', actorId, metadata: { source: c.source } });
  bus.emit('customer.created', { organizationId: orgId, customerId: String(c._id), source: c.source ?? undefined });
  if (c.email) await startCheck(orgId);
  return c.toObject({ flattenMaps: true });
};

export const updateCustomer = async (orgId: string, actorId: string | undefined, id: string, input: Record<string, unknown>) => {
  const c = await CustomerModel.findOne({ _id: id, organizationId: orgId });
  if (!c) throw NotFound('Customer');
  const data = await normalizeContact(orgId, { country: c.country, ...input });
  if (!('country' in input)) delete data.country;
  await assertAssignee(orgId, data.assignedTo as string | undefined);
  if ('phone' in input || 'email' in input) {
    const dup = await findDuplicate(orgId, 'phone' in input ? data.phone : null, 'email' in input ? data.email : null, id);
    if (dup) throw Conflict('Another customer already uses this phone or email', { duplicateId: String(dup._id) });
  }
  const prevStatus = c.leadStatus;
  const prevAssignee = c.assignedTo ? String(c.assignedTo) : null;
  const prevTags = new Set(c.tags);
  const { customFields, consent, ...rest } = data;
  c.set(rest);
  if (customFields) {
    for (const [k, v] of Object.entries(customFields)) {
      if (v === null) c.customFields.delete(k);
      else c.customFields.set(k, v);
    }
  }
  if (consent) for (const [ch, v] of Object.entries(consent)) c.set(`consent.${ch}`, v);
  await c.save();
  if ('email' in input && c.email && !c.emailCheck) await startCheck(orgId);
  const changes = Object.keys(input);
  if (prevStatus !== c.leadStatus) await logActivity({ organizationId: orgId, customerId: id, type: 'status_changed', title: `Lead status: ${prevStatus} → ${c.leadStatus}`, actorId });
  if (prevAssignee !== (c.assignedTo ? String(c.assignedTo) : null)) await logActivity({ organizationId: orgId, customerId: id, type: 'assigned', title: 'Assignment changed', actorId, metadata: { assignedTo: c.assignedTo } });
  const other = changes.filter((k) => !['leadStatus', 'assignedTo'].includes(k));
  if (other.length) await logActivity({ organizationId: orgId, customerId: id, type: 'updated', title: 'Profile updated', body: other.join(', '), actorId });
  bus.emit('customer.updated', { organizationId: orgId, customerId: id, changes });
  const addedTags = c.tags.filter((t) => !prevTags.has(t));
  if (addedTags.length) bus.emit('tag.added', { organizationId: orgId, customerId: id, tags: addedTags });
  return c.toObject({ flattenMaps: true });
};

export const archiveCustomer = async (orgId: string, id: string, archived: boolean) => {
  const r = await CustomerModel.updateOne({ _id: id, organizationId: orgId }, archived ? { archivedAt: new Date() } : { $unset: { archivedAt: 1 } });
  if (!r.matchedCount) throw NotFound('Customer');
};

/** Removes everything tied to the given customers: timeline, tasks, conversations and messages. */
const eraseCustomerData = async (orgId: string, ids: string[]) => {
  const filter = { organizationId: orgId, customerId: { $in: ids } };
  await Promise.all([ActivityModel.deleteMany(filter), TaskModel.deleteMany(filter), MessageModel.deleteMany(filter), ConversationModel.deleteMany(filter)]);
};

/** Permanent deletion (right to erasure): removes the customer, their timeline, tasks, conversations and messages. */
export const deleteCustomerPermanently = async (orgId: string, id: string) => {
  const r = await CustomerModel.deleteOne({ _id: id, organizationId: orgId });
  if (!r.deletedCount) throw NotFound('Customer');
  await eraseCustomerData(orgId, [id]);
  bus.emit('custom.event', { organizationId: orgId, name: 'customer.erased', payload: { customerId: id } });
};

export const bulkAction = async (orgId: string, actorId: string, b: { ids: string[]; action: string; tags?: string[]; assignedTo?: string | null; leadStatus?: string; category?: string }) => {
  const filter = { organizationId: orgId, _id: { $in: b.ids } };
  const tags = b.tags?.map((t) => t.trim().toLowerCase());
  let update: Record<string, unknown> | null = null;
  switch (b.action) {
    case 'add_tags': if (!tags?.length) throw BadRequest('tags required'); update = { $addToSet: { tags: { $each: tags } } }; break;
    case 'remove_tags': if (!tags?.length) throw BadRequest('tags required'); update = { $pull: { tags: { $in: tags } } }; break;
    case 'assign': await assertAssignee(orgId, b.assignedTo); update = b.assignedTo ? { assignedTo: b.assignedTo } : { $unset: { assignedTo: 1 } }; break;
    case 'set_status': if (!b.leadStatus) throw BadRequest('leadStatus required'); update = { leadStatus: b.leadStatus }; break;
    case 'set_category': update = { category: b.category }; break;
    case 'archive': update = { archivedAt: new Date() }; break;
    case 'restore': update = { $unset: { archivedAt: 1 } }; break;
    case 'delete': {
      // Only erase data of customers that really belong to this org (ids come from the client).
      const owned = (await CustomerModel.find(filter).select('_id').lean()).map((c) => String(c._id));
      const r = await CustomerModel.deleteMany(filter);
      await eraseCustomerData(orgId, owned);
      return { matched: r.deletedCount, modified: r.deletedCount };
    }
  }
  const before = b.action === 'add_tags' ? await CustomerModel.find(filter).select('tags').lean() : [];
  const r = await CustomerModel.updateMany(filter, update!);
  const ids = (await CustomerModel.find(filter).select('_id').lean()).map((c) => String(c._id));
  for (const c of before) {
    const added = tags!.filter((t) => !c.tags?.includes(t));
    if (added.length) bus.emit('tag.added', { organizationId: orgId, customerId: String(c._id), tags: added });
  }
  await ActivityModel.insertMany(ids.map((customerId) => ({ organizationId: orgId, customerId, type: 'updated', title: `Bulk update: ${b.action.replace('_', ' ')}`, actorId })));
  return { matched: r.matchedCount, modified: r.modifiedCount };
};

export const timeline = async (orgId: string, customerId: string, q: { page: number; limit: number; type?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId, customerId };
  if (q.type) filter.type = q.type;
  const [items, total] = await Promise.all([
    ActivityModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).populate('actorId', 'fullName').lean(),
    ActivityModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};

export const addNote = async (orgId: string, actorId: string, customerId: string, body: string) => {
  if (!(await CustomerModel.exists({ _id: customerId, organizationId: orgId }))) throw NotFound('Customer');
  await logActivity({ organizationId: orgId, customerId, type: 'note', title: 'Note added', body, actorId });
};

export const setConsent = async (orgId: string, actorId: string | undefined, customerId: string, channel: 'whatsapp' | 'email' | 'sms', status: string, source = 'manual', note?: string) => {
  const r = await CustomerModel.updateOne({ _id: customerId, organizationId: orgId }, { [`consent.${channel}`]: { status, source, note, updatedAt: new Date() } });
  if (!r.matchedCount) throw NotFound('Customer');
  await logActivity({ organizationId: orgId, customerId, type: 'consent_changed', title: `${channel} consent: ${status.replace('_', ' ')}`, body: note, actorId, metadata: { source } });
};

/** Potential duplicates: identical names (case-insensitive) within the org. Phone/email duplicates are prevented by unique indexes. */
export const findPotentialDuplicates = async (orgId: string, limit = 50) =>
  CustomerModel.aggregate([
    { $match: { organizationId: new Types.ObjectId(orgId), archivedAt: null } },
    { $group: { _id: { $toLower: { $trim: { input: '$fullName' } } }, ids: { $push: '$_id' }, count: { $sum: 1 }, records: { $push: { _id: '$_id', fullName: '$fullName', email: '$email', phone: '$phone', companyName: '$companyName', createdAt: '$createdAt' } } } },
    { $match: { count: { $gt: 1 } } },
    { $sort: { count: -1 } },
    { $limit: limit },
    { $project: { _id: 0, name: '$_id', count: 1, records: 1 } },
  ]);

/**
 * Moves the sources' conversations to the target. Conversations are unique per (customer, channel): if the target
 * already has one on that channel, the messages move into it; otherwise the conversation itself is re-pointed.
 */
const mergeConversations = async (orgId: string, targetId: string, sourceIds: string[]) => {
  const convos = await ConversationModel.find({ organizationId: orgId, customerId: { $in: sourceIds } }).lean();
  for (const sc of convos) {
    const tc = await ConversationModel.findOne({ organizationId: orgId, customerId: targetId, channel: sc.channel });
    if (!tc) {
      await ConversationModel.updateOne({ _id: sc._id }, { customerId: targetId });
      continue;
    }
    await MessageModel.updateMany({ organizationId: orgId, conversationId: sc._id }, { conversationId: tc._id });
    const newer = (a?: Date | null, b?: Date | null) => (b && (!a || b > a) ? b : a);
    if (sc.lastMessageAt && (!tc.lastMessageAt || sc.lastMessageAt > tc.lastMessageAt)) tc.set({ lastMessageAt: sc.lastMessageAt, lastMessagePreview: sc.lastMessagePreview, lastDirection: sc.lastDirection });
    tc.set({ lastInboundAt: newer(tc.lastInboundAt, sc.lastInboundAt), unreadCount: (tc.unreadCount ?? 0) + (sc.unreadCount ?? 0) });
    if (sc.status === 'open' && tc.status === 'closed') tc.status = 'open';
    await tc.save();
    await ConversationModel.deleteOne({ _id: sc._id });
  }
  await MessageModel.updateMany({ organizationId: orgId, customerId: { $in: sourceIds } }, { customerId: targetId });
};

type CustomerDoc = InstanceType<typeof CustomerModel>;
/**
 * Consent after a merge. An opt-out on any of the records always wins (the person said no). Otherwise the target keeps
 * its own answer, except where it takes over a source's phone/email: that address brings the consent given for it.
 */
const mergeConsent = (target: CustomerDoc, sources: CustomerDoc[], taken: Record<string, CustomerDoc>) => {
  for (const ch of CHANNELS) {
    if (target.consent?.[ch]?.status === 'opted_out') continue;
    const from = sources.find((s) => s.consent?.[ch]?.status === 'opted_out') ?? taken[ch === 'email' ? 'email' : 'phone'];
    const c = from?.consent?.[ch];
    if (c) target.set(`consent.${ch}`, { status: c.status, updatedAt: c.updatedAt, source: c.source, note: c.note });
  }
  if (sources.some((s) => s.communicationPreferences?.doNotContact)) target.set('communicationPreferences.doNotContact', true);
  // The 24-hour WhatsApp window belongs to the phone number, so it moves only together with the number.
  if (taken.phone?.lastInboundAt) target.lastInboundAt = taken.phone.lastInboundAt;
};

/** Merges sources into target: fills empty fields, unions tags, combines consent, re-parents timeline and tasks, deletes sources. */
export const mergeCustomers = async (orgId: string, actorId: string, targetId: string, sourceIds: string[]) => {
  if (sourceIds.includes(targetId)) throw BadRequest('Target cannot be one of the sources');
  const target = await CustomerModel.findOne({ _id: targetId, organizationId: orgId });
  const sources = await CustomerModel.find({ _id: { $in: sourceIds }, organizationId: orgId });
  if (!target || sources.length !== sourceIds.length) throw NotFound('Customer');
  const fields = ['phone', 'email', 'companyName', 'country', 'category', 'notes', 'assignedTo'] as const;
  const freed: Record<string, unknown> = {};
  const taken: Record<string, CustomerDoc> = {};
  for (const s of sources) {
    for (const f of fields) if (!target.get(f) && s.get(f)) { freed[f] = s.get(f); taken[f] = s; }
    target.tags = [...new Set([...target.tags, ...s.tags])];
    for (const f of [...s.importIds, ...(s.importId ? [s.importId] : [])]) if (!target.importIds.some((x) => x.equals(f))) target.importIds.push(f);
    for (const [k, v] of s.customFields ?? []) if (!target.customFields.has(k)) target.customFields.set(k, v);
  }
  await ActivityModel.updateMany({ organizationId: orgId, customerId: { $in: sourceIds } }, { customerId: targetId });
  await TaskModel.updateMany({ organizationId: orgId, customerId: { $in: sourceIds } }, { customerId: targetId });
  await mergeConversations(orgId, targetId, sourceIds);
  await CustomerModel.deleteMany({ _id: { $in: sourceIds }, organizationId: orgId }); // free unique phone/email first
  target.set(freed);
  mergeConsent(target, sources, taken);
  await target.save();
  await logActivity({ organizationId: orgId, customerId: targetId, type: 'merged', title: `Merged ${sources.length} duplicate record(s)`, actorId, metadata: { sourceIds } });
  return target.toObject({ flattenMaps: true });
};

/** Distinct values to populate filter dropdowns. */
export const facets = async (orgId: string) => {
  const match = { organizationId: new Types.ObjectId(orgId) };
  const [tags, categories, sources, countries] = await Promise.all([
    CustomerModel.distinct('tags', match), CustomerModel.distinct('category', match), CustomerModel.distinct('source', match), CustomerModel.distinct('country', match),
  ]);
  const clean = (a: unknown[]) => (a.filter(Boolean) as string[]).sort();
  return { tags: clean(tags), categories: clean(categories), sources: clean(sources), countries: clean(countries) };
};

/** Imported files with how many (not archived) contacts each holds now, newest first. A contact in two files counts in both. */
export const contactFiles = async (orgId: string) => {
  const rows = await CustomerModel.aggregate<{ _id: Types.ObjectId | null; count: number }>([
    { $match: { organizationId: new Types.ObjectId(orgId), archivedAt: null } },
    { $project: { f: { $setUnion: [{ $ifNull: ['$importIds', []] }, { $cond: [{ $ifNull: ['$importId', false] }, ['$importId'], []] }] } } },
    { $unwind: { path: '$f', preserveNullAndEmptyArrays: true } },
    { $group: { _id: { $ifNull: ['$f', null] }, count: { $sum: 1 } } },
  ]);
  const counts = new Map(rows.map((r) => [String(r._id), r.count]));
  const [total, imports] = await Promise.all([
    CustomerModel.countDocuments({ organizationId: orgId, archivedAt: null }),
    // Files that were only uploaded, or cancelled before anything was saved, are not shown.
    CustomerImportModel.find({ organizationId: orgId, $or: [{ status: { $nin: ['uploaded', 'cancelled'] } }, { _id: { $in: rows.map((r) => r._id).filter(Boolean) } }] })
      .select('fileName fileKind status createdAt').sort({ createdAt: -1 }).lean(),
  ]);
  return { total, withoutFile: counts.get('null') ?? 0, files: imports.map((i) => ({ ...i, contacts: counts.get(String(i._id)) ?? 0 })) };
};

/** GDPR-style export of everything held about a customer. */
export const exportCustomerData = async (orgId: string, id: string) => {
  const customer = await getCustomer(orgId, id);
  const activities = await ActivityModel.find({ organizationId: orgId, customerId: id }).sort({ createdAt: 1 }).lean();
  return { exportedAt: new Date(), customer, activities };
};
