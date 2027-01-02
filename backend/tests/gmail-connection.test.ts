import { simpleParser } from 'mailparser';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SYSTEM_HEADERS } from '../src/common/mailer/system-mailer';
import { buildRaw } from '../src/modules/email/providers/shared/email-provider';
import { gmailProvider, gmailSend } from '../src/modules/email/providers/gmail';
import { processInboundEmail } from '../src/modules/email/receiving/email-inbound';
import { registerOrg, uniq } from './helpers';

const SEND = 'https://www.googleapis.com/auth/gmail.send';
let scope: string | undefined;
let profile = 403;
const denied = { error: { code: 403, message: 'Request had insufficient authentication scopes.', status: 'PERMISSION_DENIED', errors: [{ reason: 'insufficientPermissions' }] } };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
beforeAll(() => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('oauth2.googleapis.com')) return json(200, { access_token: 'at', expires_in: 3600, scope });
    if (url.endsWith('/profile')) return profile === 200 ? json(200, { emailAddress: 'me@gmail.com' }) : json(profile, profile === 403 ? denied : { error: { message: 'Gmail API has not been used in this project' } });
    if (url.endsWith('/messages/send')) return scope?.includes(SEND) ? json(200, { id: 'm1' }) : json(403, denied);
    throw new Error(`unexpected ${url}`);
  });
});
afterAll(() => { vi.restoreAllMocks(); });
const creds = () => ({ clientId: `id${uniq()}`, clientSecret: 'secret-secret', refreshToken: `rt${uniq()}` });
const mail = { from: 'me@gmail.com', to: 'you@x.test', subject: 'Hi', html: '<p>Hi</p>' };

describe('Gmail API connection', () => {
  it('accepts a token that may only send, as the setup steps ask for', async () => {
    scope = SEND; profile = 403;
    expect(await gmailProvider.test(creds(), {})).toMatchObject({ ok: true });
    expect(await gmailSend(creds(), {}, mail)).toEqual({ providerMessageId: 'm1' });
  });
  it('names the account when the token may also read it', async () => {
    scope = 'https://mail.google.com/'; profile = 200;
    expect(await gmailProvider.test(creds(), {})).toEqual({ ok: true, message: 'Authorized as me@gmail.com' });
  });
  it('says what to do when the token may not send, and still reports other problems', async () => {
    scope = 'openid https://www.googleapis.com/auth/gmail.readonly'; profile = 200;
    expect(await gmailProvider.test(creds(), {})).toMatchObject({ ok: false, message: expect.stringContaining('gmail.send') });
    await expect(gmailSend(creds(), {}, mail)).rejects.toMatchObject({ authError: true, retryable: false, message: expect.stringContaining('OAuth Playground') });
    scope = SEND; profile = 400;
    expect(await gmailProvider.test(creds(), {})).toMatchObject({ ok: false, message: expect.stringContaining('has not been used') });
  });
});

it('our own alerts in the Support inbox are not taken for a customer', async () => {
  const { user } = await registerOrg();
  const parsed = await simpleParser(await buildRaw({ from: 'alerts@our.test', to: 'support@shop.test', subject: 'Conversation needs a human', html: '<p>x</p>', text: 'x', headers: SYSTEM_HEADERS }));
  expect(await processInboundEmail(String(user.organizationId), 'support@shop.test', 'support@shop.test', parsed)).toEqual({ skipped: 'auto_submitted' });
});
