import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, uniq } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { MessageModel } from '../src/modules/conversations/message.model';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { SuppressionModel } from '../src/modules/suppressions/suppression.model';
import { dispatchCampaign, finalizeRunningCampaigns, quietHoursDelay } from '../src/modules/campaigns/campaigns.service';
import { unsubscribeToken, verifyUnsubscribeToken } from '../src/modules/email/sending/email.service';
import { normalizeSes, verifySns, type SnsMessage, snsStringToSign } from '../src/modules/email/tracking/email.webhooks';

const realFetch = globalThis.fetch;
const resendCalls: { url: string; body?: Record<string, unknown> }[] = [];
let resendFail: number | null = null;
/** Answer the next N sends with 429 "slow down" (Retry-After: 1 s). */
let resendRateLimited = 0;

/** Test double for the Resend HTTP API only. */
const mockResend = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (!url.startsWith('https://api.resend.com')) return realFetch(input, init);
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (url.endsWith('/domains')) return json(200, { data: [{ id: 'd1', name: 'test.dev', status: 'verified' }] });
  if (url.endsWith('/emails')) {
    resendCalls.push({ url, body: JSON.parse(String(init?.body)) });
    if (resendRateLimited > 0) { resendRateLimited--; return new Response(JSON.stringify({ name: 'rate_limit_exceeded', message: 'Too many requests' }), { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '1' } }); }
    if (resendFail) return json(resendFail, { message: 'Invalid `from` field' });
    return json(200, { id: crypto.randomUUID() });
  }
  return json(404, { message: 'unexpected' });
});

const waitFor = async (fn: () => Promise<boolean>, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error('timeout');
};

const WH_SECRET = `whsec_${Buffer.from('resend-webhook-secret-test').toString('base64')}`;
const svixHeaders = (body: string) => {
  const id = `msg_${uniq()}`;
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto.createHmac('sha256', Buffer.from(WH_SECRET.slice(6), 'base64')).update(`${id}.${ts}.${body}`).digest('base64');
  return { 'svix-id': id, 'svix-timestamp': ts, 'svix-signature': `v1,${sig}` };
};

let spy: ReturnType<typeof mockResend>;
beforeAll(async () => { spy = mockResend(); await registerAllJobs(); startWorkers(['email', 'campaigns']); });
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });

const setup = async () => {
  const org = await registerOrg();
  const connect = await request(app).put('/api/v1/integrations/resend').set(auth(org.token)).send({ credentials: { apiKey: 're_test_key_123456', webhookSecret: WH_SECRET }, config: { fromEmail: 'hello@test.dev', fromName: 'Test Co' } });
  const mk = async (email: string, consent: 'opted_in' | 'unknown' | 'opted_out' = 'opted_in') => {
    const r = await request(app).post('/api/v1/customers').set(auth(org.token)).send({ fullName: `Cust ${email}`, email, consent: { email: { status: consent } } });
    if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    return r.body.data._id as string;
  };
  return { ...org, connect, mk };
};

describe('email', () => {
  it('connects Resend with a live test, hides secrets and sends a one-to-one email without newsletter headers', async () => {
    const { token, connect, mk } = await setup();
    expect(connect.status).toBe(200);
    expect(connect.body.data.test.ok).toBe(true);
    expect(JSON.stringify(connect.body)).not.toContain('re_test_key_123456');
    const accounts = await request(app).get('/api/v1/email/accounts').set(auth(token));
    expect(accounts.body.data[0].webhookUrl).toMatch(/\/api\/v1\/webhooks\/email\/resend\/[a-f0-9]{24}$/);

    const cid = await mk(`a${uniq()}@x.dev`, 'unknown');
    const sent = await request(app).post('/api/v1/email/send').set(auth(token)).send({ customerId: cid, subject: 'Hi {{customer.fullName}}', html: '<p>Hello</p>' });
    expect(sent.status).toBe(201);
    await waitFor(async () => (await MessageModel.findById(sent.body.data._id))?.status === 'sent');
    const call = resendCalls.at(-1)!;
    expect(call.body!.subject).toMatch(/^Hi Cust a/);
    // A one-to-one email must not look like a newsletter (Gmail would file it under Promotions), and must not join an old same-subject conversation.
    const h = call.body!.headers as Record<string, string>;
    expect(h['List-Unsubscribe']).toBeUndefined();
    expect(h['X-Entity-Ref-ID']).toBe(sent.body.data._id);
    expect(h['In-Reply-To']).toBeUndefined();

    // Marketing email keeps one-click unsubscribe (required by Gmail/Yahoo for bulk senders).
    const promo = await request(app).post('/api/v1/email/send').set(auth(token)).send({ customerId: await mk(`p${uniq()}@x.dev`), subject: 'Sale', html: '<p>Deals</p>', purpose: 'marketing' });
    expect(promo.status).toBe(201);
    await waitFor(async () => (await MessageModel.findById(promo.body.data._id))?.status === 'sent');
    const ph = resendCalls.at(-1)!.body!.headers as Record<string, string>;
    expect(ph['List-Unsubscribe']).toMatch(/public\/unsubscribe\?token=/);
    expect(ph['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(call.body!.from).toBe('"Test Co" <hello@test.dev>');
  });

  it('blocks marketing email without opt-in and to suppressed addresses', async () => {
    const { token, mk } = await setup();
    const noConsent = await mk(`b${uniq()}@x.dev`, 'unknown');
    const r1 = await request(app).post('/api/v1/email/send').set(auth(token)).send({ customerId: noConsent, subject: 'Sale', html: '<p>50% off</p>', purpose: 'marketing' });
    expect(r1.status).toBe(422);
    const addr = `c${uniq()}@x.dev`;
    const sup = await mk(addr);
    await request(app).post('/api/v1/suppressions').set(auth(token)).send({ channel: 'email', value: addr.toUpperCase() }).expect(201);
    const r2 = await request(app).post('/api/v1/email/send').set(auth(token)).send({ customerId: sup, subject: 'Hi', html: '<p>x</p>' });
    expect(r2.status).toBe(422);
    expect(r2.body.error.details.code).toBe('SUPPRESSED');
  });

  it('marks permanent provider errors as failed without retrying', async () => {
    const { token, mk } = await setup();
    const cid = await mk(`d${uniq()}@x.dev`);
    resendFail = 422;
    const before = resendCalls.length;
    const sent = await request(app).post('/api/v1/email/send').set(auth(token)).send({ customerId: cid, subject: 'Hi', html: '<p>x</p>' });
    await waitFor(async () => (await MessageModel.findById(sent.body.data._id))?.status === 'failed');
    resendFail = null;
    expect(resendCalls.length - before).toBe(1);
  });

  it('waits out a 429 "slow down" from the provider instead of failing the email', async () => {
    const { token, mk } = await setup();
    const cid = await mk(`rl${uniq()}@x.dev`);
    resendRateLimited = 2;
    const before = resendCalls.length;
    const sent = await request(app).post('/api/v1/email/send').set(auth(token)).send({ customerId: cid, subject: 'Hi', html: '<p>x</p>' });
    await waitFor(async () => (await MessageModel.findById(sent.body.data._id))?.status === 'sent', 25000);
    expect(resendCalls.length - before).toBe(3);
  }, 30000);

  it('unsubscribe link requires confirmation (POST) and opts the customer out', async () => {
    const { user, mk } = await setup();
    const cid = await mk(`e${uniq()}@x.dev`);
    const token = unsubscribeToken(user.organizationId, cid);
    expect(verifyUnsubscribeToken(token)).toEqual({ orgId: user.organizationId, customerId: cid });
    expect(verifyUnsubscribeToken(token.slice(0, -2) + 'xx')).toBeNull();
    const get = await request(app).get(`/api/v1/public/unsubscribe?token=${token}`);
    expect(get.status).toBe(200);
    expect((await CustomerModel.findById(cid).lean())!.consent?.email?.status).toBe('opted_in');
    await request(app).post(`/api/v1/public/unsubscribe?token=${token}`).expect(200);
    expect((await CustomerModel.findById(cid).lean())!.consent?.email?.status).toBe('opted_out');
    await request(app).post('/api/v1/public/unsubscribe?token=bogus.sig').expect(400);
  });

  it('verifies Resend webhook signatures; delivery and hard bounces update status and suppress', async () => {
    const { token, mk, connect } = await setup();
    const integrationId = connect.body.data.integration.id;
    const addr = `f${uniq()}@x.dev`;
    const cid = await mk(addr);
    const sent = await request(app).post('/api/v1/email/send').set(auth(token)).send({ customerId: cid, subject: 'Hi', html: '<p>x</p>' });
    await waitFor(async () => (await MessageModel.findById(sent.body.data._id))?.status === 'sent');
    const msg = await MessageModel.findById(sent.body.data._id).lean();
    const emailId = msg!.providerMessageId!.replace('resend:', '');

    const bad = JSON.stringify({ type: 'email.delivered', data: { email_id: emailId } });
    await request(app).post(`/api/v1/webhooks/email/resend/${integrationId}`).set('content-type', 'application/json').set({ 'svix-id': 'x', 'svix-timestamp': String(Math.floor(Date.now() / 1000)), 'svix-signature': 'v1,AAAA' }).send(bad).expect(401);

    const delivered = JSON.stringify({ type: 'email.delivered', created_at: new Date().toISOString(), data: { email_id: emailId, to: [addr] } });
    await request(app).post(`/api/v1/webhooks/email/resend/${integrationId}`).set('content-type', 'application/json').set(svixHeaders(delivered)).send(delivered).expect(200);
    await waitFor(async () => (await MessageModel.findById(msg!._id))?.status === 'delivered');

    const bounced = JSON.stringify({ type: 'email.bounced', created_at: new Date().toISOString(), data: { email_id: emailId, to: [addr], bounce: { type: 'Permanent', message: 'mailbox does not exist' } } });
    await request(app).post(`/api/v1/webhooks/email/resend/${integrationId}`).set('content-type', 'application/json').set(svixHeaders(bounced)).send(bounced).expect(200);
    await waitFor(async () => !!(await SuppressionModel.exists({ value: addr, reason: 'hard_bounce' })));
  });

  it('verifies SNS signatures and normalizes SES events', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const m: SnsMessage = { Type: 'Notification', MessageId: 'm1', TopicArn: 'arn:aws:sns:us-east-1:1:ses', Message: JSON.stringify({ notificationType: 'Bounce', mail: { messageId: 'abc' }, bounce: { bounceType: 'Permanent', bouncedRecipients: [{ emailAddress: 'z@x.dev' }] } }), Timestamp: new Date().toISOString(), SignatureVersion: '2', SigningCertURL: 'https://sns.us-east-1.amazonaws.com/cert.pem', Signature: '' };
    m.Signature = crypto.createSign('RSA-SHA256').update(snsStringToSign(m)).sign(privateKey, 'base64');
    const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    expect(await verifySns(m, async () => pem)).toBe(true);
    expect(await verifySns({ ...m, Message: '{}' }, async () => pem)).toBe(false);
    expect(normalizeSes(JSON.parse(m.Message))).toEqual([expect.objectContaining({ providerMessageId: 'ses:abc', kind: 'bounced', email: 'z@x.dev' })]);
  });
});

describe('campaigns', () => {
  it('computes quiet-hour deferrals across midnight', () => {
    const at = (h: number) => new Date(Date.UTC(2026, 0, 1, h, 0));
    expect(quietHoursDelay(at(22), 'UTC', 21, 8)).toBe(10 * 3600_000);
    expect(quietHoursDelay(at(3), 'UTC', 21, 8)).toBe(5 * 3600_000);
    expect(quietHoursDelay(at(12), 'UTC', 21, 8)).toBe(0);
  });

  it('requires approval, then dispatches idempotently only to eligible customers and completes', async () => {
    const { token, mk } = await setup();
    const tag = `t${uniq()}`;
    const ids = [await mk(`g1${uniq()}@x.dev`), await mk(`g2${uniq()}@x.dev`), await mk(`g3${uniq()}@x.dev`, 'unknown'), await mk(`g4${uniq()}@x.dev`, 'opted_out')];
    await CustomerModel.updateMany({ _id: { $in: ids } }, { $addToSet: { tags: tag } });

    const est = await request(app).post('/api/v1/campaigns/estimate').set(auth(token)).send({ channel: 'email', audience: { type: 'rules', rules: { match: 'all', conditions: [{ field: 'tags', operator: 'in', value: [tag] }] } } });
    expect(est.body.data).toEqual({ total: 4, reachable: 3, optedIn: 2, badEmail: 0, riskyEmail: 0 });

    const c = await request(app).post('/api/v1/campaigns').set(auth(token)).send({
      name: 'Spring sale', channel: 'email', respectQuietHours: false, throttlePerMinute: 1000,
      audience: { type: 'rules', rules: { match: 'all', conditions: [{ field: 'tags', operator: 'in', value: [tag] }] } },
      content: { email: { subject: 'Sale for {{customer.fullName}}', html: '<p>20% off</p>' } },
    });
    expect(c.status).toBe(201);
    const id = c.body.data._id;
    // Bulk email needs no approval by default; this organization turned it on.
    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { approvals: { bulkEmail: true } } }).expect(200);
    const launch = await request(app).post(`/api/v1/campaigns/${id}/launch`).set(auth(token)).send({});
    expect(launch.body.data.approvalRequired).toBe(true);
    expect(launch.body.data.campaign.status).toBe('pending_approval');
    // Editing locked while pending
    await request(app).patch(`/api/v1/campaigns/${id}`).set(auth(token)).send({ name: 'x' }).expect(409);

    const approvals = await request(app).get('/api/v1/approvals?status=pending').set(auth(token));
    const approval = approvals.body.data.find((a: { resourceId: string }) => a.resourceId === id);
    expect(approval.snapshot.estimate.reachable).toBe(3);
    // Sole approver may approve their own request.
    await request(app).post(`/api/v1/approvals/${approval._id}/decision`).set(auth(token)).send({ status: 'approved', note: 'ok' }).expect(200);
    await request(app).post(`/api/v1/approvals/${approval._id}/decision`).set(auth(token)).send({ status: 'rejected' }).expect(409);

    await waitFor(async () => (await MessageModel.countDocuments({ campaignId: id, status: { $in: ['sent', 'blocked'] } })) === 3);
    const msgs = await MessageModel.find({ campaignId: id }).lean();
    expect(msgs.filter((m) => m.status === 'sent')).toHaveLength(2);
    expect(msgs.find((m) => m.status === 'blocked')?.error?.code).toBe('NO_CONSENT');
    // Unsubscribe footer appended for marketing
    const last = resendCalls.at(-1)!;
    expect(String(last.body!.html)).toContain('Unsubscribe');

    await finalizeRunningCampaigns();
    const done = await request(app).get(`/api/v1/campaigns/${id}`).set(auth(token));
    expect(done.body.data.status).toBe('completed');
    expect(done.body.data.stats).toMatchObject({ targeted: 3, sent: 2, blocked: 1, failed: 0 });

    // Re-running dispatch for a completed campaign is a no-op (idempotent keys + status guard).
    expect(await dispatchCampaign({ organizationId: done.body.data.organizationId, campaignId: id })).toEqual({ skipped: 'completed' });
    expect(await MessageModel.countDocuments({ campaignId: id })).toBe(3);

    const recipients = await request(app).get(`/api/v1/campaigns/${id}/recipients?status=sent`).set(auth(token));
    expect(recipients.body.meta.total).toBe(2);
  });

  it('sends straight away by default: no approval needed', async () => {
    const { token, mk } = await setup();
    const cid = await mk(`d${uniq()}@x.dev`);
    const c = await request(app).post('/api/v1/campaigns').set(auth(token)).send({ name: 'Direct', channel: 'email', audience: { type: 'customers', customerIds: [cid] }, content: { email: { subject: 's', html: '<p>b</p>' } } });
    const launch = await request(app).post(`/api/v1/campaigns/${c.body.data._id}/launch`).set(auth(token)).send({}).expect(200);
    expect(launch.body.data.approvalRequired).toBe(false);
    expect(launch.body.data.campaign.status).not.toBe('pending_approval');
    expect((await request(app).get('/api/v1/approvals?status=pending').set(auth(token))).body.data).toHaveLength(0);
  });

  it('rejected campaigns return to an editable state; viewers cannot launch', async () => {
    const { token, mk } = await setup();
    const cid = await mk(`h${uniq()}@x.dev`);
    const c = await request(app).post('/api/v1/campaigns').set(auth(token)).send({ name: 'R', channel: 'email', audience: { type: 'customers', customerIds: [cid] }, content: { email: { subject: 's', html: '<p>b</p>' } } });
    const id = c.body.data._id;
    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { approvals: { bulkEmail: true } } }).expect(200);
    await request(app).post(`/api/v1/campaigns/${id}/launch`).set(auth(token)).send({}).expect(200);
    const a = (await request(app).get('/api/v1/approvals?status=pending').set(auth(token))).body.data[0];
    await request(app).post(`/api/v1/approvals/${a._id}/decision`).set(auth(token)).send({ status: 'rejected', note: 'tone' }).expect(200);
    const after = await request(app).get(`/api/v1/campaigns/${id}`).set(auth(token));
    expect(after.body.data.status).toBe('rejected');
    await request(app).patch(`/api/v1/campaigns/${id}`).set(auth(token)).send({ name: 'R2' }).expect(200);
    expect(await MessageModel.countDocuments({ campaignId: id })).toBe(0);
  });
});
