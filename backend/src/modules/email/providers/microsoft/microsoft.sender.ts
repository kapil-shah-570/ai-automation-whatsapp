import { httpJson } from '../../../../common/utils/http';
import { buildRaw, EmailProviderError, statusError, type Creds, type Sender } from '../shared/email-provider';

/** Access tokens live about 1 hour: reuse them instead of asking Microsoft for a new one for every email. */
const tokens = new Map<string, { token: string; until: number }>();
const keyOf = (c: Creds) => [c.tenantId, c.clientId, c.clientSecret].join('\u0000');

export const microsoftAccessToken = async (c: Creds) => {
  const cached = tokens.get(keyOf(c));
  if (cached && cached.until > Date.now()) return cached.token;
  const r = await httpJson(`https://login.microsoftonline.com/${encodeURIComponent(c.tenantId)}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }).toString(),
  });
  if (!r.ok) {
    const busy = r.status >= 500 || r.status === 429;
    throw new EmailProviderError(`Microsoft sign-in: ${String(r.data?.error_description ?? r.data?.error ?? r.status).split(/\r?\n/)[0]}`, busy, !busy);
  }
  const token = r.data.access_token as string;
  tokens.set(keyOf(c), { token, until: Date.now() + Math.max(60, Number(r.data.expires_in ?? 3600) - 300) * 1000 });
  return token;
};

/** Sends the complete email (MIME, base64), so unsubscribe and reply headers are kept. Microsoft answers 202 without an id. */
export const microsoftSend: Sender = async (c, cfg, m) => {
  const token = await microsoftAccessToken(c);
  const r = await httpJson(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(cfg.fromEmail)}/sendMail`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' }, body: (await buildRaw(m)).toString('base64'),
  });
  if (!r.ok) {
    if (r.status === 401) tokens.delete(keyOf(c));
    throw statusError('Microsoft 365', r.status, r.data?.error?.message ?? `HTTP ${r.status}`, r.headers, r.data?.error?.code);
  }
  return {};
};
