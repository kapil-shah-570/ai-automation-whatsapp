import { z } from 'zod';
import { Types } from 'mongoose';
import { escapeRegex } from '../../common/utils/pagination';

/**
 * Safe, typed rule language shared by segments, campaign audiences and automation conditions.
 * Only allow-listed fields and operators are translated to MongoDB filters (no user-supplied operators).
 */
export const RULE_FIELDS = {
  fullName: 'string', email: 'string', phone: 'string', companyName: 'string', country: 'string', category: 'string',
  source: 'string', leadStatus: 'string', preferredLanguage: 'string', tags: 'array', assignedTo: 'objectId',
  'consent.whatsapp.status': 'string', 'consent.email.status': 'string', 'consent.sms.status': 'string',
  'communicationPreferences.doNotContact': 'boolean', 'communicationPreferences.preferredChannel': 'string',
  'address.city': 'string', createdAt: 'date', lastActivityAt: 'date', lastContactedAt: 'date', lastInboundAt: 'date',
} as const;
export type RuleField = keyof typeof RULE_FIELDS;

export const OPERATORS = ['eq', 'neq', 'in', 'nin', 'contains', 'not_contains', 'starts_with', 'exists', 'not_exists', 'gt', 'gte', 'lt', 'lte', 'older_than_days', 'within_days'] as const;

export const conditionSchema = z.object({
  field: z.string().refine((f) => f in RULE_FIELDS || /^customFields\.[A-Za-z0-9_]{1,50}$/.test(f), 'Unsupported field'),
  operator: z.enum(OPERATORS),
  value: z.union([z.string().max(500), z.number(), z.boolean(), z.array(z.union([z.string().max(200), z.number()])).max(500), z.null()]).optional(),
});
export const ruleSetSchema = z.object({
  match: z.enum(['all', 'any']).default('all'),
  conditions: z.array(conditionSchema).max(50).default([]),
});
export type Condition = z.infer<typeof conditionSchema>;
export type RuleSet = z.infer<typeof ruleSetSchema>;

const fieldType = (f: string) => (f.startsWith('customFields.') ? 'mixed' : RULE_FIELDS[f as RuleField]);

const coerce = (field: string, v: unknown): unknown => {
  const t = fieldType(field);
  if (Array.isArray(v)) return v.map((x) => coerce(field, x));
  if (t === 'date' && v !== null && v !== undefined) return new Date(String(v));
  if (t === 'objectId' && typeof v === 'string' && Types.ObjectId.isValid(v)) return new Types.ObjectId(v);
  if (t === 'boolean') return v === true || v === 'true';
  return v;
};

export const conditionToMongo = (c: Condition): Record<string, unknown> => {
  const f = c.field;
  const v = coerce(f, c.value);
  const days = (n: unknown) => new Date(Date.now() - Number(n) * 86400_000);
  switch (c.operator) {
    case 'eq': return { [f]: v };
    case 'neq': return { [f]: { $ne: v } };
    case 'in': return { [f]: { $in: Array.isArray(v) ? v : [v] } };
    case 'nin': return { [f]: { $nin: Array.isArray(v) ? v : [v] } };
    case 'contains': return { [f]: { $regex: escapeRegex(String(c.value ?? '')), $options: 'i' } };
    case 'not_contains': return { [f]: { $not: new RegExp(escapeRegex(String(c.value ?? '')), 'i') } };
    case 'starts_with': return { [f]: { $regex: `^${escapeRegex(String(c.value ?? ''))}`, $options: 'i' } };
    case 'exists': return { [f]: { $exists: true, $nin: [null, '', []] } };
    case 'not_exists': return { $or: [{ [f]: { $exists: false } }, { [f]: { $in: [null, '', []] } }] };
    case 'gt': return { [f]: { $gt: v } };
    case 'gte': return { [f]: { $gte: v } };
    case 'lt': return { [f]: { $lt: v } };
    case 'lte': return { [f]: { $lte: v } };
    case 'older_than_days': return { [f]: { $lt: days(c.value) } };
    case 'within_days': return { [f]: { $gte: days(c.value) } };
  }
};

export const rulesToMongo = (rules?: RuleSet): Record<string, unknown> => {
  if (!rules || !rules.conditions.length) return {};
  const parts = rules.conditions.map(conditionToMongo);
  return rules.match === 'any' ? { $or: parts } : { $and: parts };
};

/** In-memory evaluation of the same rules against a plain object (used by automation conditions). */
export const evaluateCondition = (obj: Record<string, unknown>, c: Condition): boolean => {
  const get = (path: string) => path.split('.').reduce<unknown>((a, k) => (a && typeof a === 'object' ? (a as Record<string, unknown>)[k] : undefined), obj);
  const actual = get(c.field);
  const v = coerce(c.field, c.value);
  const eq = (a: unknown, b: unknown) => (a instanceof Date || b instanceof Date ? new Date(a as string).getTime() === new Date(b as string).getTime() : String(a) === String(b));
  const has = (a: unknown, b: unknown) => (Array.isArray(a) ? a.some((x) => eq(x, b)) : eq(a, b));
  const num = (x: unknown) => (x instanceof Date ? x.getTime() : typeof x === 'string' && !Number.isNaN(Date.parse(x)) && fieldType(c.field) === 'date' ? Date.parse(x) : Number(x));
  const empty = actual === undefined || actual === null || actual === '' || (Array.isArray(actual) && !actual.length);
  switch (c.operator) {
    case 'eq': return has(actual, v);
    case 'neq': return !has(actual, v);
    case 'in': return (Array.isArray(v) ? v : [v]).some((x) => has(actual, x));
    case 'nin': return !(Array.isArray(v) ? v : [v]).some((x) => has(actual, x));
    case 'contains': return String(actual ?? '').toLowerCase().includes(String(c.value ?? '').toLowerCase());
    case 'not_contains': return !String(actual ?? '').toLowerCase().includes(String(c.value ?? '').toLowerCase());
    case 'starts_with': return String(actual ?? '').toLowerCase().startsWith(String(c.value ?? '').toLowerCase());
    case 'exists': return !empty;
    case 'not_exists': return empty;
    case 'gt': return num(actual) > num(v);
    case 'gte': return num(actual) >= num(v);
    case 'lt': return num(actual) < num(v);
    case 'lte': return num(actual) <= num(v);
    case 'older_than_days': return !empty && num(actual) < Date.now() - Number(c.value) * 86400_000;
    case 'within_days': return !empty && num(actual) >= Date.now() - Number(c.value) * 86400_000;
  }
};
export const evaluateRules = (obj: Record<string, unknown>, rules?: RuleSet) =>
  !rules || !rules.conditions.length ? true : rules.match === 'any' ? rules.conditions.some((c) => evaluateCondition(obj, c)) : rules.conditions.every((c) => evaluateCondition(obj, c));
