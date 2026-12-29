import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { env } from '../src/config/env';
import { encryptJson } from '../src/common/utils/crypto';
import { checkEncryptionKey, useThisKey, withSameKey } from '../src/modules/integrations/key-guard';
import { registerAllJobs } from '../src/jobs';
import { bus } from '../src/events/bus';
import { getQueue, QUEUES } from '../src/queue/queues';
import { UserModel } from '../src/modules/users/user.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { IntegrationModel } from '../src/modules/integrations/integration.model';
import { pollMailbox } from '../src/modules/email/receiving/email-inbound';

beforeAll(async () => { await registerAllJobs(); });

const setup = async () => {
  const org = await registerOrg();
  const me = (await request(app).get('/api/v1/auth/me').set(auth(org.token)).expect(200)).body.data;
  const orgId = String((await UserModel.findOne({ email: (me.user ?? me).email }).lean())!.organizationId);
  return { ...org, orgId };
};
const fail = async (organizationId: string, queue: string, jobName: string) => {
  bus.emit('job.dead_lettered', { organizationId, queue, jobName, failedJobId: crypto.randomUUID(), error: 'boom' });
  await new Promise((r) => setTimeout(r, 300));
};
const alerts = (orgId: string) => NotificationModel.find({ organizationId: orgId, title: /^Background job failed/ }).lean();
const emails = async (orgId: string) => (await getQueue(QUEUES.notifications).getJobs(['waiting', 'delayed', 'prioritized'])).filter((j) => j.data.organizationId === orgId && /^Background job failed/.test(j.data.subject));

describe('failure alerts', () => {
  it('a failed alert email raises no new alert, and a job failing again and again raises one', async () => {
    const { orgId } = await setup();
    await fail(orgId, 'notifications', 'email');
    expect(await alerts(orgId)).toHaveLength(0);
    expect(await emails(orgId)).toHaveLength(0);
    for (let i = 0; i < 3; i++) await fail(orgId, 'inbox', 'mailbox-poll');
    await vi.waitFor(async () => { expect(await alerts(orgId)).toHaveLength(1); expect(await emails(orgId)).toHaveLength(1); }, { timeout: 5000 });
    await fail(orgId, 'whatsapp', 'send'); // a different problem still gets its own alert
    await vi.waitFor(async () => expect(await alerts(orgId)).toHaveLength(2), { timeout: 5000 });
  });

  it('a password saved with another ENCRYPTION_KEY: checking mail says so once, and it can be entered again', async () => {
    const { orgId, token } = await setup();
    await useThisKey(); // this server has the right key; only this one password was saved with another
    // Encrypted with a different key, exactly what happens after ENCRYPTION_KEY changes.
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', crypto.randomBytes(32), iv);
    const data = Buffer.concat([c.update('{"username":"a","password":"b"}'), c.final()]);
    const credentials = [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
    const config = { address: 'help@shop.dev', imapHost: '127.0.0.1', imapPort: 1, imapSecure: false, smtpHost: '127.0.0.1', smtpPort: 1, smtpSecure: false };
    await IntegrationModel.create({ organizationId: orgId, provider: 'mailbox', accountKey: 'help@shop.dev', status: 'connected', credentials, config });

    for (let i = 0; i < 2; i++) expect(await pollMailbox(orgId, 'help@shop.dev')).toMatchObject({ error: expect.stringMatching(/ENCRYPTION_KEY/) });
    expect(await NotificationModel.countDocuments({ organizationId: orgId, title: 'Receiving emails stopped' })).toBe(1);
    expect((await IntegrationModel.findOne({ organizationId: orgId }).lean())!.status).toBe('connected'); // another server may hold the right key
    const shown = (await request(app).get('/api/v1/integrations').set(auth(token)).expect(200)).body.data[0];
    expect(shown.status).toBe('error');
    expect(shown.lastError).toMatch(/enter it again/);

    // Entering it again is accepted (the test server is not reachable here, but the new password is stored).
    const again = await request(app).put('/api/v1/integrations/mailbox').set(auth(token)).send({ accountKey: 'help@shop.dev', credentials: { username: 'help@shop.dev', password: 'new-pass' }, config });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect((await request(app).get('/api/v1/integrations').set(auth(token))).body.data[0].lastError).not.toMatch(/ENCRYPTION_KEY/);
  });
});

describe('servers sharing one database with different keys', () => {
  const KEY = env.ENCRYPTION_KEY;
  afterEach(async () => { env.ENCRYPTION_KEY = KEY; await useThisKey(); });

  it('the one with the other key raises no alarm and saves nothing', async () => {
    const { orgId, token } = await setup();
    const config = { address: 'help@two.dev', imapHost: '127.0.0.1', imapPort: 1, imapSecure: false, smtpHost: '127.0.0.1', smtpPort: 1, smtpSecure: false };
    const body = { accountKey: 'help@two.dev', credentials: { username: 'help@two.dev', password: 'pass' }, config };
    await useThisKey();
    // Same database, but the record says another key is in use.
    env.ENCRYPTION_KEY = 'ab'.repeat(32);
    expect(await checkEncryptionKey()).toBe(false);
    const r = await request(app).put('/api/v1/integrations/mailbox').set(auth(token)).send(body).expect(409);
    expect(r.body.error).toMatchObject({ code: 'DIFFERENT_ENCRYPTION_KEY', message: expect.stringMatching(/do not enter it again/) });
    expect(await IntegrationModel.countDocuments({ organizationId: orgId })).toBe(0);

    await IntegrationModel.create({ organizationId: orgId, provider: 'mailbox', accountKey: 'help@two.dev', status: 'connected', credentials: 'a.b.c', config });
    expect(await pollMailbox(orgId, 'help@two.dev')).toMatchObject({ skipped: expect.any(String) });
    expect(await withSameKey(async () => ({ ran: true }))()).toMatchObject({ skipped: expect.any(String) });
    expect(await NotificationModel.countDocuments({ organizationId: orgId })).toBe(0);

    env.ENCRYPTION_KEY = KEY;
    expect(await checkEncryptionKey()).toBe(true);
    await request(app).put('/api/v1/integrations/mailbox').set(auth(token)).send(body).expect(200);
    expect(await withSameKey(async () => ({ ran: true }))()).toEqual({ ran: true });
  });

  it('without a record, the key that reads the saved connections is the right one', async () => {
    const { orgId } = await setup();
    const settings = mongoose.connection.collection('serversettings');
    await IntegrationModel.deleteMany({});
    await settings.deleteMany({});
    const add = (credentials: string, accountKey: string) => IntegrationModel.create({ organizationId: orgId, provider: 'smtp', accountKey, status: 'connected', credentials, config: {} });
    await add('a.b.c', '1'); await add('a.b.c', '2'); await add('a.b.c', '3'); await add(encryptJson({ password: 'x' }), '4');
    expect(await checkEncryptionKey()).toBe(false);
    expect(await settings.countDocuments()).toBe(0);
    await IntegrationModel.deleteMany({ accountKey: { $in: ['1', '2'] } });
    expect(await checkEncryptionKey()).toBe(true);
    expect(await settings.countDocuments()).toBe(1);
    await IntegrationModel.deleteMany({});
  });
});
