import crypto from 'node:crypto';
import type { Job } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, uniq } from './helpers';
import { runOnce } from '../src/queue/workers';
import { MessageModel } from '../src/modules/conversations/message.model';
import { ActivityModel } from '../src/modules/customers/activity.model';
import { CampaignModel } from '../src/modules/campaigns/campaign.model';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { RefreshTokenModel } from '../src/modules/auth/refresh-token.model';
import { UserModel } from '../src/modules/users/user.model';
import { WorkflowModel, WorkflowRunModel } from '../src/modules/automation/workflow.model';
import { processStep } from '../src/modules/automation/automation.engine';
import { finalizeRunningCampaigns, setCampaignState } from '../src/modules/campaigns/campaigns.service';
import { deliverEmail } from '../src/modules/email/sending/email.service';
import { deliverWhatsAppMessage } from '../src/modules/whatsapp/whatsapp.service';
import { mapRow } from '../src/modules/customer-import/import.processor';
import { IntegrationModel } from '../src/modules/integrations/integration.model';
import { encryptJson } from '../src/common/utils/crypto';

const realFetch = globalThis.fetch;
let sends = 0;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
beforeAll(() => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('https://api.resend.com')) { if (url.endsWith('/emails')) sends++; return json({ id: crypto.randomUUID(), data: [] }); }
    if (url.startsWith('https://graph.facebook.com')) { if (url.endsWith('/messages')) sends++; return json({ messages: [{ id: `wamid.${crypto.randomUUID()}` }] }); }
    return realFetch(input, init);
  });
});
afterAll(() => { vi.restoreAllMocks(); });
beforeEach(() => { sends = 0; });

const setup = async (channel: 'email' | 'whatsapp') => {
  const org = await registerOrg();
  const orgId = String(org.user.organizationId);
  if (channel === 'email') await IntegrationModel.create({ organizationId: orgId, provider: 'resend', accountKey: 'hello@shop.test', status: 'connected', credentials: encryptJson({ apiKey: 're_x' }), config: { fromEmail: 'hello@shop.test' } });
  else await IntegrationModel.create({ organizationId: orgId, provider: 'whatsapp', accountKey: 'default', status: 'connected', credentials: encryptJson({ accessToken: 't' }), config: { phoneNumberId: uniq(), wabaId: uniq() } });
  const c = await CustomerModel.create({ organizationId: orgId, fullName: 'Ria', email: `ria${uniq()}@x.test`, phone: '+9779800000001', lastInboundAt: new Date() });
  const queued = (extra: Record<string, unknown> = {}) => MessageModel.create({
    organizationId: orgId, conversationId: c._id, customerId: c._id, channel, direction: 'outbound', type: channel === 'email' ? 'email' : 'text', subject: 's', body: '<p>b</p>', status: 'queued', source: 'agent',
    ...(channel === 'email' ? { interactive: { provider: 'resend', accountKey: 'hello@shop.test', purpose: 'service' } } : {}), ...extra,
  });
  const run = (id: unknown) => {
    const job = { data: { organizationId: orgId, messageId: String(id) }, attemptsMade: 4, opts: { attempts: 5 }, updateData: async () => undefined } as unknown as Job<never>;
    return channel === 'email' ? deliverEmail(job) : deliverWhatsAppMessage(job);
  };
  return { ...org, orgId, customer: c, queued, run };
};

describe('a message is sent once', () => {
  it('joins a run that is still busy instead of starting a second one', async () => {
    let starts = 0;
    const start = async () => { starts++; await new Promise((r) => setTimeout(r, 50)); return starts; };
    expect(await Promise.all([runOnce('q/1', start), runOnce('q/1', start)])).toEqual([1, 1]);
    expect(await runOnce('q/1', start)).toBe(2); // finished: a later run is a new one
  });

  it.each(['email', 'whatsapp'] as const)('%s: a database problem after sending does not send again or mark it failed', async (channel) => {
    const { queued, run } = await setup(channel);
    const m = await queued();
    const save = vi.spyOn(MessageModel.prototype, 'save').mockRejectedValueOnce(new Error('connection lost'));
    const activity = vi.spyOn(ActivityModel, 'create').mockRejectedValueOnce(new Error('connection lost') as never);
    await run(m._id);
    save.mockRestore(); activity.mockRestore();
    await run(m._id);
    expect(sends).toBe(1);
    expect((await MessageModel.findById(m._id).lean())!.status).toBe('sent');
  });

  it.each(['email', 'whatsapp'] as const)('%s: nothing goes out for a cancelled or deleted campaign', async (channel) => {
    const { orgId, queued, run } = await setup(channel);
    const camp = await CampaignModel.create({ organizationId: orgId, name: 'C', channel, status: 'cancelled', audience: { type: 'all' } });
    const [a, b] = [await queued({ campaignId: camp._id }), await queued({ campaignId: crypto.randomBytes(12).toString('hex') })];
    await run(a._id); await run(b._id);
    expect(sends).toBe(0);
    expect(await MessageModel.countDocuments({ _id: { $in: [a._id, b._id] }, status: 'cancelled' })).toBe(2);
  });
});

it('a campaign resumed after an automatic pause goes on, and pauses again only for new failures', async () => {
  const { orgId, customer } = await setup('email');
  const camp = await CampaignModel.create({ organizationId: orgId, name: 'B', channel: 'email', status: 'running', audience: { type: 'all' }, content: { email: { subject: 's', html: 'b' } } });
  const base = { organizationId: orgId, conversationId: camp._id, customerId: customer._id, channel: 'email', direction: 'outbound', type: 'email', campaignId: camp._id, source: 'campaign' } as const;
  const add = (n: number, extra: Record<string, unknown>) => MessageModel.insertMany(Array.from({ length: n }, () => ({ ...base, ...extra })));
  const bad = { status: 'failed', error: { code: 'BOUNCED', message: 'x' } };
  const status = async () => (await CampaignModel.findById(camp._id).lean())!.status;
  await add(100, { status: 'sent' }); await add(10, bad); await add(1, { status: 'queued' });
  await finalizeRunningCampaigns();
  expect(await status()).toBe('paused');
  await setCampaignState(orgId, String(camp._id), 'resume');
  await CampaignModel.updateOne({ _id: camp._id }, { status: 'running' });
  await finalizeRunningCampaigns();
  expect(await status()).toBe('running');
  await add(100, { status: 'sent' }); await add(10, bad);
  await finalizeRunningCampaigns();
  expect(await status()).toBe('paused');
});

it('an automation left locked by a stopped server waits for the lock instead of giving up', async () => {
  const { orgId } = await setup('email');
  const wf = await WorkflowModel.create({ organizationId: orgId, name: 'W', status: 'active', triggerType: 'manual', publishedVersion: 1, versions: [], hookKey: uniq(), hookSecret: 'x', draft: { trigger: { type: 'manual', config: {} }, steps: [] } });
  const lockedUntil = new Date(Date.now() + 100_000);
  const run = await WorkflowRunModel.create({ organizationId: orgId, workflowId: wf._id, version: 1, definition: { steps: [] }, idempotencyKey: uniq(), status: 'running', currentStepId: 'a', lockedUntil, trigger: { type: 'manual', eventKey: 'k' } });
  const moveToDelayed = vi.fn(async () => undefined);
  const job = { name: 'step', data: { organizationId: orgId, runId: String(run._id), stepId: 'a' }, attemptsMade: 2, opts: { attempts: 3 }, updateData: async () => undefined, moveToDelayed } as unknown as Job<never>;
  await expect(processStep(job, 'tok')).rejects.toMatchObject({ name: 'DelayedError' });
  expect(moveToDelayed).toHaveBeenCalledWith(lockedUntil.getTime() + 1000, 'tok');
});

it('import: a row without a name is marked, so it cannot replace a saved name', async () => {
  const row = (raw: Record<string, string>) => mapRow(raw, { N: 'fullName', E: 'email' }, {});
  expect(row({ N: '', E: 'a@b.dev' })).toMatchObject({ noName: true, doc: { fullName: 'a@b.dev' } });
  expect(row({ N: 'Asha', E: 'a@b.dev' }).noName).toBe(false);
});

it('a session token replaced just before "sign out everywhere" cannot open a new session', async () => {
  const org = await registerOrg();
  const cookie = org.cookie;
  expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(200);
  const id = String(org.user.id ?? org.user._id);
  await UserModel.updateOne({ _id: id }, { sessionsRevokedAt: new Date() });
  await RefreshTokenModel.updateMany({ userId: id, revokedAt: null }, { revokedAt: new Date() });
  expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(401);
});
