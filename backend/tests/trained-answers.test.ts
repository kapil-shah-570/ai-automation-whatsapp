import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { ConversationModel } from '../src/modules/conversations/conversation.model';
import { MessageModel } from '../src/modules/conversations/message.model';
import { AiInteractionModel } from '../src/modules/ai/ai-interaction.model';
import { TrainedAnswerModel } from '../src/modules/trained-answers/trained-answer.model';
import { scanSuggestions } from '../src/modules/trained-answers/trained-answers.service';
import { wordScore } from '../src/modules/trained-answers/match';

const realFetch = globalThis.fetch;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const graphCalls: { url: string; body?: any }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
const prompts: string[] = [];
/** "Meaning" embedding for tests: words about cost all land on the same axis, so "how much" ≈ "price". */
const SYN: Record<string, string> = { much: 'price', cost: 'price', costs: 'price', rate: 'price', charge: 'price', fee: 'price', price: 'price', prices: 'price', room: 'room', rooms: 'room', night: 'night' };
const fakeEmbed = (t: string) => {
  const v = new Array(16).fill(0);
  for (const w of t.toLowerCase().match(/[a-z]+/g) ?? []) if (SYN[w]) v[crypto.createHash('md5').update(SYN[w]!).digest()[0]! % 16] += 1;
  if (v.every((x) => x === 0)) v[15] = 1;
  return v;
};

let spy: ReturnType<typeof vi.spyOn>;
beforeAll(async () => {
  spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('https://api.openai.com/v1')) {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (url.endsWith('/models')) return json(200, { data: [{ id: 'gpt-4o-mini' }] });
      if (url.endsWith('/embeddings')) return json(200, { data: (body.input as string[]).map((t, index) => ({ index, embedding: fakeEmbed(t) })), usage: { total_tokens: 5 } });
      if (url.endsWith('/chat/completions')) {
        const system = String(body.messages[0].content);
        prompts.push(system);
        let content: unknown;
        if (system.includes('Write 8 to 10 different ways')) content = { variations: ['room price?', 'how much per night', 'room price?', 'kati parcha room ko?'] };
        else if (system.includes('For each group of customer messages')) content = { items: [{ i: 0, question: 'Do you deliver to Pokhara?', variations: ['delivery pokhara?'], answer: 'Yes, we deliver to Pokhara in 2 days.' }] };
        else {
          const t = system.match(/\[T1\] Customer asks: .*\nAnswer: (.*)/);
          content = t ? { reply: `Sure! ${t[1]}`, intent: 'pricing', confidence: 0.9, escalate: false, escalation_reason: null, used_sources: [] }
            : { reply: 'A colleague will follow up.', intent: 'unknown', confidence: 0.2, escalate: true, escalation_reason: 'Not covered', used_sources: [] };
        }
        return json(200, { model: 'gpt-4o-mini', choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 50, completion_tokens: 10 } });
      }
      return json(404, { error: { message: 'unexpected' } });
    }
    if (url.startsWith('https://graph.facebook.com')) {
      graphCalls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (/\/\d+\?fields=display_phone_number/.test(url)) return json(200, { id: '1', display_phone_number: '+1 555', verified_name: 'Biz' });
      if (url.endsWith('/messages')) return json(200, { messages: [{ id: `wamid.${crypto.randomUUID()}` }] });
      return json(200, { data: [] });
    }
    return realFetch(input, init);
  });
  await registerAllJobs();
  startWorkers(['ai', 'whatsapp']);
});
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });

const waitFor = async (fn: () => Promise<boolean>, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 200)); }
  throw new Error('timeout');
};
const orgIdOf = async (token: string) => (await request(app).get('/api/v1/auth/me').set(auth(token))).body.data.organization.id as string;

describe('trained answers', () => {
  it('matches the same question asked with other words', () => {
    expect(wordScore('What are your opening hours?', 'opening hours pls')).toBe(1);
    expect(wordScore('Do you deliver to Pokhara?', 'deliver pokhara')).toBe(1);
    expect(wordScore('What is the price of a room?', 'Where are you located?')).toBe(0);
  });

  it('sends the trained answer word for word on WhatsApp, even without an AI key', async () => {
    const { token } = await registerOrg();
    const orgId = await orgIdOf(token);
    const qa = await request(app).post('/api/v1/trained-answers').set(auth(token)).send({ question: 'What are your opening hours?', variations: ['when are you open'], answer: 'We are open 9am to 6pm, Sunday to Friday.', mode: 'exact' });
    expect(qa.status).toBe(201);
    expect(qa.body.data.vectors).toBeUndefined(); // vectors never leave the server

    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { ai: { autoReplyEnabled: true, escalationKeywords: ['manager'] } } }).expect(200);
    const secret = 'app-secret-trained';
    const pnid = String(Math.floor(Math.random() * 1e12));
    await request(app).put('/api/v1/integrations/whatsapp').set(auth(token)).send({ credentials: { accessToken: 'EAAG-test-token-abcdefghijk', appSecret: secret }, config: { phoneNumberId: pnid, wabaId: '1' } }).expect(200);
    const from = `9779${Math.floor(1e8 + Math.random() * 8e8)}`;
    const hook = (text: string) => {
      const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'w', changes: [{ field: 'messages', value: { metadata: { phone_number_id: pnid }, contacts: [{ wa_id: from, profile: { name: 'Sita' } }], messages: [{ from, id: `wamid.in.${crypto.randomUUID()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }] });
      return request(app).post('/api/v1/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`).send(body);
    };
    await hook('opening hours?').expect(200);
    let convo: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    await waitFor(async () => !!(convo = await ConversationModel.findOne({ organizationId: orgId }).lean()));
    await waitFor(async () => !!(await MessageModel.findOne({ conversationId: convo._id, source: 'ai', status: 'sent' })), 25000);
    const sent = await MessageModel.findOne({ conversationId: convo._id, source: 'ai' }).lean();
    expect(sent!.body).toBe('We are open 9am to 6pm, Sunday to Friday.');
    expect(sent!.ai?.intent).toBe('trained_answer');
    expect(graphCalls.some((c) => c.body?.text?.body === 'We are open 9am to 6pm, Sunday to Friday.')).toBe(true);
    await waitFor(async () => ((await TrainedAnswerModel.findById(qa.body.data._id).lean())?.stats?.sent ?? 0) === 1);
    await waitFor(async () => !!(await AiInteractionModel.exists({ organizationId: orgId, intent: 'trained_answer', action: 'auto_sent' })));

    // The test box says the same, without sending anything.
    const t = await request(app).post('/api/v1/trained-answers/test').set(auth(token)).send({ text: 'When are you open?' });
    expect(t.body.data.action).toBe('trained_exact');
    // An escalation word wins over a trained answer.
    const t2 = await request(app).post('/api/v1/trained-answers/test').set(auth(token)).send({ text: 'opening hours manager' });
    expect(t2.body.data.action).not.toBe('trained_exact');
    const t3 = await request(app).post('/api/v1/trained-answers/test').set(auth(token)).send({ text: 'Do you sell gift cards?' });
    expect(t3.body.data.action).toBe('no_ai');
  });

  it('keeps every business account\'s answers separate', async () => {
    const a = await registerOrg();
    const b = await registerOrg();
    const qa = await request(app).post('/api/v1/trained-answers').set(auth(a.token)).send({ question: 'Where are you located?', answer: 'Thamel, Kathmandu.' });
    expect((await request(app).get('/api/v1/trained-answers').set(auth(b.token))).body.data).toHaveLength(0);
    expect((await request(app).post('/api/v1/trained-answers/test').set(auth(b.token)).send({ text: 'Where are you located?' })).body.data.action).toBe('no_ai');
    expect((await request(app).patch(`/api/v1/trained-answers/${qa.body.data._id}`).set(auth(b.token)).send({ answer: 'hacked' })).status).toBe(404);
    expect((await request(app).delete(`/api/v1/trained-answers/${qa.body.data._id}`).set(auth(b.token))).status).toBe(404);
    expect((await request(app).get('/api/v1/trained-answers').set(auth(a.token))).body.data[0].answer).toBe('Thamel, Kathmandu.');
  });

  it('adds many at once and updates a question that already exists', async () => {
    const { token } = await registerOrg();
    const r1 = await request(app).post('/api/v1/trained-answers/bulk').set(auth(token)).send({ items: [{ question: 'Do you have parking?', answer: 'Yes, free parking.' }, { question: 'Is breakfast included?', answer: 'Yes, 7 to 10am.' }, { question: '', answer: 'x' }], mode: 'ai' });
    expect(r1.body.data).toEqual({ added: 2, updated: 0, skipped: 1 });
    const r2 = await request(app).post('/api/v1/trained-answers/bulk').set(auth(token)).send({ items: [{ question: 'do you have parking', answer: 'Yes, free parking for 20 cars.' }] });
    expect(r2.body.data).toEqual({ added: 0, updated: 1, skipped: 0 });
    const list = await request(app).get('/api/v1/trained-answers').set(auth(token));
    expect(list.body.meta.total).toBe(2);
    expect(list.body.data.find((x: { question: string }) => /parking/i.test(x.question)).answer).toBe('Yes, free parking for 20 cars.');
    expect(list.body.data.every((x: { mode: string }) => x.mode === 'ai')).toBe(true);
  });

  it('with AI: matches by meaning, uses the answer as a fact, and writes similar wordings', async () => {
    const { token } = await registerOrg();
    await request(app).put('/api/v1/integrations/openai').set(auth(token)).send({ credentials: { apiKey: 'sk-test-abcdefghijklmnop' }, config: {} }).expect(200);
    await request(app).post('/api/v1/trained-answers').set(auth(token)).send({ question: 'What is the room price?', answer: 'Rooms are NPR 3,500 per night.', mode: 'ai' }).expect(201);
    const t = await request(app).post('/api/v1/trained-answers/test').set(auth(token)).send({ text: 'how much does it cost to stay?' });
    expect(t.body.data.action).toBe('ai');
    expect(t.body.data.reply).toContain('NPR 3,500');
    expect(t.body.data.related[0].method).toBe('meaning');
    expect(prompts.at(-1)).toContain('TRAINED ANSWERS');
    const v = await request(app).post('/api/v1/trained-answers/generate/variations').set(auth(token)).send({ question: 'What is the room price?' });
    expect(v.body.data.variations).toEqual(['room price?', 'how much per night', 'kati parcha room ko?']);
  });

  it('finds questions customers keep asking and the answer the team gave', async () => {
    const { token } = await registerOrg();
    const orgId = await orgIdOf(token);
    await request(app).put('/api/v1/integrations/openai').set(auth(token)).send({ credentials: { apiKey: 'sk-test-abcdefghijklmnop' }, config: {} }).expect(200);
    const base = Date.now() - 86_400_000;
    for (const [i, q] of ['Do you deliver to Pokhara?', 'deliver to pokhara possible?', 'hi'].entries()) {
      const customerId = new Types.ObjectId();
      const c = await ConversationModel.create({ organizationId: orgId, customerId, channel: 'whatsapp' });
      await MessageModel.create({ organizationId: orgId, conversationId: c._id, customerId, channel: 'whatsapp', direction: 'inbound', source: 'customer', body: q, createdAt: new Date(base + i * 1000) });
      await MessageModel.create({ organizationId: orgId, conversationId: c._id, customerId, channel: 'whatsapp', direction: 'outbound', source: 'agent', body: 'Yes, we deliver to Pokhara in 2 days, Sita.', createdAt: new Date(base + i * 1000 + 60_000) });
    }
    expect(await scanSuggestions(orgId)).toMatchObject({ found: 1 });
    const s = await request(app).get('/api/v1/trained-answers/suggestions').set(auth(token));
    expect(s.body.data).toHaveLength(1);
    expect(s.body.data[0]).toMatchObject({ kind: 'frequent', count: 2, answerFrom: 'team', answer: 'Yes, we deliver to Pokhara in 2 days.' });
    const acc = await request(app).post(`/api/v1/trained-answers/suggestions/${s.body.data[0]._id}/accept`).set(auth(token)).send({});
    expect(acc.status).toBe(201);
    expect(acc.body.data.source).toBe('suggested');
    // Already trained: a new scan does not suggest it again.
    await scanSuggestions(orgId);
    expect((await request(app).get('/api/v1/trained-answers/suggestions').set(auth(token))).body.data).toHaveLength(0);
    expect((await request(app).get('/api/v1/trained-answers/state').set(auth(token))).body.data).toMatchObject({ scanning: false, pending: 0 });
  });
});
