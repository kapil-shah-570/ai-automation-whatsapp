import { z } from 'zod';
import { CronExpressionParser } from 'cron-parser';
import { OPERATORS, RULE_FIELDS, ruleSetSchema } from '../customer-segments/segment-rules';
import { CONTENT_TYPES } from '../ai-marketing/marketing-content.model';
import { SOCIAL_PROVIDERS } from '../social/social.providers';
import { LEAD_STATUSES } from '../customers/customer.model';
import { ROLES } from '../permissions/permissions';

/**
 * Safe, typed workflow definition. Workflows are data: a trigger, entry conditions and a graph of
 * allow-listed step types with validated configs and explicit transitions. Nothing user-defined is executed.
 */

const oid = z.string().regex(/^[a-f0-9]{24}$/, 'Invalid id');
const tpl = (max = 2000) => z.string().max(max);
export const STEP_ID = /^[a-z0-9_-]{1,40}$/;
const stepRef = z.string().regex(STEP_ID).nullable().optional();

// ---------- Triggers ----------
export const TRIGGER_TYPES = [
  'customer.created', 'customer.updated', 'customers.imported', 'tag.added', 'whatsapp.message_received', 'email.event',
  'campaign.scheduled', 'campaign.completed', 'form.submitted', 'webhook.received', 'schedule', 'custom.event', 'manual',
] as const;
export type TriggerType = (typeof TRIGGER_TYPES)[number];
export const EMAIL_EVENTS = ['delivered', 'opened', 'clicked', 'bounced', 'soft_bounced', 'complained', 'delayed'] as const;

const cronOk = (expr: string, tz?: string) => { try { CronExpressionParser.parse(expr, { tz }); return expr.trim().split(/\s+/).length === 5; } catch { return false; } };
const tzOk = (tz: string) => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } };

export const triggerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('customer.created'), config: z.object({ source: z.string().max(60).optional() }).default({}) }),
  z.object({ type: z.literal('customer.updated'), config: z.object({ fields: z.array(z.string().max(80)).max(20).optional() }).default({}) }),
  z.object({ type: z.literal('customers.imported'), config: z.object({ mode: z.enum(['per_import', 'per_customer']).default('per_import') }).default({ mode: 'per_import' }) }),
  z.object({ type: z.literal('tag.added'), config: z.object({ tag: z.string().trim().toLowerCase().min(1).max(60) }) }),
  z.object({ type: z.literal('whatsapp.message_received'), config: z.object({ keywords: z.array(z.string().trim().min(1).max(60)).max(30).optional() }).default({}) }),
  z.object({ type: z.literal('email.event'), config: z.object({ events: z.array(z.enum(EMAIL_EVENTS)).max(7).optional() }).default({}) }),
  z.object({ type: z.literal('campaign.scheduled'), config: z.object({ campaignId: oid.optional() }).default({}) }),
  z.object({ type: z.literal('campaign.completed'), config: z.object({ campaignId: oid.optional() }).default({}) }),
  z.object({ type: z.literal('form.submitted'), config: z.object({}).default({}) }),
  z.object({
    type: z.literal('webhook.received'),
    config: z.object({
      requireSignature: z.boolean().default(true),
      customerEmailPath: z.string().regex(/^[\w.]{1,80}$/).optional(),
      customerPhonePath: z.string().regex(/^[\w.]{1,80}$/).optional(),
    }).default({ requireSignature: true }),
  }),
  z.object({
    type: z.literal('schedule'),
    config: z.object({
      cron: z.string().max(100).optional(),
      everyMinutes: z.number().int().min(15).max(60 * 24 * 31).optional(),
      timezone: z.string().max(60).refine(tzOk, 'Unknown time zone').optional(),
      /** When set, one run per matching customer (capped); otherwise a single run without a customer. */
      audience: z.object({ rules: ruleSetSchema.optional(), segmentId: oid.optional(), limit: z.number().int().min(1).max(5000).default(1000) }).optional(),
    }).superRefine((c, ctx) => {
      if (!!c.cron === !!c.everyMinutes) ctx.addIssue({ code: 'custom', message: 'Provide either a cron expression or an interval' });
      if (c.cron && !cronOk(c.cron, c.timezone)) ctx.addIssue({ code: 'custom', message: 'Invalid cron expression (5 fields, e.g. "0 9 * * 1")', path: ['cron'] });
    }),
  }),
  z.object({ type: z.literal('custom.event'), config: z.object({ name: z.string().trim().regex(/^[\w.:-]{1,80}$/) }) }),
  z.object({ type: z.literal('manual'), config: z.object({}).default({}) }),
]);
export type Trigger = z.infer<typeof triggerSchema>;

// ---------- Conditions ----------
/** Customer fields, customFields.*, trigger.* payload fields, vars.* (step outputs) and now.* (org local time). */
export const NOW_FIELDS = ['now.hour', 'now.weekday', 'now.dayOfMonth', 'now.month', 'now.date'] as const;
const condField = z.string().refine(
  (f) => f in RULE_FIELDS || /^customFields\.[A-Za-z0-9_]{1,50}$/.test(f) || /^(trigger|vars)\.[A-Za-z0-9_.]{1,80}$/.test(f) || (NOW_FIELDS as readonly string[]).includes(f),
  'Unsupported condition field',
);
export const wfConditionSchema = z.object({
  field: condField,
  operator: z.enum(OPERATORS),
  value: z.union([z.string().max(500), z.number(), z.boolean(), z.array(z.union([z.string().max(200), z.number()])).max(200), z.null()]).optional(),
});
export const conditionsSchema = z.object({
  match: z.enum(['all', 'any']).default('all'),
  conditions: z.array(wfConditionSchema).max(30).default([]),
  /** Customer must (also) be in this segment. */
  segmentId: oid.optional(),
});
export type Conditions = z.infer<typeof conditionsSchema>;

// ---------- Steps ----------
const base = { id: z.string().regex(STEP_ID, 'Step id: lowercase letters, digits, - or _'), name: z.string().max(120).optional(), next: stepRef, continueOnError: z.boolean().optional() };
const purpose = z.enum(['service', 'marketing']).default('marketing');
export const UPDATABLE_FIELDS = ['leadStatus', 'category', 'preferredLanguage', 'companyName', 'country', 'address.city'] as const;
export const MESSAGING_STEPS = ['send_whatsapp_template', 'send_whatsapp_text', 'send_email'] as const;

export const stepSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('send_whatsapp_template'), config: z.object({
    templateName: z.string().regex(/^[a-z0-9_]{1,512}$/), language: z.string().min(2).max(15), bodyParams: z.array(tpl(1000)).max(20).default([]), purpose,
  }) }),
  z.object({ ...base, type: z.literal('send_whatsapp_text'), config: z.object({ text: tpl(4096).min(1), purpose: purpose.default('service') }) }),
  z.object({ ...base, type: z.literal('send_email'), config: z.object({ subject: tpl(300).min(1), html: tpl(100_000).min(1), purpose, accountKey: z.string().max(200).optional() }) }),
  z.object({ ...base, type: z.literal('generate_ai_response'), config: z.object({
    mode: z.enum(['draft', 'send_if_confident']).default('draft'), input: tpl(4000).default('{{trigger.text}}'),
  }) }),
  z.object({ ...base, type: z.literal('generate_marketing_content'), config: z.object({
    contentType: z.enum(CONTENT_TYPES), title: tpl(200).optional(),
    brief: z.object({ goal: tpl(500), audience: tpl(500), product: tpl(500), tone: tpl(100), platform: tpl(50), offer: tpl(500), keywords: tpl(500), language: tpl(20) }).partial().default({}),
    submitForApproval: z.boolean().default(false),
  }) }),
  z.object({ ...base, type: z.literal('publish_social_post'), config: z.object({
    text: tpl(63206).min(1), mediaUrl: tpl(2000).optional(), link: tpl(2000).optional(),
    targets: z.array(z.object({ provider: z.enum(SOCIAL_PROVIDERS), accountKey: z.string().min(1).max(100) })).min(1).max(10),
    scheduleInHours: z.number().min(0).max(24 * 60).optional(),
  }) }),
  z.object({ ...base, type: z.literal('create_task'), config: z.object({
    title: tpl(300).min(1), description: tpl(5000).optional(), taskType: z.enum(['follow_up', 'call', 'email', 'meeting', 'other']).default('follow_up'),
    dueInHours: z.number().min(0).max(24 * 365).optional(), assignTo: z.enum(['owner', 'unassigned', 'user']).default('owner'), userId: oid.optional(),
  }).refine((c) => c.assignTo !== 'user' || !!c.userId, 'Choose a user') }),
  z.object({ ...base, type: z.literal('assign_owner'), config: z.object({
    mode: z.enum(['user', 'round_robin']), userId: oid.optional(), roles: z.array(z.enum(ROLES)).max(6).default(['support_agent', 'employee']),
  }).refine((c) => c.mode !== 'user' || !!c.userId, 'Choose a user') }),
  z.object({ ...base, type: z.literal('add_tag'), config: z.object({ tags: z.array(z.string().trim().toLowerCase().min(1).max(60)).min(1).max(20) }) }),
  z.object({ ...base, type: z.literal('remove_tag'), config: z.object({ tags: z.array(z.string().trim().toLowerCase().min(1).max(60)).min(1).max(20) }) }),
  z.object({ ...base, type: z.literal('update_field'), config: z.object({
    field: z.union([z.enum(UPDATABLE_FIELDS), z.string().regex(/^customFields\.[A-Za-z0-9_]{1,50}$/)]), value: tpl(1000),
  }).refine((c) => c.field !== 'leadStatus' || (LEAD_STATUSES as readonly string[]).includes(c.value) || c.value.includes('{{'), 'Unknown lead status') }),
  z.object({ ...base, type: z.literal('wait'), config: z.object({ amount: z.number().int().min(1), unit: z.enum(['minutes', 'hours', 'days']) })
    .refine((c) => c.amount * { minutes: 1, hours: 60, days: 1440 }[c.unit] <= 90 * 1440, 'Maximum wait is 90 days') }),
  z.object({ ...base, type: z.literal('branch'), config: conditionsSchema, onTrue: stepRef, onFalse: stepRef }),
  z.object({ ...base, type: z.literal('ai_classify'), config: z.object({
    labels: z.array(z.string().trim().regex(/^[\w -]{1,40}$/)).min(2).max(20), input: tpl(4000).default('{{trigger.text}}'), instructions: tpl(1000).optional(),
  }) }),
  z.object({ ...base, type: z.literal('notify_team'), config: z.object({
    title: tpl(200).min(1), body: tpl(2000).optional(), roles: z.array(z.enum(ROLES)).max(6).optional(), userIds: z.array(oid).max(50).optional(),
    includeOwner: z.boolean().default(false), severity: z.enum(['info', 'success', 'warning', 'error']).default('info'),
  }) }),
  z.object({ ...base, type: z.literal('call_webhook'), config: z.object({
    target: z.enum(['n8n', 'url']), accountKey: z.string().max(200).optional(), path: z.string().max(500).regex(/^[\w\-./]*$/).optional(),
    url: z.string().url().max(2000).optional(), method: z.enum(['POST', 'PUT']).default('POST'), includeCustomer: z.boolean().default(true),
    payload: z.record(z.string().regex(/^[\w.-]{1,60}$/), tpl(2000)).optional(),
  }).refine((c) => c.target !== 'url' || !!c.url, 'URL required') }),
  z.object({ ...base, type: z.literal('request_approval'), config: z.object({ title: tpl(300).min(1), summary: tpl(2000).optional() }), onRejected: stepRef }),
  z.object({ ...base, type: z.literal('run_workflow'), config: z.object({ workflowId: oid }) }),
]);
export type Step = z.infer<typeof stepSchema>;
export type StepType = Step['type'];
export const STEP_TYPES = stepSchema.options.map((o) => o.shape.type.value) as StepType[];

export const definitionSchema = z.object({
  trigger: triggerSchema,
  conditions: conditionsSchema.default({ match: 'all', conditions: [] }),
  steps: z.array(stepSchema).max(50).default([]),
});
export type Definition = z.infer<typeof definitionSchema>;

export const settingsSchema = z.object({
  /** Allow the same customer to enter again; cooldown in hours between entries. */
  allowReentry: z.boolean().default(false),
  reentryCooldownHours: z.number().min(0).max(24 * 365).default(24),
});
export type WorkflowSettings = z.infer<typeof settingsSchema>;

/** Successor of a step when it finishes normally. */
export const nextOf = (steps: Step[], step: Step): string | null => {
  if (step.next !== undefined) return step.next;
  const i = steps.findIndex((s) => s.id === step.id);
  return steps[i + 1]?.id ?? null;
};

/** Structural validation done on publish: unique ids, valid references, no cycles, trigger/step compatibility. */
export const validateDefinition = (d: Definition): string[] => {
  const errors: string[] = [];
  if (!d.steps.length) errors.push('Add at least one step');
  const ids = new Set<string>();
  for (const s of d.steps) { if (ids.has(s.id)) errors.push(`Duplicate step id "${s.id}"`); ids.add(s.id); }
  const refs = (s: Step) => [s.next, s.type === 'branch' ? s.onTrue : undefined, s.type === 'branch' ? s.onFalse : undefined, s.type === 'request_approval' ? s.onRejected : undefined];
  for (const s of d.steps) for (const r of refs(s)) if (r && !ids.has(r)) errors.push(`Step "${s.id}" points to unknown step "${r}"`);
  // Cycle detection over every possible transition (waits included: loops are not allowed).
  const succ = (s: Step) => [...new Set([nextOf(d.steps, s), ...(s.type === 'branch' ? [s.onTrue ?? null, s.onFalse ?? null] : []), ...(s.type === 'request_approval' ? [s.onRejected ?? null] : [])].filter((x): x is string => !!x && ids.has(x)))];
  const state = new Map<string, 1 | 2>();
  const byId = new Map(d.steps.map((s) => [s.id, s]));
  const visit = (id: string, path: string[]): void => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { errors.push(`Loop detected: ${[...path, id].join(' → ')}`); return; }
    state.set(id, 1);
    for (const n of succ(byId.get(id)!)) visit(n, [...path, id]);
    state.set(id, 2);
  };
  if (d.steps[0]) visit(d.steps[0].id, []);
  const reachable = new Set(state.keys());
  for (const s of d.steps) if (!reachable.has(s.id)) errors.push(`Step "${s.id}" can never be reached`);

  const customerless = ['campaign.scheduled', 'campaign.completed'].includes(d.trigger.type)
    || (d.trigger.type === 'customers.imported' && d.trigger.config.mode === 'per_import')
    || (d.trigger.type === 'schedule' && !d.trigger.config.audience);
  const customerSteps: StepType[] = ['send_whatsapp_template', 'send_whatsapp_text', 'send_email', 'assign_owner', 'add_tag', 'remove_tag', 'update_field'];
  if (customerless) for (const s of d.steps) if (customerSteps.includes(s.type)) errors.push(`Step "${s.id}" needs a customer, but the "${d.trigger.type}" trigger has none`);
  if (d.trigger.type === 'customers.imported') {
    for (const s of d.steps) if ((MESSAGING_STEPS as readonly string[]).includes(s.type)) errors.push(`Step "${s.id}": imported customers are never messaged automatically. Use a campaign (with approval) instead.`);
  }
  return [...new Set(errors)];
};
