import crypto from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { simpleParser } from 'mailparser';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { chat } from '../src/modules/ai/ai.client';
import { autoReply } from '../src/modules/ai/support.service';
import { IntegrationModel } from '../src/modules/integrations/integration.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { encryptJson } from '../src/common/utils/crypto';
import { MessageModel } from '../src/modules/conversations/message.model';
import { ConversationModel } from '../src/modules/conversations/conversation.model';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { OrganizationModel } from '../src/modules/organizations/organization.model';
import { WorkflowModel, WorkflowRunModel } from '../src/modules/automation/workflow.model';
import { startRun } from '../src/modules/automation/automation.engine';
import { toggleSimpleAutomation } from '../src/modules/automation/simple-automations';
import { processWhatsAppWebhook } from '../src/modules/webhooks/whatsapp.webhook';
import { processInboundEmail } from '../src/modules/email/receiving/email-inbound';

/** Every customer message gets exactly one answer, or a person: also when AIs fail, messages overlap or someone takes over. */
const realFetch = globalThis.fetch;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let calls: string[] = [];
let prompts: string[] = [];
let outage = false;
let slow = 0;
let spy: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('https://graph.facebook.com')) return url.endsWith('/messages') ? json(200, { messages: [{ id: `wamid.${crypto.randomUUID()}` }] }) : json(200, { data: [] });
    if (!/api\.openai\.com|generativelanguage|api\.groq\.com/.test(url)) return realFetch(input, init);
    calls.push(url.includes('openai.com') ? 'openai' : url.includes('groq') ? 'groq' : 'gemini');
    if (outage) return json(503, { error: { message: 'down' } });
    if (String((init?.headers as Record<string, string>).Authorization).includes('nocredit')) return json(429, { error: { message: 'You have no credits remaining.', code: 'insufficient_quota' } });
    const body = JSON.parse(String(init!.body));
    if (url.endsWith('/embeddings')) return json(200, { data: body.input.map((_: string, index: number) => ({ index, embedding: [1, 0, 0] })) });
    if (body.model === 'removed-model') return json(404, { error: { message: 'The model `removed-model` does not exist' } });
    const system = String(body.messages[0].content);
    prompts.push(String(body.messages.at(-1).content));
    if (slow) await sleep(slow);
    const content = system.includes('first step of the customer support assistant') ? { questions: [], intent: 'greeting' }
      : system.startsWith('You classify') ? { label: 'question', confidence: 0.9 }
        : { reply: 'Hello! How can we help?', intent: 'greeting', confidence: 0.95, escalate: false, used_sources: [] };
    return json(200, { model: body.model, choices: [{ message: { content: JSON.stringify(content) } }] });
  });
  await registerAllJobs();
  startWorkers(['ai', 'workflows']);
});
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });
beforeEach(() => { calls = []; prompts = []; outage = false; slow = 0; });

const waitFor = async (fn: () => Promise<boolean>, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await sleep(150); }
  throw new Error('timeout');
};
const connectAi = (organizationId: string, provider: 'openai' | 'gemini' | 'openai_compatible', apiKey: string, config: object = {}) =>
  IntegrationModel.create({ organizationId, provider, accountKey: 'default', status: 'connected', credentials: encryptJson({ apiKey }), config });
const newOrg = async (ai: Record<string, unknown> = {}) => {
  const r = await registerOrg();
  const id = String(r.user.organizationId);
  await OrganizationModel.updateOne({ _id: id }, { $set: Object.fromEntries(Object.entries(ai).map(([k, v]) => [`settings.ai.${k}`, v])) });
  return { ...r, id };
};
const waOrg = async (ai: Record<string, unknown> = {}) => {
  const o = await newOrg(ai);
  await connectAi(o.id, 'openai', 'sk-good');
  await IntegrationModel.create({ organizationId: o.id, provider: 'whatsapp', accountKey: 'default', lookupKey: `p${o.id}`, status: 'connected', credentials: encryptJson({ accessToken: 't', appSecret: 's' }), config: { phoneNumberId: `p${o.id}`, wabaId: `w${o.id}` } });
  return o;
};
const receive = async (orgId: string, body: string, from = '9779800000001') => {
  const id = `wamid.${crypto.randomUUID()}`;
  await processWhatsAppWebhook({ data: { payload: { entry: [{ id: `w${orgId}`, changes: [{ field: 'messages', value: { metadata: { phone_number_id: `p${orgId}` }, messages: [{ id, from, type: 'text', timestamp: String(Math.floor(Date.now() / 1000)), text: { body } }] } }] }] } } } as never);
  return (await MessageModel.findOne({ providerMessageId: id }))!;
};
const sent = (orgId: string) => MessageModel.find({ organizationId: orgId, direction: 'outbound' }).lean();
const triage = (o: { id: string; user: { id?: string; _id?: string } }) => toggleSimpleAutomation(o.id, String(o.user.id ?? o.user._id), 'whatsapp-support-triage', true);
const runsDone = (orgId: string, n: number) => waitFor(async () => (await WorkflowRunModel.countDocuments({ organizationId: orgId, status: 'completed' })) >= n);
const ask = { role: 'user' as const, content: 'Hi' };

describe('choosing another AI', () => {
  it('goes on until a connected AI works, skips a removed model afterwards and tells the team', async () => {
    const o = await newOrg({ provider: 'openai_compatible', replyProvider: 'openai_compatible' });
    await connectAi(o.id, 'openai_compatible', 'gsk-1', { baseUrl: 'https://api.groq.com/openai/v1', chatModel: 'removed-model' });
    await connectAi(o.id, 'openai', 'sk-nocredit');
    await connectAi(o.id, 'gemini', 'AIza-good');
    expect((await chat(o.id, [ask])).provider).toBe('gemini');
    expect(calls).toEqual(['groq', 'openai', 'gemini']);
    calls = [];
    expect((await chat(o.id, [ask])).provider).toBe('gemini');
    expect(calls).toEqual(['gemini']);
    expect(await NotificationModel.countDocuments({ organizationId: o.id, title: /removed-model/ })).toBe(1);
    // Another model on the same connection is used at once.
    await IntegrationModel.updateOne({ organizationId: o.id, provider: 'openai_compatible' }, { $set: { 'config.chatModel': 'current-model' } });
    expect((await chat(o.id, [ask])).provider).toBe('openai_compatible');
  });
});

describe('WhatsApp auto-reply', () => {
  const job = (o: { id: string }, m: { conversationId: unknown; _id: unknown }) => ({ organizationId: o.id, conversationId: String(m.conversationId), messageId: String(m._id) });

  it('hands over to the team when the AI is still down on the last try', async () => {
    const o = await waOrg();
    const m = await receive(o.id, 'What does a room cost?');
    await OrganizationModel.updateOne({ _id: o.id }, { $set: { 'settings.ai.autoReplyEnabled': true, 'settings.ai.holdingReplyEnabled': true } });
    outage = true;
    await expect(autoReply(job(o, m))).rejects.toThrow();
    expect(await sent(o.id)).toHaveLength(0);
    expect(await autoReply(job(o, m), { lastAttempt: true })).toMatchObject({ escalated: 'ai_error' });
    expect(await ConversationModel.findById(m.conversationId).lean()).toMatchObject({ mode: 'human' });
    expect(await sent(o.id)).toHaveLength(1);
  });

  it('does not lose a message that arrives while the answer is being written, nor talk over a person', async () => {
    const o = await waOrg();
    const first = await receive(o.id, 'hello there');
    await OrganizationModel.updateOne({ _id: o.id }, { $set: { 'settings.ai.autoReplyEnabled': true } });
    slow = 400;
    const writing = autoReply(job(o, first));
    await sleep(200);
    const second = await receive(o.id, 'do you have a room today?');
    expect(await writing).toEqual({ skipped: 'superseded' });
    expect(await autoReply(job(o, second))).toMatchObject({ sent: true });
    expect(prompts.at(-1)).toBe('hello there\ndo you have a room today?');
    const third = await receive(o.id, 'thanks a lot');
    const again = autoReply(job(o, third));
    await sleep(200);
    await ConversationModel.updateOne({ _id: third.conversationId }, { mode: 'human' });
    expect(await again).toEqual({ skipped: 'human_mode' });
    expect(await sent(o.id)).toHaveLength(1);
  });
});

describe('WhatsApp triage automation', () => {
  it('sends one reply when auto-reply is on too, also with a slow AI', async () => {
    const o = await waOrg();
    await triage(o);
    await OrganizationModel.updateOne({ _id: o.id }, { $set: { 'settings.ai.autoReplyEnabled': true } });
    slow = 2500;
    await receive(o.id, 'hello there, can you help me');
    await runsDone(o.id, 1);
    await sleep(7000); // the auto-reply job starts 6 s after the message
    expect(await sent(o.id)).toHaveLength(1);
  });

  it('answers two quick messages together, and stays silent once a person takes over', async () => {
    const o = await waOrg();
    await triage(o);
    slow = 600;
    await receive(o.id, 'hello there');
    await sleep(500);
    const second = await receive(o.id, 'do you have a room today?');
    await runsDone(o.id, 2);
    expect(await sent(o.id)).toHaveLength(1);
    expect(prompts.some((p) => p === 'hello there\ndo you have a room today?')).toBe(true);
    await ConversationModel.updateOne({ _id: second.conversationId }, { mode: 'human' });
    await receive(o.id, 'hello again');
    await runsDone(o.id, 3);
    expect(await sent(o.id)).toHaveLength(1);
  });

  it('a failed run hands the customer over to the team', async () => {
    const o = await waOrg({ holdingReplyEnabled: true });
    await IntegrationModel.deleteMany({ organizationId: o.id, provider: 'openai' });
    await connectAi(o.id, 'openai', 'sk-nocredit');
    await triage(o);
    const m = await receive(o.id, 'hello there');
    await waitFor(async () => (await ConversationModel.findById(m.conversationId).lean())?.mode === 'human' && (await sent(o.id)).length === 1);
  });
});

describe('replies by email', () => {
  it('count as a reply in workflows without opening WhatsApp\'s 24-hour window', async () => {
    const o = await newOrg();
    await processInboundEmail(o.id, 'support@test.dev', 'support@test.dev', await simpleParser(`From: Maya <maya@customer.example>\r\nTo: support@test.dev\r\nSubject: Question\r\nMessage-ID: <${o.id}@c.example>\r\nDate: ${new Date().toUTCString()}\r\nContent-Type: text/plain\r\n\r\nI am interested`));
    const c = (await CustomerModel.findOne({ organizationId: o.id, email: 'maya@customer.example' }).lean())!;
    expect(c.lastInboundAt).toBeUndefined();
    const definition = { trigger: { type: 'manual', config: {} }, conditions: { match: 'all', conditions: [{ field: 'lastInboundAt', operator: 'within_days', value: 3 }] }, steps: [{ id: 't', type: 'add_tag', config: { tags: ['engaged'] } }] };
    const wf = await WorkflowModel.create({ organizationId: o.id, name: 'Replied?', hookKey: crypto.randomUUID(), hookSecret: 'x', status: 'active', triggerType: 'manual', draft: definition, publishedVersion: 1, versions: [{ version: 1, definition }] });
    const start = (customerId: unknown) => startRun(wf.toObject() as never, { customerId: String(customerId), triggerType: 'manual', eventKey: crypto.randomUUID(), payload: {} });
    expect((await start(c._id)).run).toBeTruthy();
    const silent = await CustomerModel.create({ organizationId: o.id, fullName: 'Silent', email: 'silent@customer.example', source: 'manual' });
    expect(await start(silent._id)).toEqual({ skipped: 'conditions_not_met' });
  });

  it('closing a conversation as the app does lets the AI answer the next message', async () => {
    const o = await waOrg();
    const m = await receive(o.id, 'hello');
    await ConversationModel.updateOne({ _id: m.conversationId }, { mode: 'human' });
    await request(app).post(`/api/v1/conversations/${m.conversationId}/resolve`).set(auth(o.token)).send({ resumeAi: true }).expect(200);
    expect(await ConversationModel.findById(m.conversationId).lean()).toMatchObject({ status: 'closed', mode: 'ai' });
  });
});
