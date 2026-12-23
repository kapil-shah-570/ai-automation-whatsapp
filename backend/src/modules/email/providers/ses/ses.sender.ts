import { httpJson } from '../../../../common/utils/http';
import { buildRaw, statusError, type Sender } from '../shared/email-provider';
import { signAws } from './sigv4';

export const sesSend: Sender = async (c, cfg, m) => {
  const raw = await buildRaw(m);
  const url = `https://email.${cfg.region}.amazonaws.com/v2/email/outbound-emails`;
  const body = JSON.stringify({ Content: { Raw: { Data: raw.toString('base64') } }, ...(cfg.configurationSet ? { ConfigurationSetName: cfg.configurationSet } : {}) });
  const headers = signAws({ method: 'POST', url, region: cfg.region, service: 'ses', accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, body, headers: { 'content-type': 'application/json' } });
  const r = await httpJson(url, { method: 'POST', headers, body });
  if (!r.ok) throw statusError('SES', r.status, r.data?.message ?? r.data?.Message ?? `HTTP ${r.status}`, r.headers, r.headers?.get?.('x-amzn-errortype') ?? undefined);
  return { providerMessageId: r.data.MessageId };
};
