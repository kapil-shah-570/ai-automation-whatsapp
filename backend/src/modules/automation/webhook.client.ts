import crypto from 'node:crypto';
import { publicFetchInit } from '../../common/utils/safe-net';
import { z } from 'zod';
import { registerProvider } from '../integrations/provider-registry';
import { assertPublicUrl } from '../knowledge-base/extract';
import { OrganizationModel } from '../organizations/organization.model';
import { getIntegration } from '../integrations/integrations.service';
import { AppError, BadRequest } from '../../common/errors';
import { env } from '../../config/env';

/** Outbound webhook failure; retryable for network errors, timeouts, 429 and 5xx. */
export class WebhookCallError extends AppError {
  constructor(message: string, public retryable: boolean, public httpStatus?: number) {
    super(502, 'WEBHOOK_CALL_FAILED', message);
  }
}

export const signPayload = (secret: string, body: string, ts: number) =>
  `t=${ts},v1=${crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}`;

const MAX_RESPONSE = 64 * 1024;

/**
 * POSTs JSON to an external endpoint: SSRF-checked (no private addresses unless explicitly allowed),
 * no redirects followed, 15s timeout, response capped. Signs with X-ABA-Signature when a secret is given.
 */
export const postJson = async (url: string, body: unknown, opts: { method?: 'POST' | 'PUT'; secret?: string; bearer?: string; idempotencyKey?: string } = {}) => {
  await assertPublicUrl(url, env.AUTOMATION_ALLOW_PRIVATE_WEBHOOKS);
  const raw = JSON.stringify(body);
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'User-Agent': 'ABA-Automation/1.0' };
  if (opts.secret) headers['X-ABA-Signature'] = signPayload(opts.secret, raw, Math.floor(Date.now() / 1000));
  if (opts.bearer) headers.Authorization = `Bearer ${opts.bearer}`;
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  let res: Response;
  try {
    res = await fetch(url, { ...publicFetchInit(env.AUTOMATION_ALLOW_PRIVATE_WEBHOOKS), method: opts.method ?? 'POST', headers, body: raw, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
  } catch (err) {
    throw new WebhookCallError(`Webhook request failed: ${(err as Error).name === 'TimeoutError' ? 'timed out after 15s' : (err as Error).message}`, true);
  }
  const text = (await res.text()).slice(0, MAX_RESPONSE);
  if (res.status >= 300 && res.status < 400) throw new WebhookCallError(`Webhook responded with a redirect (HTTP ${res.status}); redirects are not followed`, false, res.status);
  if (!res.ok) throw new WebhookCallError(`Webhook responded HTTP ${res.status}: ${text.slice(0, 200)}`, res.status === 429 || res.status >= 500, res.status);
  let data: unknown = text;
  try { data = text ? JSON.parse(text) : null; } catch { /* keep text */ }
  return { status: res.status, data };
};

/** Resolves the destination of a "Call webhook" step: the org's n8n integration, or an allow-listed URL. */
export const resolveWebhookTarget = async (orgId: string, c: { target: 'n8n' | 'url'; accountKey?: string; path?: string; url?: string }) => {
  if (c.target === 'n8n') {
    const integ = await getIntegration<{ signingSecret?: string; authToken?: string }, { baseUrl: string }>(orgId, 'n8n', c.accountKey || 'default');
    const base = integ.config.baseUrl.replace(/\/+$/, '');
    const path = (c.path ?? '').replace(/^\/+/, '');
    if (path.split('/').includes('..')) throw BadRequest('Invalid webhook path');
    return { url: path ? `${base}/${path}` : base, secret: integ.credentials.signingSecret, bearer: integ.credentials.authToken };
  }
  const u = new URL(c.url!);
  const org = await OrganizationModel.findById(orgId).select('settings.automation').lean();
  const allowed = ((org?.settings as { automation?: { allowedWebhookHosts?: string[] } } | undefined)?.automation?.allowedWebhookHosts ?? []).map((h) => h.toLowerCase());
  if (!allowed.includes(u.host.toLowerCase()) && !allowed.includes(u.hostname.toLowerCase())) {
    throw BadRequest(`Host ${u.host} is not in the allowed webhook hosts (Settings → Automation)`);
  }
  return { url: u.toString(), secret: undefined, bearer: undefined };
};

export const registerN8nProvider = () =>
  registerProvider({
    provider: 'n8n', label: 'n8n (optional)', category: 'automation', multiAccount: true, oauth: false, accountKeyFrom: 'baseUrl',
    description: 'Optional: hand off workflow steps to n8n through its Webhook node. The internal engine stays the primary automation system.',
    credentialsSchema: z.object({ signingSecret: z.string().min(16).max(200).optional().or(z.literal('')), authToken: z.string().max(500).optional().or(z.literal('')) }),
    configSchema: z.object({ baseUrl: z.string().url().refine((u) => /^https?:\/\//.test(u), 'http(s) URL required') }).passthrough(),
    fields: [
      { key: 'baseUrl', label: 'n8n webhook address', type: 'url', required: true, placeholder: 'https://n8n.yourcompany.com/webhook', hint: 'The Production URL of your Webhook node, without the last part (the path)' },
      { key: 'authToken', label: 'Header auth token', secret: true, advanced: true, hint: 'If your Webhook node uses Header Auth: sent as "Authorization: Bearer <token>"' },
      { key: 'signingSecret', label: 'Signing secret', secret: true, advanced: true, hint: 'We add X-ABA-Signature: t=<unix>,v1=HMAC-SHA256(secret, "<t>.<body>") so n8n can verify calls' },
    ],
    steps: [
      { text: 'Only needed if you already use n8n. The built-in Automation works without it.' },
      { text: 'In n8n add a "Webhook" node (method POST), activate the workflow and copy its Production URL.', url: 'https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/' },
      { text: 'Paste the URL here without the final path, e.g. https://n8n.yourcompany.com/webhook. Use the path in the workflow step.' },
      { text: 'Add the n8n host under Settings → Automation → Allowed webhook hosts.' },
    ],
    requirements: ['A reachable n8n instance with an active Webhook node (production URL)', 'Optional: header auth token and/or signature verification in the n8n workflow'],
    docsUrl: 'https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/',
    lookupKey: () => undefined,
    test: async (_c, cfg) => {
      try {
        const u = await assertPublicUrl(String((cfg as { baseUrl: string }).baseUrl), env.AUTOMATION_ALLOW_PRIVATE_WEBHOOKS);
        // Reachability only: n8n answers unknown webhook paths with 404, which still proves the host is n8n-reachable.
        const res = await fetch(u.toString(), { ...publicFetchInit(env.AUTOMATION_ALLOW_PRIVATE_WEBHOOKS), method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(10_000) });
        return { ok: res.status < 500, message: res.status < 500 ? `Reachable (HTTP ${res.status}). Calls are sent to <base URL>/<step path>.` : `n8n responded HTTP ${res.status}` };
      } catch (err) {
        return { ok: false, message: `Not reachable: ${(err as Error).message}` };
      }
    },
  });
