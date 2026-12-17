import { SegmentModel } from './segment.model';
import { CustomerModel } from '../customers/customer.model';
import { buildCustomerFilter } from '../customers/customer-filter';
import type { RuleSet } from './segment-rules';
import { NotFound } from '../../common/errors';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';

export const countForRules = (orgId: string, rules: RuleSet) => CustomerModel.countDocuments(buildCustomerFilter(orgId, {}, rules));

export const previewRules = async (orgId: string, rules: RuleSet) => {
  const filter = buildCustomerFilter(orgId, {}, rules);
  const [count, sample] = await Promise.all([
    CustomerModel.countDocuments(filter),
    CustomerModel.find(filter).sort({ createdAt: -1 }).limit(10).select('fullName email phone tags leadStatus country').lean(),
  ]);
  return { count, sample };
};

export const listSegments = async (orgId: string, q: { page: number; limit: number; search?: string }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.search) filter.name = new RegExp(escapeRegex(q.search), 'i');
  const [items, total] = await Promise.all([SegmentModel.find(filter).sort({ name: 1 }).skip(toSkip(q)).limit(q.limit).lean(), SegmentModel.countDocuments(filter)]);
  // refresh counts lazily (cheap with indexes for typical org sizes)
  const withCounts = await Promise.all(items.map(async (s) => ({ ...s, cachedCount: await countForRules(orgId, s.rules as RuleSet) })));
  return { items: withCounts, meta: pageMeta(q, total) };
};

export const getSegment = async (orgId: string, id: string) => {
  const s = await SegmentModel.findOne({ _id: id, organizationId: orgId }).lean();
  if (!s) throw NotFound('Segment');
  return { ...s, cachedCount: await countForRules(orgId, s.rules as RuleSet) };
};

export const createSegment = async (orgId: string, actorId: string, input: { name: string; description?: string; rules: RuleSet }) => {
  const count = await countForRules(orgId, input.rules);
  return SegmentModel.create({ ...input, organizationId: orgId, createdBy: actorId, cachedCount: count, lastComputedAt: new Date() });
};

export const updateSegment = async (orgId: string, id: string, input: Partial<{ name: string; description: string; rules: RuleSet }>) => {
  const s = await SegmentModel.findOne({ _id: id, organizationId: orgId });
  if (!s) throw NotFound('Segment');
  s.set(input);
  s.cachedCount = await countForRules(orgId, s.rules as RuleSet);
  s.lastComputedAt = new Date();
  await s.save();
  return s.toObject();
};

export const deleteSegment = async (orgId: string, id: string) => {
  const r = await SegmentModel.deleteOne({ _id: id, organizationId: orgId });
  if (!r.deletedCount) throw NotFound('Segment');
};
