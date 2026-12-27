import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Job } from 'bullmq';
import { app, registerOrg, auth, uniq } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { getQueue, QUEUES } from '../src/queue/queues';
import { WorkflowRunModel, type RunStatus } from '../src/modules/automation/workflow.model';
import { processScheduleTick, processTrigger } from '../src/modules/automation/automation.engine';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { TaskModel } from '../src/modules/crm/task.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { ApprovalModel } from '../src/modules/approvals/approval.model';
import { bus } from '../src/events/bus';

const realFetch = globalThis.fetch;
const N8N = 'https://93.184.215.14/webhook';
const hookCalls: { url: string; method: string; headers: Record<string, string>; body: any }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
let hookResponses: number[] = [];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Test doubles for the n8n endpoint and the OpenAI API only. */
const mockProviders = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith('https://93.184.215.14')) {
    const method = init?.method ?? 'GET';
    if (method === 'HEAD') return new Response(null, { status: 404 });
    hookCalls.push({ url, method, headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body ?? 'null')) });
    const status = hookResponses.shift() ?? 200;
    return json(status, status < 400 ? { received: true, leadScore: 42 } : { message: 'nope' });
  }
  if (url.startsWith('https://api.openai.com/v1')) {
    if (url.endsWith('/models')) return json(200, { data: [{ id: 'gpt-4o-mini' }] });
    const body = JSON.parse(String(init?.body));
    const user = String(body.messages.at(-1).content);
    const content = { label: /refund|terrible/i.test(user) ? 'complaint' : 'question', confidence: 0.91 };
    return json(200, { model: 'gpt-4o-mini', choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 50, completion_tokens: 5 } });
  }
  return realFetch(input, init);
});

const waitFor = async (fn: () => Promise<boolean>, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error('timeout');
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const claims = (token: string) => JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as { sub: string; org: string };

let spy: ReturnType<typeof mockProviders>;
beforeAll(async () => { spy = mockProviders(); await registerAllJobs(); startWorkers(['workflows', 'notifications']); });
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });

const W = '/api/v1/automation/workflows';
const createWf = async (token: string, name: string, definition: unknown, opts: { settings?: unknown; publish?: boolean; activate?: boolean } = {}) => {
  const c = await request(app).post(W).set(auth(token)).send({ name, definition, settings: opts.settings });
  expect(c.status).toBe(201);
  const id = c.body.data._id as string;
  if (opts.publish !== false) {
    const p = await request(app).post(`${W}/${id}/publish`).set(auth(token)).send({});
    expect(p.status, JSON.stringify(p.body)).toBe(200);
  }
  if (opts.activate !== false && opts.publish !== false) expect((await request(app).post(`${W}/${id}/activate`).set(auth(token))).status).toBe(200);
  return id;
};
const newCustomer = async (token: string, body: Record<string, unknown>) => {
  const r = await request(app).post('/api/v1/customers').set(auth(token)).send({ phone: `+97798${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, ...body });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.data._id as string;
};
const runOf = async (workflowId: string, status?: RunStatus) => WorkflowRunModel.findOne({ workflowId, ...(status ? { status } : {}) }).sort({ createdAt: -1 }).lean();
const waitStatus = async (runId: string, status: string) => { await waitFor(async () => (await WorkflowRunModel.findById(runId).lean())?.status === status); return (await WorkflowRunModel.findById(runId).lean())!; };
const manual = (wfSteps: unknown[]) => ({ trigger: { type: 'manual', config: {} }, steps: wfSteps });

describe('automation engine', () => {
  it('validates definitions on publish and keeps published versions separate from the draft', async () => {
    const { token } = await registerOrg();
    const loop = await createWf(token, 'Loop', manual([
      { id: 'a', type: 'add_tag', config: { tags: ['x'] }, next: 'b' },
      { id: 'b', type: 'add_tag', config: { tags: ['y'] }, next: 'a' },
    ]), { publish: false });
    let p = await request(app).post(`${W}/${loop}/publish`).set(auth(token)).send({});
    expect(p.status).toBe(422);
    expect(p.body.error.details.errors.join(' ')).toMatch(/Loop detected: a → b → a/);

    const bad = await createWf(token, 'Bad', { trigger: { type: 'customers.imported', config: { mode: 'per_customer' } }, steps: [
      { id: 'mail', type: 'send_email', config: { subject: 'Hi', html: '<p>Hi</p>' }, next: 'ghost' },
    ] }, { publish: false });
    p = await request(app).post(`${W}/${bad}/publish`).set(auth(token)).send({});
    expect(p.status).toBe(422);
    const errs = p.body.error.details.errors.join(' ');
    expect(errs).toMatch(/unknown step "ghost"/);
    expect(errs).toMatch(/imported customers are never messaged automatically/);
    expect((await request(app).get(`${W}/${bad}`).set(auth(token))).body.data.issues.length).toBeGreaterThan(0);
    expect((await request(app).post(`${W}/${bad}/activate`).set(auth(token))).status).toBe(409);

    const id = await createWf(token, 'Versions', manual([{ id: 'tag', type: 'add_tag', config: { tags: ['v1'] } }]), { activate: false });
    await request(app).patch(`${W}/${id}`).set(auth(token)).send({ definition: manual([{ id: 'tag', type: 'add_tag', config: { tags: ['v2'] } }]) }).expect(200);
    let g = (await request(app).get(`${W}/${id}`).set(auth(token))).body.data;
    expect(g.hasUnpublishedChanges).toBe(true);
    expect(g.published.definition.steps[0].config.tags).toEqual(['v1']);
    await request(app).post(`${W}/${id}/publish`).set(auth(token)).send({ note: 'second' }).expect(200);
    const versions = (await request(app).get(`${W}/${id}/versions`).set(auth(token))).body.data;
    expect(versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    await request(app).post(`${W}/${id}/versions/1/restore`).set(auth(token)).expect(200);
    g = (await request(app).get(`${W}/${id}`).set(auth(token))).body.data;
    expect(g.draft.steps[0].config.tags).toEqual(['v1']);
    expect(g.publishedVersion).toBe(2);
  });

  it('runs CRM actions on customer.created with conditions and branching, logs each step, and is idempotent', async () => {
    const { token } = await registerOrg();
    const wf = await createWf(token, 'New lead', {
      trigger: { type: 'customer.created', config: {} },
      conditions: { match: 'all', conditions: [{ field: 'country', operator: 'eq', value: 'NP' }] },
      steps: [
        { id: 'tag', type: 'add_tag', config: { tags: ['new-lead'] } },
        { id: 'status', type: 'update_field', config: { field: 'leadStatus', value: 'contacted' } },
        { id: 'tier', type: 'branch', config: { match: 'all', conditions: [{ field: 'customFields.tier', operator: 'eq', value: 'gold' }] }, onTrue: 'vip', onFalse: 'task' },
        { id: 'vip', type: 'add_tag', config: { tags: ['vip'] }, next: null },
        { id: 'task', type: 'create_task', config: { title: 'Call {{customer.firstName}} ({{trigger.type}})', assignTo: 'owner', dueInHours: 24 } },
      ],
    });
    await newCustomer(token, { fullName: 'John Smith', country: 'US' });
    const cid = await newCustomer(token, { fullName: 'Ram Thapa', country: 'NP', customFields: { tier: 'silver' } });
    await waitFor(async () => (await runOf(wf, 'completed')) !== null);
    const run = (await runOf(wf))!;
    expect(String(run.customerId)).toBe(cid);
    expect(run.steps.map((s) => `${s.stepId}:${s.status}`)).toEqual(['tag:success', 'status:success', 'tier:success', 'task:success']);
    expect((run.steps[2]!.output as { result: boolean }).result).toBe(false);
    const c = await CustomerModel.findById(cid).lean();
    expect(c!.tags).toContain('new-lead');
    expect(c!.leadStatus).toBe('contacted');
    expect(await TaskModel.exists({ customerId: cid, title: 'Call Ram (customer.created)', source: 'workflow' })).toBeTruthy();
    expect(await WorkflowRunModel.countDocuments({ workflowId: wf })).toBe(1); // US customer filtered by conditions

    // Same event again (redelivery) → no second run.
    const again = await processTrigger({ organizationId: String(run.organizationId), type: 'customer.created', eventKey: `cc:${cid}`, customerId: cid, payload: { customerId: cid } });
    expect(again.started).toBe(0);
    expect(await WorkflowRunModel.countDocuments({ workflowId: wf })).toBe(1);
    const list = await request(app).get(`/api/v1/automation/runs?workflowId=${wf}`).set(auth(token));
    expect(list.body.data[0].customerId.fullName).toBe('Ram Thapa');
  });

  it('prevents workflow loops between and within workflows', async () => {
    const { token } = await registerOrg();
    const ping = await createWf(token, 'Ping', { trigger: { type: 'tag.added', config: { tag: 'ping' } }, steps: [{ id: 'pong', type: 'add_tag', config: { tags: ['pong'] } }] }, { settings: { allowReentry: true, reentryCooldownHours: 0 } });
    const pong = await createWf(token, 'Pong', { trigger: { type: 'tag.added', config: { tag: 'pong' } }, steps: [
      { id: 'rm', type: 'remove_tag', config: { tags: ['ping'] } },
      { id: 'again', type: 'add_tag', config: { tags: ['ping'] } },
    ] }, { settings: { allowReentry: true, reentryCooldownHours: 0 } });
    const self = await createWf(token, 'Self', { trigger: { type: 'customer.updated', config: {} }, steps: [{ id: 'touch', type: 'update_field', config: { field: 'category', value: 'touched' } }] }, { settings: { allowReentry: true, reentryCooldownHours: 0 } });
    const cid = await newCustomer(token, { fullName: 'Loop Tester' });
    await request(app).patch(`/api/v1/customers/${cid}`).set(auth(token)).send({ tags: ['ping'] }).expect(200);
    await waitFor(async () => (await WorkflowRunModel.countDocuments({ workflowId: pong, status: 'completed' })) === 1);
    await sleep(1500);
    expect(await WorkflowRunModel.countDocuments({ workflowId: ping })).toBe(1);
    expect(await WorkflowRunModel.countDocuments({ workflowId: pong })).toBe(1);
    expect(await WorkflowRunModel.countDocuments({ workflowId: self })).toBe(1); // its own update does not re-trigger it
    expect((await CustomerModel.findById(cid).lean())!.category).toBe('touched');
  });

  it('waits using delayed jobs, can be cancelled, and resumes when due', async () => {
    const { token } = await registerOrg();
    const wf = await createWf(token, 'Wait', manual([
      { id: 'pause', type: 'wait', config: { amount: 2, unit: 'hours' } },
      { id: 'tag', type: 'add_tag', config: { tags: ['after-wait'] } },
    ]));
    const cid = await newCustomer(token, { fullName: 'Waiting Customer' });
    const r1 = await request(app).post(`${W}/${wf}/run`).set(auth(token)).send({ customerId: cid });
    expect(r1.status).toBe(201);
    let run = await waitStatus(r1.body.data.runId, 'waiting');
    expect(run.resumeAt!.getTime()).toBeGreaterThan(Date.now() + 3600_000);
    const q = getQueue(QUEUES.workflows);
    expect(await (await q.getJob(`wfr-${run._id}-w0-pause`))!.isDelayed()).toBe(true);
    const cancel = await request(app).post(`/api/v1/automation/runs/${run._id}/cancel`).set(auth(token));
    expect(cancel.body.data.status).toBe('cancelled');
    expect(await q.getJob(`wfr-${run._id}-w0-pause`)).toBeUndefined();

    const r2 = await request(app).post(`${W}/${wf}/run`).set(auth(token)).send({ customerId: cid });
    run = await waitStatus(r2.body.data.runId, 'waiting');
    await (await q.getJob(`wfr-${run._id}-w0-pause`))!.promote();
    run = await waitStatus(String(run._id), 'completed');
    expect(run.steps.map((s) => `${s.stepId}:${s.status}`)).toEqual(['pause:waiting', 'pause:success', 'tag:success']);
    expect((await CustomerModel.findById(cid).lean())!.tags).toContain('after-wait');
  });

  it('retries a step that fails right after a wait instead of leaving the run stuck', async () => {
    const { token } = await registerOrg();
    await request(app).put('/api/v1/integrations/n8n').set(auth(token)).send({ accountKey: 'default', credentials: { signingSecret: 'n8n-signing-secret-123' }, config: { baseUrl: N8N } }).expect(200);
    const wf = await createWf(token, 'Wait then call', manual([
      { id: 'pause', type: 'wait', config: { amount: 2, unit: 'hours' } },
      { id: 'hook', type: 'call_webhook', config: { target: 'n8n', path: 'lead' } },
    ]));
    const cid = await newCustomer(token, { fullName: 'Retry Customer' });
    hookCalls.length = 0; hookResponses = [503, 200];
    const r = await request(app).post(`${W}/${wf}/run`).set(auth(token)).send({ customerId: cid });
    let run = await waitStatus(r.body.data.runId, 'waiting');
    await (await getQueue(QUEUES.workflows).getJob(`wfr-${run._id}-w0-pause`))!.promote();
    run = await waitStatus(String(run._id), 'completed');
    expect(run.steps.map((s) => `${s.stepId}:${s.status}`)).toEqual(['pause:waiting', 'pause:success', 'hook:failed', 'hook:success']);
    expect(hookCalls.length).toBe(2);
  });

  it('pauses for approval and follows the decision', async () => {
    const { token } = await registerOrg();
    const wf = await createWf(token, 'Approval', manual([
      { id: 'ask', type: 'request_approval', config: { title: 'Upgrade {{customer.fullName}} to VIP?' }, onRejected: 'no' },
      { id: 'yes', type: 'add_tag', config: { tags: ['vip'] }, next: null },
      { id: 'no', type: 'add_tag', config: { tags: ['not-approved'] } },
    ]));
    const cid = await newCustomer(token, { fullName: 'Maya Gurung' });
    for (const [decision, tag] of [['approved', 'vip'], ['rejected', 'not-approved']] as const) {
      const r = await request(app).post(`${W}/${wf}/run`).set(auth(token)).send({ customerId: cid });
      await waitStatus(r.body.data.runId, 'waiting_approval');
      const a = await ApprovalModel.findOne({ type: 'workflow', resourceId: r.body.data.runId, status: 'pending' }).lean();
      expect(a!.title).toBe('Upgrade Maya Gurung to VIP?');
      expect((await request(app).post(`/api/v1/approvals/${a!._id}/decision`).set(auth(token)).send({ status: decision })).status).toBe(200);
      const run = await waitStatus(r.body.data.runId, 'completed');
      expect(run.steps.find((s) => s.stepId === 'ask' && s.status !== 'waiting')!.output).toEqual({ decision });
      expect((await CustomerModel.findById(cid).lean())!.tags).toContain(tag);
    }
  });

  it('calls n8n with a signature, retries transient failures, fails permanently with alerts, and retries safely', async () => {
    const { token } = await registerOrg();
    const integ = await request(app).put('/api/v1/integrations/n8n').set(auth(token)).send({ accountKey: 'default', credentials: { signingSecret: 'n8n-signing-secret-123' }, config: { baseUrl: N8N } });
    expect(integ.status).toBe(200);
    expect(integ.body.data.test.ok).toBe(true);
    const tE = await request(app).post('/api/v1/automation/templates/failed-automation-alert/use').set(auth(token)).send({});
    await request(app).post(`${W}/${tE.body.data._id}/publish`).set(auth(token)).send({}).expect(200);
    await request(app).post(`${W}/${tE.body.data._id}/activate`).set(auth(token)).expect(200);

    const wf = await createWf(token, 'Send to n8n', manual([
      { id: 'hook', type: 'call_webhook', config: { target: 'n8n', path: 'lead', payload: { note: 'Hello {{customer.firstName}}' } } },
      { id: 'score', type: 'branch', config: { match: 'all', conditions: [{ field: 'vars.webhookResponse.leadScore', operator: 'gte', value: 40 }] }, onTrue: 'hot', onFalse: null },
      { id: 'hot', type: 'add_tag', config: { tags: ['hot'] } },
    ]));
    const cid = await newCustomer(token, { fullName: 'Sita Rai', email: `sita${uniq()}@example.com` });

    hookCalls.length = 0; hookResponses = [503, 200];
    let r = await request(app).post(`${W}/${wf}/run`).set(auth(token)).send({ customerId: cid });
    let run = await waitStatus(r.body.data.runId, 'completed');
    expect(hookCalls.length).toBe(2);
    const call = hookCalls[1]!;
    expect(call.url).toBe(`${N8N}/lead`);
    expect(call.body.data.note).toBe('Hello Sita');
    expect(call.body.customer.fullName).toBe('Sita Rai');
    const [t, v1] = call.headers['X-ABA-Signature']!.split(',').map((p) => p.split('=')[1]!);
    expect(v1).toBe(crypto.createHmac('sha256', 'n8n-signing-secret-123').update(`${t}.${JSON.stringify(call.body)}`).digest('hex'));
    expect(call.headers['Idempotency-Key']).toBe(`wf-${run._id}-hook`);
    expect(run.steps.map((s) => s.status)).toEqual(['failed', 'success', 'success', 'success']);
    expect(run.steps[0]!.error).toMatch(/HTTP 503.*will retry/);
    expect((await CustomerModel.findById(cid).lean())!.tags).toContain('hot');

    hookResponses = [400];
    r = await request(app).post(`${W}/${wf}/run`).set(auth(token)).send({ customerId: cid });
    run = await waitStatus(r.body.data.runId, 'failed');
    expect(run.error).toMatch(/HTTP 400/);
    expect(run.failedStepId).toBe('hook');
    await waitFor(async () => !!(await NotificationModel.exists({ organizationId: run.organizationId, category: 'failures', title: 'Workflow failed: Send to n8n' })));
    await waitFor(async () => !!(await TaskModel.exists({ organizationId: run.organizationId, title: 'Investigate failed workflow "Send to n8n"' })));

    hookResponses = [200];
    const retry = await request(app).post(`/api/v1/automation/runs/${run._id}/retry`).set(auth(token));
    expect(retry.status).toBe(200);
    run = await waitStatus(String(run._id), 'completed');
    expect(run.retries).toBe(1);

    const direct = await createWf(token, 'Direct URL', manual([{ id: 'hook', type: 'call_webhook', config: { target: 'url', url: 'https://93.184.215.14/other' } }]));
    r = await request(app).post(`${W}/${direct}/run`).set(auth(token)).send({});
    run = await waitStatus(r.body.data.runId, 'failed');
    expect(run.error).toMatch(/not in the allowed webhook hosts/);
    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { automation: { allowedWebhookHosts: ['93.184.215.14'] } } }).expect(200);
    await request(app).post(`/api/v1/automation/runs/${run._id}/retry`).set(auth(token)).expect(200);
    await waitStatus(String(run._id), 'completed');
  }, 40_000);

  it('accepts web forms (explicit consent only) and signed webhooks', async () => {
    const { token } = await registerOrg();
    const form = await createWf(token, 'Contact form', { trigger: { type: 'form.submitted', config: {} }, steps: [{ id: 'tag', type: 'add_tag', config: { tags: ['web-lead'] } }] });
    const hookUrl = (await request(app).get(`${W}/${form}`).set(auth(token))).body.data.hookUrl as string;
    const path = new URL(hookUrl).pathname;
    const email = `lead${uniq()}@example.com`;
    for (let i = 0; i < 2; i++) {
      const s = await request(app).post(path).set('Idempotency-Key', 'submission-1').send({ fullName: 'Web Lead', email, company: 'Acme', consent: { email: true, whatsapp: true } });
      expect(s.status).toBe(202);
    }
    await waitFor(async () => (await runOf(form, 'completed')) !== null);
    await sleep(800);
    expect(await WorkflowRunModel.countDocuments({ workflowId: form })).toBe(1);
    const c = await CustomerModel.findOne({ email }).lean();
    expect(c!.source).toBe('web_form');
    expect(c!.consent!.email!.status).toBe('opted_in');
    expect(c!.consent!.whatsapp!.status).toBe('unknown'); // no phone given → nothing to consent to
    // Someone who unsubscribed cannot be opted back in by anyone filling in the public form with their address.
    await CustomerModel.updateOne({ _id: c!._id }, { 'consent.email.status': 'opted_out' });
    expect((await request(app).post(path).set('Idempotency-Key', 'submission-2').send({ fullName: 'Web Lead', email, consent: { email: true } })).status).toBe(202);
    expect((await CustomerModel.findById(c!._id).lean())!.consent!.email!.status).toBe('opted_out');
    expect(c!.tags).toContain('web-lead');
    expect(((await runOf(form))!.trigger!.payload as { fields: { company: string } }).fields.company).toBe('Acme');
    expect((await request(app).post(path).send({ fullName: 'No contact' })).status).toBe(400);

    const hook = await createWf(token, 'Order webhook', { trigger: { type: 'webhook.received', config: { requireSignature: true, customerEmailPath: 'contact.email' } }, steps: [{ id: 'tag', type: 'add_tag', config: { tags: ['ordered'] } }] });
    const h = (await request(app).get(`${W}/${hook}/hook`).set(auth(token))).body.data as { url: string; secret: string };
    const hookPath = new URL(h.url).pathname;
    const body = JSON.stringify({ orderId: 'A-100', contact: { email: email.toUpperCase() } });
    expect((await request(app).post(hookPath).set('Content-Type', 'application/json').send(body)).status).toBe(401);
    const ts = Math.floor(Date.now() / 1000);
    const sig = `t=${ts},v1=${crypto.createHmac('sha256', h.secret).update(`${ts}.${body}`).digest('hex')}`;
    const ok = await request(app).post(hookPath).set('Content-Type', 'application/json').set('X-ABA-Signature', sig).send(body);
    expect(ok.status).toBe(202);
    expect(ok.body.data.matchedCustomer).toBe(true);
    await waitFor(async () => (await runOf(hook, 'completed')) !== null);
    expect((await CustomerModel.findById(c!._id).lean())!.tags).toContain('ordered');
    expect((await request(app).post('/api/v1/hooks/doesnotexist0000').send({})).status).toBe(404);
    await request(app).post(`${W}/${hook}/pause`).set(auth(token)).expect(200);
    expect((await request(app).post(hookPath).set('X-ABA-Signature', sig).set('Content-Type', 'application/json').send(body)).status).toBe(404);
  });

  it('uses AI classification for branching and assigns round-robin', async () => {
    const { token } = await registerOrg();
    await request(app).put('/api/v1/integrations/openai').set(auth(token)).send({ credentials: { apiKey: 'sk-test-abcdefghijklmnop' }, config: {} }).expect(200);
    const wf = await createWf(token, 'Triage', manual([
      { id: 'classify', type: 'ai_classify', config: { labels: ['question', 'complaint'] } },
      { id: 'route', type: 'branch', config: { match: 'all', conditions: [{ field: 'vars.classification', operator: 'eq', value: 'complaint' }] }, onTrue: 'assign', onFalse: null },
      { id: 'assign', type: 'assign_owner', config: { mode: 'round_robin', roles: ['org_admin', 'super_admin'] } },
    ]));
    const cid = await newCustomer(token, { fullName: 'Angry Customer' });
    const r = await request(app).post(`${W}/${wf}/run`).set(auth(token)).send({ customerId: cid, payload: { text: 'This is terrible, I want a refund' } });
    const run = await waitStatus(r.body.data.runId, 'completed');
    expect((run.vars as { classification: string }).classification).toBe('complaint');
    expect(String((await CustomerModel.findById(cid).lean())!.assignedTo)).toBe(claims(token).sub);

    const r2 = await request(app).post(`${W}/${wf}/run`).set(auth(token)).send({ customerId: await newCustomer(token, { fullName: 'Curious' }), payload: { text: 'What time do you open?' } });
    const run2 = await waitStatus(r2.body.data.runId, 'completed');
    expect(run2.steps.map((s) => s.stepId)).toEqual(['classify', 'route']);
  });

  it('runs schedules for an audience and import triggers without messaging imported customers', async () => {
    const { token } = await registerOrg();
    const orgId = claims(token).org;
    const wf = await createWf(token, 'Weekly', { trigger: { type: 'schedule', config: { everyMinutes: 15, audience: { rules: { match: 'all', conditions: [{ field: 'tags', operator: 'in', value: ['sched'] }] }, limit: 100 } } }, steps: [{ id: 'tag', type: 'add_tag', config: { tags: ['scheduled-touch'] } }] });
    expect(await getQueue(QUEUES.workflows).getJobScheduler(`wf-sched-${wf}`)).toBeTruthy();
    expect((await request(app).get(`${W}/${wf}`).set(auth(token))).body.data.nextRunAt).toBeTruthy();
    await newCustomer(token, { fullName: 'A', tags: ['sched'] });
    await newCustomer(token, { fullName: 'B', tags: ['sched'] });
    await newCustomer(token, { fullName: 'C' });
    const tick = await processScheduleTick({ id: `tick-${uniq()}`, timestamp: Date.now(), data: { organizationId: orgId, workflowId: wf } } as unknown as Job<{ organizationId: string; workflowId: string }>);
    expect(tick).toEqual({ started: 2 });
    await waitFor(async () => (await WorkflowRunModel.countDocuments({ workflowId: wf, status: 'completed' })) === 2);
    await request(app).post(`${W}/${wf}/pause`).set(auth(token)).expect(200);
    expect(await getQueue(QUEUES.workflows).getJobScheduler(`wf-sched-${wf}`)).toBeFalsy();

    const imp = await createWf(token, 'After import', { trigger: { type: 'customers.imported', config: { mode: 'per_import' } }, steps: [
      { id: 'task', type: 'create_task', config: { title: 'Review import of {{trigger.createdCount}} customers', assignTo: 'unassigned' } },
    ] });
    bus.emit('customers.imported', { organizationId: orgId, importId: '6650f0f0f0f0f0f0f0f0f0f0', customerIds: [], createdCount: 12 });
    await waitFor(async () => (await runOf(imp, 'completed')) !== null);
    expect(await TaskModel.exists({ organizationId: orgId, title: 'Review import of 12 customers' })).toBeTruthy();
  });

  it('provides templates A–E as editable drafts', async () => {
    const { token } = await registerOrg();
    const list = await request(app).get('/api/v1/automation/templates').set(auth(token));
    expect(list.body.data.map((t: { letter: string }) => t.letter)).toEqual(['A', 'B', 'C', 'D', 'E']);
    for (const key of ['import-campaign-suggestion', 'whatsapp-support-triage', 'customer-follow-up']) {
      const u = await request(app).post(`/api/v1/automation/templates/${key}/use`).set(auth(token)).send({});
      expect(u.status).toBe(201);
      expect(u.body.data.status).toBe('draft');
      expect(u.body.data.issues).toEqual([]);
      expect((await request(app).post(`${W}/${u.body.data._id}/publish`).set(auth(token)).send({})).status).toBe(200);
    }
    const d = await request(app).post('/api/v1/automation/templates/weekly-social-content/use').set(auth(token)).send({});
    expect(d.body.data.issues.join(' ')).toMatch(/targets/); // no social accounts connected yet
    expect((await request(app).post(`${W}/${d.body.data._id}/publish`).set(auth(token)).send({})).status).toBe(422);
    const stats = await request(app).get('/api/v1/automation/stats').set(auth(token));
    expect(stats.body.data.workflows.draft).toBe(4);
  });
});
