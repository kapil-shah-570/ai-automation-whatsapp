import type { WfStep, WfTrigger } from '@/types/api';

export const TRIGGER_LABELS: Record<string, string> = {
  'customer.created': 'Customer created',
  'customer.updated': 'Customer updated',
  'customers.imported': 'Customers imported',
  'tag.added': 'Tag added to customer',
  'whatsapp.message_received': 'New WhatsApp message',
  'email.event': 'Email event (delivered, opened, bounced…)',
  'campaign.scheduled': 'Campaign scheduled',
  'campaign.completed': 'Campaign completed',
  'form.submitted': 'Web form submitted',
  'webhook.received': 'Webhook received',
  schedule: 'Scheduled time',
  'custom.event': 'Custom business event',
  manual: 'Manual only (Run now / other workflows)',
};

export const STEP_LABELS: Record<string, string> = {
  send_whatsapp_template: 'Send WhatsApp template',
  send_whatsapp_text: 'Send WhatsApp message (24h window)',
  send_email: 'Send email',
  generate_ai_response: 'Generate AI response',
  generate_marketing_content: 'Generate marketing content',
  publish_social_post: 'Publish social post',
  create_task: 'Create task',
  assign_owner: 'Assign employee',
  add_tag: 'Add customer tag',
  remove_tag: 'Remove customer tag',
  update_field: 'Update CRM field',
  wait: 'Wait / delay',
  branch: 'If / else (condition)',
  ai_classify: 'AI classification',
  notify_team: 'Send notification',
  call_webhook: 'Call webhook / n8n',
  request_approval: 'Request approval',
  run_workflow: 'Execute another workflow',
};

export const STEP_GROUPS: { label: string; types: string[] }[] = [
  { label: 'Messaging', types: ['send_whatsapp_template', 'send_whatsapp_text', 'send_email'] },
  { label: 'AI', types: ['ai_classify', 'generate_ai_response', 'generate_marketing_content'] },
  { label: 'CRM', types: ['add_tag', 'remove_tag', 'update_field', 'assign_owner', 'create_task'] },
  { label: 'Flow control', types: ['branch', 'wait', 'request_approval', 'run_workflow'] },
  { label: 'Team & integrations', types: ['notify_team', 'call_webhook', 'publish_social_post'] },
];

/** Context fields usable in conditions besides customer fields. */
export const CONTEXT_FIELDS: Record<string, string> = {
  'trigger.text': 'Trigger: message text',
  'trigger.event': 'Trigger: email event',
  'trigger.source': 'Trigger: customer source',
  'trigger.campaignId': 'Trigger: campaign id',
  'trigger.createdCount': 'Trigger: imported count',
  'vars.classification': 'AI classification label',
  'vars.classificationConfidence': 'AI classification confidence',
  'vars.aiConfidence': 'AI response confidence',
  'vars.aiEscalate': 'AI wants a human (true/false)',
  'now.hour': 'Time: hour (0–23, org time zone)',
  'now.weekday': 'Time: weekday (0 = Sunday)',
  'now.dayOfMonth': 'Time: day of month',
  'now.date': 'Time: date (YYYY-MM-DD)',
};

export const PLACEHOLDER_HINT = 'Placeholders: {{customer.firstName}}, {{customer.fullName}}, {{trigger.text}}, {{vars.classification}}, {{vars.marketingBody}} — add a fallback with {{customer.firstName|there}}.';

export const ROLE_OPTIONS = ['org_admin', 'marketing_manager', 'support_agent', 'employee', 'viewer'] as const;
export const LEAD_STATUS_OPTIONS = ['new', 'contacted', 'qualified', 'proposal', 'customer', 'lost'];
export const CONTENT_TYPE_OPTIONS = ['social_post', 'whatsapp_message', 'email_campaign', 'ad_copy', 'blog_outline', 'offer', 'subject_lines', 'cta_variants', 'hashtags'];
export const EMAIL_EVENT_OPTIONS = ['delivered', 'opened', 'clicked', 'bounced', 'soft_bounced', 'complained', 'delayed'];
export const UPDATABLE_FIELD_OPTIONS = ['leadStatus', 'category', 'preferredLanguage', 'companyName', 'country', 'address.city'];

export type FieldKind = 'text' | 'textarea' | 'number' | 'select' | 'multiselect' | 'list' | 'bool' | 'user' | 'wa_template' | 'social_targets' | 'kv' | 'workflow' | 'email_account' | 'segment' | 'audience' | 'n8n_account';
export interface FieldSpec { key: string; label: string; kind: FieldKind; options?: readonly string[]; hint?: string; placeholder?: string; showIf?: (c: Record<string, any>) => boolean; required?: boolean } // eslint-disable-line @typescript-eslint/no-explicit-any

export const TRIGGER_FIELDS: Record<string, FieldSpec[]> = {
  'customer.created': [{ key: 'source', label: 'Only when source is', kind: 'text', placeholder: 'any source (e.g. manual, whatsapp, web_form)' }],
  'customer.updated': [{ key: 'fields', label: 'Only when these fields change', kind: 'list', placeholder: 'any field (e.g. leadStatus, tags)' }],
  'customers.imported': [{ key: 'mode', label: 'Run', kind: 'select', options: ['per_import', 'per_customer'], hint: 'Imported customers are never messaged by workflows — use a campaign with approval.' }],
  'tag.added': [{ key: 'tag', label: 'Tag', kind: 'text', required: true, placeholder: 'vip' }],
  'whatsapp.message_received': [{ key: 'keywords', label: 'Only when the message contains any of', kind: 'list', placeholder: 'any message (e.g. price, menu)' }],
  'email.event': [{ key: 'events', label: 'Events', kind: 'multiselect', options: EMAIL_EVENT_OPTIONS, hint: 'Opens are estimates (image-based tracking).' }],
  'campaign.scheduled': [{ key: 'campaignId', label: 'Campaign id (optional)', kind: 'text', placeholder: 'any campaign' }],
  'campaign.completed': [{ key: 'campaignId', label: 'Campaign id (optional)', kind: 'text', placeholder: 'any campaign' }],
  'form.submitted': [],
  'webhook.received': [
    { key: 'requireSignature', label: 'Require X-ABA-Signature (recommended)', kind: 'bool' },
    { key: 'customerEmailPath', label: 'Customer email path in payload', kind: 'text', placeholder: 'e.g. contact.email' },
    { key: 'customerPhonePath', label: 'Customer phone path in payload', kind: 'text', placeholder: 'e.g. contact.phone' },
  ],
  schedule: [
    { key: 'cron', label: 'Cron expression', kind: 'text', placeholder: '0 9 * * 1  (Mondays 09:00)', hint: 'Five fields: minute hour day month weekday. Leave empty to use an interval.' },
    { key: 'everyMinutes', label: 'Or every N minutes (min 15)', kind: 'number' },
    { key: 'timezone', label: 'Time zone', kind: 'text', placeholder: 'organization time zone' },
    { key: 'audience', label: 'Audience', kind: 'audience', hint: 'Set an audience to run once per matching customer; otherwise one run without a customer.' },
  ],
  'custom.event': [{ key: 'name', label: 'Event name', kind: 'text', required: true, placeholder: 'e.g. workflow.failed, customer.erased, message.status' }],
  manual: [],
};

export const STEP_FIELDS: Record<string, FieldSpec[]> = {
  send_whatsapp_template: [
    { key: 'templateName', label: 'Approved template', kind: 'wa_template', required: true },
    { key: 'bodyParams', label: 'Body variables ({{1}}, {{2}}…)', kind: 'list', hint: 'One value per line; placeholders allowed.' },
    { key: 'purpose', label: 'Purpose', kind: 'select', options: ['marketing', 'service'] },
  ],
  send_whatsapp_text: [
    { key: 'text', label: 'Message', kind: 'textarea', required: true, hint: 'Only delivered inside the 24-hour customer service window.' },
    { key: 'purpose', label: 'Purpose', kind: 'select', options: ['service', 'marketing'] },
  ],
  send_email: [
    { key: 'subject', label: 'Subject', kind: 'text', required: true },
    { key: 'html', label: 'Body (HTML)', kind: 'textarea', required: true, hint: 'Marketing emails get an unsubscribe link automatically.' },
    { key: 'purpose', label: 'Purpose', kind: 'select', options: ['marketing', 'service'] },
    { key: 'accountKey', label: 'Sender account', kind: 'email_account' },
  ],
  generate_ai_response: [
    { key: 'mode', label: 'Mode', kind: 'select', options: ['draft', 'send_if_confident'], hint: 'send_if_confident follows your confidence threshold, escalation keywords and sensitive-topic rules.' },
    { key: 'input', label: 'Question', kind: 'textarea', placeholder: '{{trigger.text}}' },
  ],
  generate_marketing_content: [
    { key: 'contentType', label: 'Content type', kind: 'select', options: CONTENT_TYPE_OPTIONS },
    { key: 'title', label: 'Title', kind: 'text' },
    { key: 'brief.goal', label: 'Goal', kind: 'text' },
    { key: 'brief.audience', label: 'Audience', kind: 'text' },
    { key: 'brief.product', label: 'Product / service', kind: 'text' },
    { key: 'brief.offer', label: 'Offer', kind: 'text' },
    { key: 'brief.tone', label: 'Tone', kind: 'text' },
    { key: 'brief.platform', label: 'Platform', kind: 'text' },
    { key: 'submitForApproval', label: 'Submit for approval after generating', kind: 'bool' },
  ],
  publish_social_post: [
    { key: 'text', label: 'Post text', kind: 'textarea', required: true, placeholder: '{{vars.marketingBody}}' },
    { key: 'targets', label: 'Accounts', kind: 'social_targets', required: true },
    { key: 'mediaUrl', label: 'Image URL (required for Instagram)', kind: 'text' },
    { key: 'link', label: 'Link', kind: 'text' },
    { key: 'scheduleInHours', label: 'Schedule after (hours)', kind: 'number', hint: 'Approval policy applies before anything is published.' },
  ],
  create_task: [
    { key: 'title', label: 'Title', kind: 'text', required: true },
    { key: 'description', label: 'Description', kind: 'textarea' },
    { key: 'taskType', label: 'Type', kind: 'select', options: ['follow_up', 'call', 'email', 'meeting', 'other'] },
    { key: 'dueInHours', label: 'Due in (hours)', kind: 'number' },
    { key: 'assignTo', label: 'Assign to', kind: 'select', options: ['owner', 'unassigned', 'user'] },
    { key: 'userId', label: 'User', kind: 'user', showIf: (c) => c.assignTo === 'user' },
  ],
  assign_owner: [
    { key: 'mode', label: 'How', kind: 'select', options: ['round_robin', 'user'] },
    { key: 'userId', label: 'User', kind: 'user', showIf: (c) => c.mode === 'user' },
    { key: 'roles', label: 'Rotate between roles', kind: 'multiselect', options: ROLE_OPTIONS, showIf: (c) => c.mode !== 'user' },
  ],
  add_tag: [{ key: 'tags', label: 'Tags', kind: 'list', required: true }],
  remove_tag: [{ key: 'tags', label: 'Tags', kind: 'list', required: true }],
  update_field: [
    { key: 'field', label: 'Field', kind: 'select', options: UPDATABLE_FIELD_OPTIONS, hint: 'For custom fields type customFields.<key> in the box below the list.' },
    { key: 'value', label: 'Value', kind: 'text', required: true },
  ],
  wait: [
    { key: 'amount', label: 'Amount', kind: 'number', required: true },
    { key: 'unit', label: 'Unit', kind: 'select', options: ['minutes', 'hours', 'days'] },
  ],
  branch: [],
  ai_classify: [
    { key: 'labels', label: 'Labels', kind: 'list', required: true, placeholder: 'question, order, complaint' },
    { key: 'input', label: 'Text to classify', kind: 'textarea', placeholder: '{{trigger.text}}' },
    { key: 'instructions', label: 'Extra instructions', kind: 'textarea' },
  ],
  notify_team: [
    { key: 'title', label: 'Title', kind: 'text', required: true },
    { key: 'body', label: 'Message', kind: 'textarea' },
    { key: 'roles', label: 'Roles', kind: 'multiselect', options: ROLE_OPTIONS, hint: 'Nobody selected = everyone who manages automation.' },
    { key: 'includeOwner', label: "Include the customer's owner", kind: 'bool' },
    { key: 'severity', label: 'Severity', kind: 'select', options: ['info', 'success', 'warning', 'error'] },
  ],
  call_webhook: [
    { key: 'target', label: 'Destination', kind: 'select', options: ['n8n', 'url'] },
    { key: 'accountKey', label: 'n8n connection', kind: 'n8n_account', showIf: (c) => c.target === 'n8n' },
    { key: 'path', label: 'Webhook path', kind: 'text', placeholder: 'e.g. new-lead', showIf: (c) => c.target === 'n8n' },
    { key: 'url', label: 'URL (host must be allowed in Settings)', kind: 'text', placeholder: 'https://hooks.example.com/…', showIf: (c) => c.target === 'url' },
    { key: 'method', label: 'Method', kind: 'select', options: ['POST', 'PUT'] },
    { key: 'includeCustomer', label: 'Include customer details', kind: 'bool' },
    { key: 'payload', label: 'Extra data', kind: 'kv' },
  ],
  request_approval: [
    { key: 'title', label: 'Approval title', kind: 'text', required: true },
    { key: 'summary', label: 'Summary for approvers', kind: 'textarea' },
  ],
  run_workflow: [{ key: 'workflowId', label: 'Workflow', kind: 'workflow', required: true }],
};

export const defaultTriggerConfig = (type: string): WfTrigger['config'] => ({
  'customers.imported': { mode: 'per_import' }, 'webhook.received': { requireSignature: true }, schedule: { cron: '0 9 * * 1' }, 'tag.added': { tag: '' }, 'custom.event': { name: '' },
} as Record<string, WfTrigger['config']>)[type] ?? {};

export const defaultStep = (type: string, id: string): WfStep => {
  const config: Record<string, Record<string, unknown>> = {
    send_whatsapp_template: { templateName: '', language: 'en', bodyParams: [], purpose: 'marketing' },
    send_whatsapp_text: { text: '', purpose: 'service' },
    send_email: { subject: '', html: '<p>Hi {{customer.firstName|there}},</p>', purpose: 'marketing' },
    generate_ai_response: { mode: 'draft', input: '{{trigger.text}}' },
    generate_marketing_content: { contentType: 'social_post', brief: {}, submitForApproval: false },
    publish_social_post: { text: '{{vars.marketingBody}}', targets: [] },
    create_task: { title: 'Follow up with {{customer.fullName}}', taskType: 'follow_up', assignTo: 'owner', dueInHours: 24 },
    assign_owner: { mode: 'round_robin', roles: ['support_agent', 'employee'] },
    add_tag: { tags: [] }, remove_tag: { tags: [] },
    update_field: { field: 'leadStatus', value: 'contacted' },
    wait: { amount: 1, unit: 'days' },
    branch: { match: 'all', conditions: [] },
    ai_classify: { labels: ['question', 'complaint', 'other'], input: '{{trigger.text}}' },
    notify_team: { title: '', includeOwner: false, severity: 'info' },
    call_webhook: { target: 'n8n', method: 'POST', includeCustomer: true },
    request_approval: { title: 'Approve next step for {{customer.fullName}}' },
    run_workflow: { workflowId: '' },
  };
  return { id, type, config: structuredClone(config[type] ?? {}) };
};

export const nextStepId = (steps: WfStep[], type: string) => {
  const base = type.replace(/^(send_|generate_|request_)/, '').replace(/_/g, '-').slice(0, 30);
  let i = 1;
  while (steps.some((s) => s.id === `${base}-${i}`)) i++;
  return `${base}-${i}`;
};

export const getPath = (obj: Record<string, any>, path: string) => path.split('.').reduce<any>((a, k) => (a == null ? undefined : a[k]), obj); // eslint-disable-line @typescript-eslint/no-explicit-any
export const setPath = (obj: Record<string, any>, path: string, value: unknown): Record<string, any> => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const [head, ...rest] = path.split('.');
  if (!rest.length) {
    const copy = { ...obj };
    if (value === undefined || value === '') delete copy[head!]; else copy[head!] = value;
    return copy;
  }
  return { ...obj, [head!]: setPath(obj[head!] ?? {}, rest.join('.'), value) };
};
