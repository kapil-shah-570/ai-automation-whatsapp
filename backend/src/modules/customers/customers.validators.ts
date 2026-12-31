import { z } from 'zod';
import { CONSENT_STATUSES, LEAD_STATUSES } from './customer.model';
import { paginationSchema } from '../../common/utils/pagination';
import { ruleSetSchema } from '../customer-segments/segment-rules';

export const objectId = z.string().regex(/^[a-f0-9]{24}$/, 'Invalid id');
export const idParams = z.object({ id: objectId });

const consentInput = z.object({ status: z.enum(CONSENT_STATUSES), source: z.string().max(60).optional(), note: z.string().max(500).optional() });

export const customerBody = z.object({
  fullName: z.string().trim().min(1).max(200),
  phone: z.string().trim().max(40).optional().or(z.literal('')),
  email: z.email().optional().or(z.literal('')),
  companyName: z.string().trim().max(200).optional(),
  address: z.object({ line1: z.string().max(200), line2: z.string().max(200), city: z.string().max(100), state: z.string().max(100), postalCode: z.string().max(20) }).partial().optional(),
  country: z.string().trim().length(2).optional().or(z.literal('')),
  category: z.string().trim().max(80).optional(),
  tags: z.array(z.string().trim().min(1).max(50)).max(50).optional(),
  source: z.string().trim().max(80).optional(),
  leadStatus: z.enum(LEAD_STATUSES).optional(),
  assignedTo: objectId.nullable().optional(),
  notes: z.string().max(10000).optional(),
  preferredLanguage: z.string().max(10).optional(),
  communicationPreferences: z.object({ preferredChannel: z.enum(['whatsapp', 'email', 'sms', 'none']), doNotContact: z.boolean() }).partial().optional(),
  consent: z.object({ whatsapp: consentInput, email: consentInput, sms: consentInput }).partial().optional(),
  customFields: z.record(z.string().regex(/^[A-Za-z0-9_]{1,50}$/), z.union([z.string().max(2000), z.number(), z.boolean(), z.null()])).optional(),
});
export const createCustomerSchema = customerBody;
export const updateCustomerSchema = customerBody.partial();

const csv = z.string().optional().transform((v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : undefined));
export const listCustomersQuery = paginationSchema.extend({
  tags: csv,
  leadStatus: z.enum(LEAD_STATUSES).optional(),
  category: z.string().optional(),
  country: z.string().optional(),
  source: z.string().optional(),
  assignedTo: objectId.optional(),
  consentWhatsapp: z.enum(CONSENT_STATUSES).optional(),
  consentEmail: z.enum(CONSENT_STATUSES).optional(),
  /** How good the email address is; unchecked = has one that was not checked yet. */
  emailStatus: z.enum(['verified', 'ok', 'risky', 'bad', 'unchecked']).optional(),
  archived: z.enum(['true', 'false', 'all']).default('false'),
  segmentId: objectId.optional(),
  /** Only contacts of one imported file; 'none' = contacts that came from no file. */
  importId: objectId.or(z.literal('none')).optional(),
  createdFrom: z.coerce.date().optional(),
  createdTo: z.coerce.date().optional(),
});
export type ListCustomersQuery = z.infer<typeof listCustomersQuery>;

export const bulkSchema = z.object({
  ids: z.array(objectId).min(1).max(5000),
  action: z.enum(['add_tags', 'remove_tags', 'assign', 'set_status', 'set_category', 'archive', 'restore', 'delete']),
  tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
  assignedTo: objectId.nullable().optional(),
  leadStatus: z.enum(LEAD_STATUSES).optional(),
  category: z.string().max(80).optional(),
});

export const noteSchema = z.object({ body: z.string().trim().min(1).max(5000) });
export const consentSchema = z.object({ channel: z.enum(['whatsapp', 'email', 'sms']), status: z.enum(CONSENT_STATUSES), note: z.string().max(500).optional() });
export const mergeSchema = z.object({ targetId: objectId, sourceIds: z.array(objectId).min(1).max(20) });
export const previewRulesSchema = z.object({ rules: ruleSetSchema });
