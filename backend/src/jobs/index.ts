import { registerNotificationJobs, registerNotificationSubscriptions } from '../modules/notifications/notifications.jobs';
import { registerCrmJobs, scheduleCrmJobs } from '../modules/crm/crm.jobs';
import { registerImportJobs } from '../modules/customer-import/import.jobs';
import { registerWhatsAppJobs, scheduleWhatsAppJobs } from '../modules/whatsapp/whatsapp.jobs';
import { registerEmailJobs, scheduleEmailJobs } from '../modules/email/email.jobs';
import { registerCampaignJobs, scheduleCampaignJobs } from '../modules/campaigns/campaigns.jobs';
import { registerAiJobs, registerAiSubscriptions, scheduleAiJobs } from '../modules/ai/ai.jobs';
import { registerSocialJobs, scheduleSocialJobs } from '../modules/social/social.jobs';
import { registerAutomationJobs, registerAutomationSubscriptions } from '../modules/automation/automation.jobs';
import { registerReportJobs, scheduleReportJobs } from '../modules/reports/reports.jobs';
import { registerInsightJobs, scheduleInsightJobs } from '../modules/social-insights/insights.jobs';
import { registerLeadFinderJobs } from '../modules/lead-finder/lead-finder.jobs';
import { registerAdminJobs, scheduleAdminJobs } from '../modules/admin/admin.jobs';

let registered = false;
/**
 * Registers every module's job processors and event subscriptions.
 * Event subscriptions are needed in every process that emits events (API + worker);
 * processors only execute where workers run. `schedulers` installs repeatable jobs (idempotent).
 */
export const registerAllJobs = async (opts: { schedulers?: boolean } = {}) => {
  if (!registered) {
    registered = true;
    registerNotificationJobs();
    registerNotificationSubscriptions();
    registerCrmJobs();
    registerImportJobs();
    registerWhatsAppJobs();
    registerEmailJobs();
    registerCampaignJobs();
    registerAiJobs();
    registerAiSubscriptions();
    registerSocialJobs();
    registerAutomationJobs();
    registerAutomationSubscriptions();
    registerReportJobs();
    registerInsightJobs();
    registerLeadFinderJobs();
    registerAdminJobs();
  }
  if (opts.schedulers) {
    await scheduleCrmJobs();
    await scheduleWhatsAppJobs();
    await scheduleCampaignJobs();
    await scheduleEmailJobs();
    await scheduleSocialJobs();
    await scheduleReportJobs();
    await scheduleInsightJobs();
    await scheduleAdminJobs();
    await scheduleAiJobs();
  }
};
