/**
 * Ready-made workflows for the spec's example automations (A–E). Using a template creates an editable draft;
 * nothing runs until it is published and activated. Org-specific values (e.g. social accounts) are filled at use time.
 */
export interface WorkflowTemplate {
  key: string;
  letter: 'A' | 'B' | 'C' | 'D' | 'E';
  name: string;
  description: string;
  category: 'crm' | 'support' | 'marketing' | 'social' | 'operations';
  requirements: string[];
  notes: string[];
  settings: { allowReentry: boolean; reentryCooldownHours: number };
  definition: (ctx: { socialTargets: { provider: string; accountKey: string }[] }) => Record<string, unknown>;
}

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    key: 'import-campaign-suggestion', letter: 'A', category: 'crm',
    name: 'Excel import → AI campaign suggestion',
    description: 'When an import finishes, draft a campaign message with AI (ready to use right away), and give the team a review task. Imported customers are never messaged automatically.',
    requirements: ['OpenAI integration (or platform AI key)'],
    notes: ['Validation, normalisation, duplicate checks and the import report happen in the import pipeline before this runs.', 'The AI draft is a message template, so it is ready at once (unless the "AI WhatsApp & email templates" approval is turned on). Sending a campaign to the import follows the bulk-sending approval rule.'],
    settings: { allowReentry: true, reentryCooldownHours: 0 },
    definition: () => ({
      trigger: { type: 'customers.imported', config: { mode: 'per_import' } },
      conditions: { match: 'all', conditions: [{ field: 'trigger.createdCount', operator: 'gt', value: 0 }] },
      steps: [
        { id: 'draft', name: 'Draft campaign with AI', type: 'generate_marketing_content', config: { contentType: 'whatsapp_message', title: 'Welcome to our new customers', brief: { goal: 'Welcome newly imported customers and invite them to reply', audience: '{{trigger.createdCount}} newly imported customers' }, submitForApproval: true } },
        { id: 'review', name: 'Review task', type: 'create_task', config: { title: 'Review AI campaign suggestion for the new import', description: 'Import {{trigger.importId}} added {{trigger.createdCount}} customers. Review "{{vars.marketingTitle}}" in Marketing, then create a campaign for the imported customers.', taskType: 'other', dueInHours: 24, assignTo: 'unassigned' } },
        { id: 'notify', name: 'Notify marketing', type: 'notify_team', config: { title: 'Import complete: {{trigger.createdCount}} new customers', body: 'An AI campaign draft is ready in Marketing. Imported customers are not contacted until someone creates and sends a campaign.', roles: ['org_admin', 'marketing_manager'], includeOwner: false, severity: 'info' } },
      ],
    }),
  },
  {
    key: 'whatsapp-support-triage', letter: 'B', category: 'support',
    name: 'Incoming WhatsApp support triage',
    description: 'Classify each incoming WhatsApp message. Complaints and refunds are tagged, assigned round-robin and escalated; other questions get a knowledge-base answer when confidence and safety rules allow.',
    requirements: ['WhatsApp Cloud API integration', 'OpenAI integration (or platform AI key)', 'Knowledge base documents for good answers'],
    notes: ['Webhook verification, customer identification and conversation history are handled by the WhatsApp webhook before this runs.', 'Turn off "AI auto-reply" in AI Assistant settings when using this workflow, so customers do not get two replies.'],
    settings: { allowReentry: true, reentryCooldownHours: 0 },
    definition: () => ({
      trigger: { type: 'whatsapp.message_received', config: {} },
      conditions: { match: 'all', conditions: [] },
      steps: [
        { id: 'classify', name: 'Classify intent', type: 'ai_classify', config: { labels: ['question', 'order', 'complaint', 'refund', 'other'], input: '{{trigger.text}}' } },
        { id: 'route', name: 'Needs a human?', type: 'branch', config: { match: 'any', conditions: [{ field: 'vars.classification', operator: 'in', value: ['complaint', 'refund'] }] }, onTrue: 'tag', onFalse: 'answer' },
        { id: 'answer', name: 'Answer with AI (if confident)', type: 'generate_ai_response', config: { mode: 'send_if_confident', input: '{{trigger.text}}' }, next: null },
        { id: 'tag', name: 'Tag', type: 'add_tag', config: { tags: ['needs-attention'] } },
        { id: 'assign', name: 'Assign agent', type: 'assign_owner', config: { mode: 'round_robin', roles: ['support_agent'] }, continueOnError: true },
        { id: 'notify', name: 'Alert the agent', type: 'notify_team', config: { title: 'Escalated ({{vars.classification}}): {{customer.fullName}}', body: '{{trigger.text}}', includeOwner: true, roles: ['org_admin'], severity: 'warning' } },
      ],
    }),
  },
  {
    key: 'customer-follow-up', letter: 'C', category: 'marketing',
    name: 'Customer follow-up',
    description: 'Every Monday, email opted-in customers not contacted for 30 days. After 3 days, tag those who replied and create a call task for the rest. Consent, opt-out, suppression and frequency limits are checked on every send.',
    requirements: ['Email integration (SMTP, Resend, SES or Gmail)'],
    notes: ['Customers who opt out are skipped automatically (the send step records "not sent").', 'Add a "Request approval" step before the email if your policy requires it.'],
    settings: { allowReentry: true, reentryCooldownHours: 24 * 30 },
    definition: () => ({
      trigger: { type: 'schedule', config: { cron: '0 10 * * 1', audience: { rules: { match: 'all', conditions: [{ field: 'lastContactedAt', operator: 'older_than_days', value: 30 }, { field: 'consent.email.status', operator: 'eq', value: 'opted_in' }] }, limit: 500 } } },
      conditions: { match: 'all', conditions: [{ field: 'communicationPreferences.doNotContact', operator: 'neq', value: true }] },
      steps: [
        { id: 'email', name: 'Send check-in email', type: 'send_email', config: { subject: '{{customer.firstName|Hello}}, it has been a while', html: '<p>Hi {{customer.firstName|there}},</p><p>We wanted to check in and see how things are going. Just reply to this email if there is anything we can help with.</p>', purpose: 'marketing' } },
        { id: 'wait', name: 'Wait 3 days', type: 'wait', config: { amount: 3, unit: 'days' } },
        { id: 'replied', name: 'Did they reply?', type: 'branch', config: { match: 'all', conditions: [{ field: 'lastInboundAt', operator: 'within_days', value: 3 }] }, onTrue: 'engaged', onFalse: 'call' },
        { id: 'engaged', name: 'Tag engaged', type: 'add_tag', config: { tags: ['engaged'] }, next: null },
        { id: 'call', name: 'Follow-up call task', type: 'create_task', config: { title: 'Follow-up call: {{customer.fullName}}', taskType: 'call', dueInHours: 48, assignTo: 'owner' } },
      ],
    }),
  },
  {
    key: 'weekly-social-content', letter: 'D', category: 'social',
    name: 'Weekly social media content',
    description: 'Every Monday, generate a social post from your brand profile, submit it for approval and schedule it on your connected pages. Publishing uses the official Meta / LinkedIn APIs.',
    requirements: ['OpenAI integration (or platform AI key)', 'At least one connected Facebook, Instagram or LinkedIn account', 'Brand profile in Settings'],
    notes: ['Instagram requires an image: add a Media URL to the publish step or remove Instagram.', 'Approval is required when "Social publishing" approval is on (default).'],
    settings: { allowReentry: true, reentryCooldownHours: 0 },
    definition: ({ socialTargets }) => ({
      trigger: { type: 'schedule', config: { cron: '0 9 * * 1' } },
      conditions: { match: 'all', conditions: [] },
      steps: [
        { id: 'generate', name: 'Generate post', type: 'generate_marketing_content', config: { contentType: 'social_post', title: 'Weekly post {{trigger.scheduledAt}}', brief: { goal: 'Weekly engagement post about our services', platform: socialTargets[0]?.provider ?? 'facebook' } } },
        { id: 'publish', name: 'Submit & schedule', type: 'publish_social_post', config: { text: '{{vars.marketingBody}}', targets: socialTargets.filter((t) => t.provider !== 'instagram'), scheduleInHours: 4 } },
        { id: 'notify', name: 'Tell marketing', type: 'notify_team', config: { title: 'Weekly social post ready for approval', body: '{{vars.marketingTitle}}', roles: ['org_admin', 'marketing_manager'], severity: 'info' } },
      ],
    }),
  },
  {
    key: 'failed-automation-alert', letter: 'E', category: 'operations',
    name: 'Failed automation handling',
    description: 'When any workflow run fails after its retries, alert admins and open an investigation task. Failed runs can be retried safely from the run page (sends are de-duplicated).',
    requirements: [],
    notes: ['Retries with backoff and dead-letter recording happen in the engine before this fires.', 'A failure inside this workflow does not re-trigger it (loop protection).'],
    settings: { allowReentry: true, reentryCooldownHours: 0 },
    definition: () => ({
      trigger: { type: 'custom.event', config: { name: 'workflow.failed' } },
      conditions: { match: 'all', conditions: [] },
      steps: [
        { id: 'notify', name: 'Alert admins', type: 'notify_team', config: { title: 'Automation failed: {{trigger.workflowName}}', body: 'Step {{trigger.stepId}}: {{trigger.error}}', roles: ['org_admin'], severity: 'error' } },
        { id: 'task', name: 'Investigation task', type: 'create_task', config: { title: 'Investigate failed workflow "{{trigger.workflowName}}"', description: 'Run {{trigger.runId}} failed at step {{trigger.stepId}}: {{trigger.error}}. Open Automation → Runs to inspect and retry.', taskType: 'other', dueInHours: 4, assignTo: 'unassigned' } },
      ],
    }),
  },
];
export const getTemplate = (key: string) => WORKFLOW_TEMPLATES.find((t) => t.key === key);
