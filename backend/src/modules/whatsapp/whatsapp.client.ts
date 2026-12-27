import { env } from '../../config/env';
import { httpJson } from '../../common/utils/http';

export interface WaCredentials { accessToken: string; appSecret?: string }
export interface WaConfig { phoneNumberId: string; wabaId: string; displayPhone?: string; verifyToken?: string }

export class WhatsAppApiError extends Error {
  constructor(message: string, public code: number | undefined, public status: number, public retryable: boolean, public authError: boolean, public details?: unknown) {
    super(message);
  }
}

const base = () => `https://graph.facebook.com/${env.WHATSAPP_GRAPH_VERSION}`;

// https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes
const RETRYABLE_CODES = new Set([1, 2, 4, 80007, 130429, 131000, 131016, 131056, 133004]);
const AUTH_CODES = new Set([0, 190, 10, 200, 3, 33]);

const call = async <T>(creds: WaCredentials, path: string, init: RequestInit = {}): Promise<T> => {
  const res = await httpJson<any>(`${base()}${path}`, { ...init, headers: { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } }); // eslint-disable-line @typescript-eslint/no-explicit-any
  if (res.ok) return res.data as T;
  const e = res.data?.error ?? {};
  const code: number | undefined = e.code;
  const retryable = res.status >= 500 || res.status === 429 || (code !== undefined && RETRYABLE_CODES.has(code));
  const authError = res.status === 401 || (code !== undefined && AUTH_CODES.has(code) && res.status !== 400);
  throw new WhatsAppApiError(e.error_user_msg ?? e.message ?? `HTTP ${res.status}`, code, res.status, retryable, authError, e.error_data ?? e);
};

export type WaOutbound =
  /** format 'rich': written with the editor's formatting (links, buttons, images): turned into the best WhatsApp message when sent. */
  | { type: 'text'; text: string; previewUrl?: boolean; format?: 'rich' }
  | { type: 'template'; template: { name: string; language: string; components?: unknown[] } }
  | { type: 'image' | 'document' | 'video' | 'audio'; media: { link: string; caption?: string; filename?: string } }
  | { type: 'interactive'; interactive: Record<string, unknown> };

export const buildMessagePayload = (to: string, m: WaOutbound): Record<string, unknown> => {
  const base = { messaging_product: 'whatsapp', recipient_type: 'individual', to };
  switch (m.type) {
    case 'text': return { ...base, type: 'text', text: { body: m.text, preview_url: m.previewUrl ?? false } };
    case 'template': return { ...base, type: 'template', template: { name: m.template.name, language: { code: m.template.language }, ...(m.template.components?.length ? { components: m.template.components } : {}) } };
    case 'interactive': return { ...base, type: 'interactive', interactive: m.interactive };
    default: {
      const media: Record<string, unknown> = { link: m.media.link };
      if (m.media.caption && m.type !== 'audio') media.caption = m.media.caption;
      if (m.media.filename && m.type === 'document') media.filename = m.media.filename;
      return { ...base, type: m.type, [m.type]: media };
    }
  }
};

export const waClient = {
  sendMessage: (creds: WaCredentials, cfg: WaConfig, to: string, m: WaOutbound) =>
    call<{ messages: { id: string }[]; contacts?: { wa_id: string }[] }>(creds, `/${cfg.phoneNumberId}/messages`, { method: 'POST', body: JSON.stringify(buildMessagePayload(to, m)) }),
  markRead: (creds: WaCredentials, cfg: WaConfig, messageId: string, typing = false) =>
    call(creds, `/${cfg.phoneNumberId}/messages`, { method: 'POST', body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: messageId, ...(typing ? { typing_indicator: { type: 'text' } } : {}) }) }),
  /** Links the Meta app that owns the token to the WhatsApp Business Account. Repeating it changes nothing. */
  subscribeApp: (creds: WaCredentials, cfg: WaConfig) => call<{ success: boolean }>(creds, `/${cfg.wabaId}/subscribed_apps`, { method: 'POST' }),
  /** The Meta app an access token was made for. */
  appIdOfToken: async (creds: WaCredentials) => {
    const r = await call<{ data?: { app_id?: string } }>(creds, `/debug_token?input_token=${encodeURIComponent(creds.accessToken)}`);
    if (!r.data?.app_id) throw new WhatsAppApiError('Meta did not say which app this access token belongs to', undefined, 400, false, false);
    return r.data.app_id;
  },
  /** App-level webhooks. These two calls need an app access token ("app id|app secret"), not the user's. */
  listAppWebhooks: async (app: WaCredentials, appId: string) =>
    (await call<{ data?: { object: string; callback_url?: string; fields?: { name: string }[] }[] }>(app, `/${appId}/subscriptions`)).data ?? [],
  setAppWebhook: (app: WaCredentials, appId: string, body: { object: string; callback_url: string; verify_token: string; fields: string }) =>
    call<{ success: boolean }>(app, `/${appId}/subscriptions`, { method: 'POST', body: JSON.stringify(body) }),
  getPhoneNumber: (creds: WaCredentials, cfg: WaConfig) =>
    call<{ id: string; display_phone_number: string; verified_name: string; quality_rating?: string; messaging_limit_tier?: string }>(creds, `/${cfg.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,messaging_limit_tier`),
  listTemplates: async (creds: WaCredentials, cfg: WaConfig) => {
    const out: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
    let next: string | null = `/${cfg.wabaId}/message_templates?limit=100&fields=name,language,status,category,components,rejected_reason,quality_score`;
    while (next) {
      const page: { data: any[]; paging?: { next?: string; cursors?: { after?: string } } } = await call(creds, next); // eslint-disable-line @typescript-eslint/no-explicit-any
      out.push(...page.data);
      next = page.paging?.next && page.paging.cursors?.after ? `/${cfg.wabaId}/message_templates?limit=100&after=${page.paging.cursors.after}&fields=name,language,status,category,components,rejected_reason,quality_score` : null;
    }
    return out;
  },
  createTemplate: (creds: WaCredentials, cfg: WaConfig, body: { name: string; language: string; category: string; components: unknown[] }) =>
    call<{ id: string; status: string; category: string }>(creds, `/${cfg.wabaId}/message_templates`, { method: 'POST', body: JSON.stringify(body) }),
  getMedia: (creds: WaCredentials, mediaId: string) => call<{ url: string; mime_type: string; file_size?: number }>(creds, `/${mediaId}`),
  downloadMedia: async (creds: WaCredentials, url: string) => {
    // Cloud API media URLs are served from lookaside.fbsbx.com; keep the list tight so the token never goes elsewhere.
    if (!/^https:\/\/([a-z0-9-]+\.)*(fbsbx\.com|fbcdn\.net|facebook\.com|whatsapp\.net)\//i.test(url)) throw new WhatsAppApiError('Unexpected media host', undefined, 400, false, false);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${creds.accessToken}` } });
    if (!res.ok || !res.body) throw new WhatsAppApiError(`Media download failed (${res.status})`, undefined, res.status, res.status >= 500, res.status === 401);
    return res;
  },
  /** Changes the content of an existing template (Meta reviews it again). */
  editTemplate: (creds: WaCredentials, templateId: string, body: { category?: string; components: unknown[] }) =>
    call<{ success: boolean }>(creds, `/${templateId}`, { method: 'POST', body: JSON.stringify(body) }),
  /** With hsmId only that language is deleted; with the name only, every language of the template. */
  deleteTemplate: (creds: WaCredentials, cfg: WaConfig, name: string, hsmId?: string) =>
    call(creds, `/${cfg.wabaId}/message_templates?name=${encodeURIComponent(name)}${hsmId ? `&hsm_id=${encodeURIComponent(hsmId)}` : ''}`, { method: 'DELETE' }),
};
