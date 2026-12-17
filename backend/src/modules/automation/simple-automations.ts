import { WorkflowModel } from './workflow.model';
import { WORKFLOW_TEMPLATES } from './workflow-templates';
import { publishWorkflow, setWorkflowStatus, useTemplate } from './automation.service';
import { OrganizationModel } from '../organizations/organization.model';
import { BadRequest } from '../../common/errors';

/** Plain-language wording for the ready-made automations, for the simple on/off screen. */
const PLAIN: Record<string, { title: string; what: string; warning?: string }> = {
  'import-campaign-suggestion': {
    title: 'After an Excel import, draft a welcome message',
    what: 'When you upload contacts, the AI writes a welcome message and a manager gets a task to review it. Nobody is messaged until you approve and send it.',
  },
  'whatsapp-support-triage': {
    title: 'Sort incoming WhatsApp messages',
    what: 'Complaints and refund requests go straight to your team with an alert. Normal questions get an AI answer when the AI is confident.',
    warning: 'This also answers questions, so it turns off the simple "AI replies on WhatsApp" switch to avoid double replies.',
  },
  'customer-follow-up': {
    title: 'Check in with quiet customers every Monday',
    what: 'Emails customers who agreed to marketing and have not been contacted for 30 days. After 3 days, people who replied are tagged "engaged"; the rest get a call task.',
  },
  'weekly-social-content': {
    title: 'Weekly social media post',
    what: 'Every week the AI drafts a post for your Facebook / LinkedIn page and sends it for approval before publishing.',
  },
  'failed-automation-alert': {
    title: 'Tell me when an automation fails',
    what: 'If any automation stops with an error, admins get an alert and a task to look at it.',
  },
};

type AiSettings = { autoReplyEnabled?: boolean; emailAutoReplyEnabled?: boolean };

/** The simple automation screen: AI reply switches + ready-made automations with their on/off state. */
export const listSimpleAutomations = async (orgId: string) => {
  const [workflows, org] = await Promise.all([
    WorkflowModel.find({ organizationId: orgId, templateKey: { $in: WORKFLOW_TEMPLATES.map((t) => t.key) }, status: { $ne: 'archived' } }).select('templateKey status lastError updatedAt').sort({ updatedAt: -1 }).lean(),
    OrganizationModel.findById(orgId).select('settings.ai').lean(),
  ]);
  const ai = ((org?.settings as { ai?: AiSettings } | undefined)?.ai) ?? {};
  return {
    aiReplies: { whatsapp: !!ai.autoReplyEnabled, email: !!ai.emailAutoReplyEnabled },
    automations: WORKFLOW_TEMPLATES.map((t) => {
      const w = workflows.find((x) => x.templateKey === t.key);
      return {
        key: t.key, title: PLAIN[t.key]?.title ?? t.name, what: PLAIN[t.key]?.what ?? t.description, warning: PLAIN[t.key]?.warning,
        needs: t.requirements, on: w?.status === 'active', workflowId: w ? String(w._id) : null,
      };
    }),
  };
};

/** One switch: ON = create from template (if needed), publish, activate. OFF = pause. */
export const toggleSimpleAutomation = async (orgId: string, userId: string, key: string, on: boolean) => {
  if (!WORKFLOW_TEMPLATES.some((t) => t.key === key)) throw BadRequest('Unknown automation');
  let w = await WorkflowModel.findOne({ organizationId: orgId, templateKey: key, status: { $ne: 'archived' } }).sort({ updatedAt: -1 }).lean();
  if (!on) {
    if (w?.status === 'active') await setWorkflowStatus(orgId, String(w._id), 'pause');
    return listSimpleAutomations(orgId);
  }
  if (!w) w = (await useTemplate(orgId, userId, key)) as unknown as typeof w;
  const id = String(w!._id);
  if (!w!.publishedVersion) await publishWorkflow(orgId, userId, id, 'Turned on from Automations');
  if (w!.status !== 'active') await setWorkflowStatus(orgId, id, 'activate');
  // Avoid two replies to the same WhatsApp message.
  if (key === 'whatsapp-support-triage') await OrganizationModel.updateOne({ _id: orgId }, { $set: { 'settings.ai.autoReplyEnabled': false } });
  return listSimpleAutomations(orgId);
};
