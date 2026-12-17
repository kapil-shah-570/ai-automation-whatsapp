import { registerProcessor } from '../../queue/registry';
import { QUEUES, getQueue } from '../../queue/queues';
import { deliverWhatsAppMessage } from './whatsapp.service';
import { processWhatsAppWebhook } from '../webhooks/whatsapp.webhook';
import { registerWhatsAppProvider } from './whatsapp.provider';
import { warnExpiringTokens } from '../integrations/integrations.service';

export const registerWhatsAppJobs = () => {
  registerWhatsAppProvider();
  registerProcessor(QUEUES.whatsapp, 'send', deliverWhatsAppMessage);
  registerProcessor(QUEUES.whatsapp, 'webhook', processWhatsAppWebhook);
  registerProcessor(QUEUES.scheduled, 'integration-token-check', () => warnExpiringTokens());
};
export const scheduleWhatsAppJobs = async () => {
  await getQueue(QUEUES.scheduled).upsertJobScheduler('integration-token-check', { pattern: '0 8 * * *' }, { name: 'integration-token-check', data: {} });
};
