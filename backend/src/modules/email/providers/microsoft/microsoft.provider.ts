import { z } from 'zod';
import type { ProviderDefinition } from '../../../integrations/provider-registry';
import { senderConfig, senderFields } from '../shared/email-provider';
import { microsoftAccessToken } from './microsoft.sender';

/** App permissions inside a Microsoft access token. */
const rolesOf = (token: string): string[] => {
  try { return (JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as { roles?: string[] }).roles ?? []; } catch { return []; }
};

/** Microsoft 365 through Microsoft Graph: does not depend on password sign-in, which Microsoft is switching off. */
export const microsoftProvider: ProviderDefinition = {
  provider: 'microsoft', label: 'Microsoft 365 / Outlook for business', category: 'email', multiAccount: true, accountKeyFrom: 'fromEmail',
  description: 'Send from a Microsoft 365 work mailbox without a password. Needs a Microsoft 365 admin once. Personal outlook.com and hotmail.com addresses are not possible.',
  credentialsSchema: z.object({
    tenantId: z.string().trim().regex(/^[a-zA-Z0-9.-]{3,100}$/, 'Copy the Directory (tenant) ID from the app overview'),
    clientId: z.string().trim().min(10), clientSecret: z.string().trim().min(10),
  }),
  configSchema: senderConfig,
  fields: [
    senderFields[0]!,
    { key: 'tenantId', label: 'Directory (tenant) ID', secret: true, required: true },
    { key: 'clientId', label: 'Application (client) ID', secret: true, required: true },
    { key: 'clientSecret', label: 'Client secret (the Value)', secret: true, required: true, hint: 'Copy the "Value", not the "Secret ID"' },
    ...senderFields.slice(1),
  ],
  steps: [
    { text: 'Sign in to Microsoft Entra as an admin → App registrations → New registration. Any name works.', url: 'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade' },
    { text: 'On the app overview, copy the Application (client) ID and the Directory (tenant) ID.' },
    { text: 'API permissions → Add → Microsoft Graph → Application permissions → Mail.Send. Then press "Grant admin consent".' },
    { text: 'Certificates & secrets → New client secret → copy its Value.' },
    { text: 'By default this app may send from every mailbox in your company. Your admin can limit it to one mailbox in Exchange.' },
  ],
  requirements: ['A Microsoft 365 business mailbox', 'A Microsoft Entra app with the Mail.Send application permission'],
  docsUrl: 'https://learn.microsoft.com/graph/api/user-sendmail',
  test: async (c) => {
    try {
      const token = await microsoftAccessToken(c);
      return rolesOf(token).includes('Mail.Send')
        ? { ok: true, message: 'Microsoft accepted the app and it may send email. Send a test to yourself to check the mailbox.' }
        : { ok: false, message: 'The app works but may not send email yet. Add the Mail.Send application permission and press "Grant admin consent". It can take a few minutes.' };
    } catch (e) { return { ok: false, message: (e as Error).message }; }
  },
};
