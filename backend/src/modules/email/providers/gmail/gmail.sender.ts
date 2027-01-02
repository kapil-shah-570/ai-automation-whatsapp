import { httpJson } from '../../../../common/utils/http';
import { buildRaw, EmailProviderError, statusError, type Creds, type Sender } from '../shared/email-provider';

/** Access tokens live 1 hour: reuse them instead of asking Google for a new one for every email. */
const gmailTokens = new Map<string, { token: string; until: number }>();
export const gmailAccessToken = async (c: Creds) => (await gmailAccess(c)).token;

const SEND_SCOPES = ['https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/gmail.compose', 'https://www.googleapis.com/auth/gmail.modify', 'https://mail.google.com/'];
export const NO_SEND_PERMISSION = 'Gmail: this refresh token has no permission to send emails. Open OAuth Playground, enter the scope https://www.googleapis.com/auth/gmail.send, sign in and allow it, then paste the new refresh token here.';
/** Does this permission list (space separated, from Google) allow sending? */
export const maySend = (scope: string) => scope.split(/\s+/).some((s) => SEND_SCOPES.includes(s));

/** fresh: ask Google again, also for the permissions this token has (scope). */
export const gmailAccess = async (c: Creds, fresh = false): Promise<{ token: string; scope?: string }> => {
  const key = `${c.clientId}\u0000${c.refreshToken}`;
  const cached = gmailTokens.get(key);
  if (!fresh && cached && cached.until > Date.now()) return { token: cached.token };
  const r = await httpJson('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken, grant_type: 'refresh_token' }).toString() });
  if (!r.ok) throw new EmailProviderError(`Gmail OAuth: ${r.data?.error_description ?? r.data?.error ?? r.status}`, r.status >= 500, true);
  const token = r.data.access_token as string;
  gmailTokens.set(key, { token, until: Date.now() + Math.max(60, Number(r.data.expires_in ?? 3600) - 300) * 1000 });
  return { token, scope: r.data.scope };
};
export const gmailSend: Sender = async (c, _cfg, m) => {
  const token = await gmailAccessToken(c);
  const raw = (await buildRaw(m)).toString('base64url');
  const r = await httpJson('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw }) });
  if (!r.ok) {
    if (r.status === 401) gmailTokens.delete(`${c.clientId}\u0000${c.refreshToken}`);
    // Gmail reports "User-rate limit exceeded" / "Daily Limit Exceeded" as 403 or 429.
    const reason = String(r.data?.error?.errors?.[0]?.reason ?? r.data?.error?.status ?? '');
    const status = r.status === 403 && /rateLimit|userRateLimitExceeded|dailyLimitExceeded|quotaExceeded/i.test(reason) ? 429 : r.status;
    if (/insufficient.*scope|insufficientPermissions/i.test(`${reason} ${r.data?.error?.message ?? ''}`)) throw new EmailProviderError(NO_SEND_PERMISSION, false, true);
    throw statusError('Gmail', status, r.data?.error?.message ?? `HTTP ${r.status}`, r.headers, /daily|quota/i.test(reason) ? 'daily quota' : reason);
  }
  return { providerMessageId: r.data.id };
};
