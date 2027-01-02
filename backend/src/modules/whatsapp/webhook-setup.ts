import { env } from '../../config/env';
import { BadRequest } from '../../common/errors';
import { logger } from '../../common/logger';
import { randomToken } from '../../common/utils/crypto';
import { getIntegration, logIntegration } from '../integrations/integrations.service';
import { IntegrationModel } from '../integrations/integration.model';
import { waClient, type WaConfig, type WaCredentials } from './whatsapp.client';

/** The address Meta calls, built from the public backend address (API_PUBLIC_URL). */
export const whatsappCallbackUrl = () => `${env.API_PUBLIC_URL.replace(/\/$/, '')}/api/webhooks/whatsapp`;
export const isPublicUrl = (u: string) => /^https:\/\//.test(u) && !/\/\/(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.)/.test(u);

const WEBHOOK_OBJECT = 'whatsapp_business_account';
const WEBHOOK_FIELDS = ['messages', 'message_template_status_update'];

export interface WebhookSetupResult { connected: boolean; callbackUrl: string; /** The Meta app already sends its events to this other address; replaced only when asked to. */ otherUrl?: string }

/**
 * Does in Meta what is otherwise clicked by hand, so customer messages and delivery updates reach this app:
 * 1. links the Meta app to the WhatsApp Business Account (without this Meta delivers nothing, even with a correct callback URL);
 * 2. sets the app's callback URL, verify token and fields. Meta calls the address at once to verify it.
 */
export const connectWebhook = async (orgId: string, opts: { replace?: boolean } = {}): Promise<WebhookSetupResult> => {
  const integ = await getIntegration<WaCredentials, WaConfig>(orgId, 'whatsapp');
  const { credentials: creds, config: cfg } = integ;
  await waClient.subscribeApp(creds, cfg);

  const callbackUrl = whatsappCallbackUrl();
  if (!isPublicUrl(callbackUrl)) throw BadRequest('Meta cannot reach this server: API_PUBLIC_URL must be a public https:// address, not localhost. Set it in the backend .env, restart the backend and try again.');
  const appSecret = creds.appSecret || env.WHATSAPP_APP_SECRET;
  if (!appSecret) throw BadRequest('Add the Meta App Secret to the WhatsApp connection first.');

  const appId = await waClient.appIdOfToken(creds);
  const app = { accessToken: `${appId}|${appSecret}` };
  const current = (await waClient.listAppWebhooks(app, appId)).find((s) => s.object === WEBHOOK_OBJECT);
  if (current?.callback_url && current.callback_url !== callbackUrl && !opts.replace) return { connected: false, callbackUrl, otherUrl: current.callback_url };

  let verifyToken = cfg.verifyToken;
  if (!verifyToken) {
    verifyToken = randomToken(24);
    await IntegrationModel.updateOne({ _id: integ.id }, { $set: { 'config.verifyToken': verifyToken } });
  }
  // Meta replaces the whole field list: keep the ones the app already listens to.
  const fields = [...new Set([...(current?.fields ?? []).map((f) => f.name), ...WEBHOOK_FIELDS])];
  const set = (list: string[]) => waClient.setAppWebhook(app, appId, { object: WEBHOOK_OBJECT, callback_url: callbackUrl, verify_token: verifyToken, fields: list.join(',') });
  try {
    await set(fields);
  } catch (err) {
    // Meta refuses the whole list when one old field is no longer allowed for the app. This app needs only its own two.
    if (fields.length === WEBHOOK_FIELDS.length) throw err;
    logger.warn({ orgId, err: (err as Error).message, fields: fields.length }, 'Meta refused the existing webhook fields; subscribing to the needed ones only');
    await set(WEBHOOK_FIELDS);
  }
  await logIntegration(orgId, 'whatsapp', 'webhook.connect', true, callbackUrl);
  return { connected: true, callbackUrl };
};

/** After a connection is saved. Never fails the save: a problem is shown in the webhook error list on the settings page. */
export const connectWebhookQuietly = async (orgId: string) => {
  try {
    const r = await connectWebhook(orgId);
    if (r.otherUrl) await logIntegration(orgId, 'whatsapp', 'webhook.connect', false, `Your Meta app sends its events to another address (${r.otherUrl}). Press "Connect automatically" to use this app instead.`);
  } catch (e) {
    await logIntegration(orgId, 'whatsapp', 'webhook.connect', false, (e as Error).message);
  }
};
