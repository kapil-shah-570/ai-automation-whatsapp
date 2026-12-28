import { z } from 'zod';
import type { ProviderDefinition } from '../../../integrations/provider-registry';
import { httpJson } from '../../../../common/utils/http';
import { senderConfig, senderFields } from '../shared/email-provider';
import { gmailAccessToken } from './gmail.sender';

/** Gmail API with an OAuth refresh token (for developers). */
export const gmailProvider: ProviderDefinition = {
  provider: 'gmail', label: 'Gmail API (for developers)', category: 'email', multiAccount: true, accountKeyFrom: 'fromEmail',
  description: 'Send through Google using OAuth. Most people should use "Any email account" with the Gmail option instead.',
  credentialsSchema: z.object({ clientId: z.string().min(10), clientSecret: z.string().min(10), refreshToken: z.string().min(10) }),
  configSchema: senderConfig,
  fields: [
    { key: 'clientId', label: 'OAuth client ID', secret: true, required: true },
    { key: 'clientSecret', label: 'OAuth client secret', secret: true, required: true },
    { key: 'refreshToken', label: 'Refresh token', secret: true, required: true, hint: 'Scope: https://www.googleapis.com/auth/gmail.send' },
    ...senderFields,
  ],
  steps: [
    { text: 'Google Cloud console → create a project → enable the Gmail API.', url: 'https://console.cloud.google.com/apis/library/gmail.googleapis.com' },
    { text: 'Credentials → Create OAuth client ID (Web application) and add https://developers.google.com/oauthplayground as a redirect URI.' },
    { text: 'In OAuth Playground use your own client, authorize the gmail.send scope and exchange for a refresh token.', url: 'https://developers.google.com/oauthplayground' },
  ],
  requirements: ['Google Cloud OAuth client and refresh token with gmail.send scope'],
  docsUrl: 'https://developers.google.com/gmail/api/guides/sending',
  test: async (c) => { try { const t = await gmailAccessToken(c); const r = await httpJson('https://gmail.googleapis.com/gmail/v1/users/me/profile', { headers: { Authorization: `Bearer ${t}` } }); return r.ok ? { ok: true, message: `Authorized as ${r.data.emailAddress}` } : { ok: false, message: `Gmail: ${r.data?.error?.message ?? r.status}` }; } catch (e) { return { ok: false, message: (e as Error).message }; } },
};
