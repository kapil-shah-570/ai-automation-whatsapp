import { registerProcessor } from '../../queue/registry';
import { QUEUES, getQueue } from '../../queue/queues';
import { deliverWhatsAppMessage, refreshPendingTemplates } from './whatsapp.service';
import { processWhatsAppWebhook } from '../webhooks/whatsapp.webhook';
import { registerWhatsAppProvider } from './whatsapp.provider';
import { withSameKey } from '../integrations/key-guard';
import { warnExpiringTokens } from '../integrations/integrations.service';

export const registerWhatsAppJobs = () => {
  registerWhatsAppProvider();
  registerProcessor(QUEUES.whatsapp, 'send', deliverWhatsAppMessage);
  registerProcessor(QUEUES.whatsapp, 'webhook', processWhatsAppWebhook);
  registerProcessor(QUEUES.scheduled, 'integration-token-check', () => warnExpiringTokens());
  registerProcessor(QUEUES.scheduled, 'wa-template-status', withSameKey(refreshPendingTemplates));
};
export const scheduleWhatsAppJobs = async () => {
  await getQueue(QUEUES.scheduled).upsertJobScheduler('integration-token-check', { pattern: '0 8 * * *' }, { name: 'integration-token-check', data: {} });
  // Templates waiting for Meta's review: check every 5 minutes so they turn Approved without anyone pressing Sync.
  await getQueue(QUEUES.scheduled).upsertJobScheduler('wa-template-status', { pattern: '*/5 * * * *' }, { name: 'wa-template-status', data: {} });
};
