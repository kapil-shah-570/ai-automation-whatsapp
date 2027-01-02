import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { chat, parseJson, transcribe } from '../src/modules/ai/ai.client';
import { currentGeminiModel } from '../src/modules/ai/ai-providers';
import { IntegrationModel } from '../src/modules/integrations/integration.model';
import { ConversationModel } from '../src/modules/conversations/conversation.model';
import { MessageModel } from '../src/modules/conversations/message.model';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { ChatMemoryModel } from '../src/modules/chat-memory/chat-memory.model';
import { WhatsAppTemplateModel } from '../src/modules/whatsapp/whatsapp-template.model';
import { learnFromChats, maskPersonal, usefulAnswer } from '../src/modules/chat-memory/chat-memory.service';

const realFetch = globalThis.fetch;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
interface Call { url: string; body: any } // eslint-disable-line @typescript-eslint/no-explicit-any
const calls: Call[] = [];

/** Bag-of-words vectors: texts sharing words point the same way. */
const fakeEmbed = (t: string) => {
  const v = new Array(32).fill(0);
  for (const w of t.toLowerCase().match(/\p{L}+/gu) ?? []) v[crypto.createHash('md5').update(w).digest()[0]! % 32] += 1;
  if (v.every((x) => x === 0)) v[31] = 1;
  return v;
};

const answerFor = (system: string, user: string) => {
  if (system.includes('first step of the customer support assistant')) {
    return /kati/i.test(user)
      ? { language: 'Nepali (romanized)', intent: 'pricing', summary: 'Wants the room price per night', questions: ['What is the price of a room per night?'], search: ['room price per night'], sentiment: 'neutral', urgency: 'normal', needs_human: false, reason: null }
      : { language: 'English', intent: 'question', summary: user.slice(-80), questions: [user.split('\n').at(-1)], search: [user.split('\n').at(-1)], sentiment: 'neutral', urgency: 'normal', needs_human: false, reason: null };
  }
  if (system.includes('Vehicles stay in the yard') && /parking/i.test(user)) return { reply: 'Yes, guests can park free of charge.', intent: 'parking', confidence: 0.9, escalate: false, escalation_reason: null, used_sources: [1] };
  if (system.includes('Rs 3500')) return { reply: 'A deluxe room is Rs 3500 per night, breakfast included.', intent: 'pricing', confidence: 0.9, escalate: false, escalation_reason: null, used_sources: [1] };
  if (system.includes('PAST TEAM REPLIES')) return { reply: 'Yes, we deliver to Pokhara in 2 days.', intent: 'delivery', confidence: 0.85, escalate: false, escalation_reason: null, used_sources: [] };
  return { reply: 'A colleague will follow up.', intent: 'unknown', confidence: 0.2, escalate: true, escalation_reason: 'Not covered', used_sources: [] };
};

const chatResponse = (url: string, body: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const system = String(body.messages.find((m: { role: string }) => m.role === 'system')?.content ?? '');
  const user = String(body.messages.at(-1).content);
  const content = JSON.stringify(answerFor(system, user));
  // Llama often wraps JSON in a code fence: the client must still read it.
  const text = url.includes('api.llama.com') ? `\`\`\`json\n${content}\n\`\`\`` : content;
  return json(200, { model: body.model, choices: [{ message: { content: text } }], usage: { prompt_tokens: 40, completion_tokens: 10 } });
};

let spy: ReturnType<typeof vi.spyOn>;
beforeAll(async () => {
  spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const ai = ['https://api.openai.com/v1', 'https://generativelanguage.googleapis.com/v1beta/openai', 'https://api.grok.com/v1', 'https://api.llama.com/compat/v1', 'https://api.groq.com/openai/v1', 'http://ollama.test:11434/v1'].find((b) => url.startsWith(b));
    if (!ai) return realFetch(input, init);
    if (url === 'https://api.grok.com/v1/stt') {
      calls.push({ url, body: [...(init!.body as FormData).keys()] });
      return json(200, { text: 'Do you have a room today?', duration: 2 });
    }
    const body = init?.body && typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ url, body });
    // An OpenAI account with no credits left (what OpenAI really answers).
    if (String((init?.headers as Record<string, string> | undefined)?.Authorization ?? '').includes('nocredit')) {
      return json(429, { error: { message: 'You have no credits remaining. Add credits to continue using the API at https://platform.openai.com/settings/organization/billing/.', type: 'insufficient_quota', code: 'insufficient_quota' } });
    }
    // How xAI answers a wrong key (400, not 401) and an account without credit (403).
    if (url.startsWith('https://api.grok.com') && String((init?.headers as Record<string, string>).Authorization).includes('wrong')) return json(400, { code: 'invalid-argument', error: 'Incorrect API key provided. You can obtain an API key from https://console.x.ai.' });
    if (url.startsWith('https://api.grok.com') && String((init?.headers as Record<string, string>).Authorization).includes('nomoney')) return json(403, { code: 'forbidden', error: "Your newly created team doesn't have any credits or licenses yet." });
    // A provider that is down right now (temporary outage).
    if (String((init?.headers as Record<string, string> | undefined)?.Authorization ?? '').includes('outage')) return json(503, { error: { message: 'The server is overloaded. Please try again later.' } });
    if (url.endsWith('/models')) return json(200, { data: [{ id: 'm1' }] });
    if (url.endsWith('/embeddings')) return json(200, { data: (body.input as string[]).map((t, index) => ({ index, embedding: fakeEmbed(t) })), usage: { total_tokens: 3 } });
    // A model Google has retired for this key.
    if (body?.model === 'gemini-gone') return json(404, { error: { message: 'This model models/gemini-gone is no longer available.' } });
    if (url.endsWith('/chat/completions')) return chatResponse(url, body);
    return json(404, { error: { message: 'unexpected' } });
  });
  await registerAllJobs();
  startWorkers(['ai']);
});
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });

const waitFor = async (fn: () => Promise<boolean>, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 200)); }
  throw new Error('timeout');
};
const orgIdOf = async (token: string) => (await request(app).get('/api/v1/auth/me').set(auth(token))).body.data.organization.id as string;
const connect = (token: string, provider: string, apiKey: string, config: Record<string, unknown> = {}) => request(app).put(`/api/v1/integrations/${provider}`).set(auth(token)).send({ credentials: { apiKey }, config }).expect(200);
const setAi = (token: string, ai: Record<string, unknown>) => request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { ai } }).expect(200);
const chatCalls = (from: number) => calls.slice(from).filter((c) => c.url.endsWith('/chat/completions'));

describe('retired models', () => {
  it('moves saved connections off retired Gemini models', () => {
    expect(currentGeminiModel('gemini-2.5-flash')).toBe('gemini-3.5-flash-lite');
    expect(currentGeminiModel('gemini-2.5-pro')).toBe('gemini-3.5-flash');
    expect(currentGeminiModel('gemini-3.5-flash')).toBe('gemini-3.5-flash');
    expect(currentGeminiModel('gemini-2.5-flash-image')).toBe('gemini-2.5-flash-image');
  });
  it('says so on Save & test, and answers with the next connected AI meanwhile', async () => {
    const { token } = await registerOrg();
    const r = await request(app).put('/api/v1/integrations/gemini').set(auth(token)).send({ credentials: { apiKey: 'AIza-test-key-abcdefghijk' }, config: { chatModel: 'gemini-gone' } });
    expect(r.body.data.test).toMatchObject({ ok: false });
    expect(r.body.data.test.message).toMatch(/no longer available/);
    // Retired after it was connected: still marked connected, so it is tried first.
    await IntegrationModel.updateOne({ organizationId: await orgIdOf(token), provider: 'gemini' }, { status: 'connected' });
    await connect(token, 'openai_compatible', 'gsk-test-key-abcdefghijk', { baseUrl: 'https://api.groq.com/openai/v1', chatModel: 'llama' });
    await setAi(token, { provider: 'gemini' });
    const from = calls.length;
    const { content, provider } = await chat(await orgIdOf(token), [{ role: 'user', content: 'Hello' }]);
    expect(content).toBeTruthy();
    expect(provider).toBe('openai_compatible');
    expect(chatCalls(from).map((c) => c.body.model)).toEqual(['gemini-gone', 'llama']);
  });
});

describe('helpers', () => {
  it('reads JSON wrapped in a code fence or a sentence', () => {
    expect(parseJson<{ a: number }>('```json\n{"a":1}\n```').a).toBe(1);
    expect(parseJson<{ a: number }>('Here you go: {"a":2} hope it helps').a).toBe(2);
  });
  it('masks personal details but keeps prices', () => {
    const t = maskPersonal('Hi Ram, call 984-123-4567 or mail ram@x.com. Price is Rs 15000.', ['Ram', 'Sharma']);
    expect(t).toBe('Hi [name], call [number] or mail [email]. Price is Rs 15000.');
    expect(usefulAnswer('ok thanks')).toBe(false);
    expect(usefulAnswer('Yes, we deliver to Pokhara in 2 days.')).toBe(true);
  });
});

describe('choosing the AI', () => {
  it('uses Gemini when chosen, and Meta AI just for customer replies', async () => {
    const { token } = await registerOrg();
    await connect(token, 'openai', 'sk-test-abcdefghijklmnop');
    await connect(token, 'gemini', 'AIza-test-key-abcdefghijklmnop');
    await setAi(token, { provider: 'gemini' });

    let p = (await request(app).get('/api/v1/ai/providers').set(auth(token))).body.data;
    expect(p.jobs.reply.provider).toBe('gemini');
    expect(p.jobs.embed).toMatchObject({ provider: 'gemini', model: 'gemini-embedding-001' });
    expect(p.jobs.transcribe.provider).toBe('gemini');
    expect(p.available.map((a: { provider: string }) => a.provider).sort()).toEqual(['gemini', 'openai']);

    const from = calls.length;
    await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'Do you have parking for guests?' }).expect(200);
    const chats = chatCalls(from);
    expect(chats.length).toBe(2); // understand, then answer
    for (const c of chats) {
      expect(c.url.startsWith('https://generativelanguage.googleapis.com/v1beta/openai')).toBe(true);
      expect(c.body).toMatchObject({ model: 'gemini-3.5-flash-lite', reasoning_effort: 'low', response_format: { type: 'json_object' } });
    }

    // Meta AI writes customer replies; everything else stays on Gemini.
    await connect(token, 'meta_ai', 'LLM|test-key-abcdefghijk');
    await setAi(token, { replyProvider: 'meta_ai' });
    p = (await request(app).get('/api/v1/ai/providers').set(auth(token))).body.data;
    expect(p.jobs.reply.provider).toBe('meta_ai');
    expect(p.jobs.chat.provider).toBe('gemini');
    expect(p.jobs.embed.provider).toBe('gemini');
  });

  it('OpenAI out of credits: knowledge is still saved, and another connected AI takes over', async () => {
    const { token } = await registerOrg();
    await connect(token, 'openai', 'sk-nocredit-abcdefghijklmnop');
    const docs = () => request(app).get('/api/v1/knowledge-base').set(auth(token)).then((r) => r.body.data as { title: string; status: string; embeddingModel?: string; error?: string }[]);

    // Only OpenAI, with no credits: saved for word search instead of failing (and not retried 3 times).
    const from = calls.length;
    await request(app).post('/api/v1/knowledge-base/text').set(auth(token)).send({ title: 'Rooms', text: 'A deluxe room costs Rs 3500 per night including breakfast.' }).expect(201);
    await waitFor(async () => (await docs()).some((d) => d.title === 'Rooms' && d.status === 'ready'));
    expect((await docs()).find((d) => d.title === 'Rooms')).toMatchObject({ status: 'ready', embeddingModel: 'none' });
    expect(calls.slice(from).filter((c) => c.url.endsWith('/embeddings')).length).toBe(1);

    // Gemini connected too: the auto-reply and knowledge move to it.
    await connect(token, 'gemini', 'AIza-test-key-abcdefghijklmnop');
    const before = calls.length;
    const r = await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'How much is a deluxe room per night?' });
    expect(r.status).toBe(200);
    expect(r.body.data.reply).toContain('Rs 3500');
    expect(chatCalls(before).some((c) => c.url.startsWith('https://generativelanguage.googleapis.com'))).toBe(true);
    await request(app).post('/api/v1/knowledge-base/text').set(auth(token)).send({ title: 'Parking', text: 'Guests can park for free behind the hotel building.' }).expect(201);
    await waitFor(async () => (await docs()).some((d) => d.title === 'Parking' && d.status === 'ready'));
    expect((await docs()).find((d) => d.title === 'Parking')!.embeddingModel).toBe('gemini-embedding-001');
  });

  it('works with Meta AI alone: understands first, then finds knowledge by words', async () => {
    const { token } = await registerOrg();
    await connect(token, 'meta_ai', 'LLM|test-key-abcdefghijk');
    const p = (await request(app).get('/api/v1/ai/providers').set(auth(token))).body.data;
    expect(p.jobs.reply.provider).toBe('meta_ai');
    expect(p.jobs.embed).toBeNull(); // no knowledge-search model at Meta: word search instead
    expect(p.jobs.transcribe).toBeNull();

    const kb = await request(app).post('/api/v1/knowledge-base/text').set(auth(token)).send({ title: 'Rooms', text: 'A deluxe room costs Rs 3500 per night including breakfast. Check-in is from 2 pm.' });
    expect(kb.status).toBe(201);
    await waitFor(async () => (await request(app).get('/api/v1/knowledge-base').set(auth(token))).body.data[0]?.status === 'ready');

    const from = calls.length;
    const r = await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'room ko kati parcha?' });
    expect(r.status).toBe(200);
    // The raw message shares no words with the knowledge; the understood question ("room price per night") finds it.
    expect(r.body.data.reply).toContain('Rs 3500');
    expect(r.body.data.analysis).toMatchObject({ language: 'Nepali (romanized)', questions: ['What is the price of a room per night?'] });
    expect(r.body.data.escalate).toBe(false);
    const chats = chatCalls(from);
    expect(chats.every((c) => c.url.startsWith('https://api.llama.com/compat/v1') && !c.body.response_format)).toBe(true);
    expect(String(chats[0]!.body.messages[0].content)).toContain('first step of the customer support assistant');
    expect(String(chats[1]!.body.messages[0].content)).toContain('Reply in: Nepali (romanized)');
  });

  it('works with another OpenAI-compatible AI (Groq) and with Ollama, which also does knowledge search', async () => {
    const { token } = await registerOrg();
    await request(app).put('/api/v1/integrations/openai_compatible').set(auth(token)).send({ credentials: { apiKey: 'gsk_test_key_123' }, config: { baseUrl: 'https://api.groq.com/openai/v1', chatModel: 'llama-3.3-70b-versatile' } }).expect(200);
    let p = (await request(app).get('/api/v1/ai/providers').set(auth(token))).body.data;
    expect(p.jobs.reply).toMatchObject({ provider: 'openai_compatible', model: 'llama-3.3-70b-versatile' });
    let from = calls.length;
    const r = await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'Do you deliver to Pokhara?' });
    expect(r.status).toBe(200);
    const chats = chatCalls(from);
    // JSON is asked for in the instructions (not every OpenAI-compatible host supports response_format).
    expect(chats.length).toBeGreaterThan(0);
    expect(chats.every((c) => c.url.startsWith('https://api.groq.com/openai/v1') && !c.body.response_format)).toBe(true);

    // Ollama: no key needed; it becomes the knowledge-search AI because it has an embedding model.
    await request(app).put('/api/v1/integrations/ollama').set(auth(token)).send({ credentials: {}, config: { baseUrl: 'http://ollama.test:11434/v1', chatModel: 'm1', embeddingModel: 'm1' } }).expect(200);
    p = (await request(app).get('/api/v1/ai/providers').set(auth(token))).body.data;
    expect(p.jobs.embed).toMatchObject({ provider: 'ollama', model: 'm1' });
    await setAi(token, { replyProvider: 'ollama' });
    from = calls.length;
    await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'Are you open on Sunday?' }).expect(200);
    expect(chatCalls(from).every((c) => c.url.startsWith('http://ollama.test:11434/v1'))).toBe(true);
  });

  it('a provider that is down: the reply is written by the next connected AI at once', async () => {
    const { token } = await registerOrg();
    await connect(token, 'openai', 'sk-outage-abcdefghijklmnop');
    await connect(token, 'gemini', 'AIza-test-key-abcdefghijklmnop');
    const from = calls.length;
    const r = await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'Do you have parking for guests?' });
    expect(r.status).toBe(200);
    const chats = chatCalls(from);
    expect(chats.some((c) => c.url.startsWith('https://api.openai.com'))).toBe(true);
    expect(chats.at(-1)!.url.startsWith('https://generativelanguage.googleapis.com')).toBe(true);
  });

  it('a provider that is down with nothing else connected still fails (so the job retries)', async () => {
    const { token } = await registerOrg();
    await connect(token, 'openai', 'sk-outage-abcdefghijklmnop');
    const r = await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'Do you have parking for guests?' });
    expect(r.status).toBe(502);
  });

  it('a reply to a campaign is answered knowing what the campaign said', async () => {
    const { token } = await registerOrg();
    await connect(token, 'openai', 'sk-test-abcdefghijklmnop');
    const orgId = await orgIdOf(token);
    await WhatsAppTemplateModel.create({ organizationId: orgId, name: 'dashain_offer', language: 'en', category: 'MARKETING', status: 'APPROVED', bodyVariableCount: 1, components: [
      { type: 'HEADER', format: 'TEXT', text: 'Dashain sale' },
      { type: 'BODY', text: 'Hi {{1}}, all deluxe rooms are 20% off this week.' },
      { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Book now' }] },
    ] });
    const customer = await CustomerModel.create({ organizationId: orgId, fullName: 'Sita Rai', phone: '+9779800000001' });
    const convo = await ConversationModel.create({ organizationId: orgId, customerId: customer._id, channel: 'whatsapp' });
    const base = { organizationId: orgId, conversationId: convo._id, customerId: customer._id, channel: 'whatsapp' as const };
    await MessageModel.create({ ...base, direction: 'outbound', source: 'campaign', type: 'template', status: 'delivered', template: { name: 'dashain_offer', language: 'en', components: [{ type: 'body', parameters: [{ type: 'text', text: 'Sita' }] }] } });
    await MessageModel.create({ ...base, direction: 'inbound', type: 'text', body: 'Is this for 3 nights too?' });

    const from = calls.length;
    await request(app).post(`/api/v1/ai/support/conversations/${convo._id}/draft`).set(auth(token)).expect(200);
    const answer = chatCalls(from).at(-1)!.body.messages as { role: string; content: string }[];
    const shown = answer.find((m) => m.role === 'assistant')?.content ?? '';
    expect(shown).toContain('(Campaign message) Dashain sale');
    expect(shown).toContain('Hi Sita, all deluxe rooms are 20% off this week.');
    expect(shown).toContain('[Buttons: Book now]');
  });

  it('can skip the understanding step', async () => {
    const { token } = await registerOrg();
    await connect(token, 'openai', 'sk-test-abcdefghijklmnop');
    await setAi(token, { analyzeFirst: false });
    const from = calls.length;
    const r = await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'Do you have parking?' }).expect(200);
    expect(chatCalls(from)).toHaveLength(1);
    expect(r.body.data.analysis).toBeUndefined();
  });
});

describe('learning from chats', () => {
  it('learns how the team answered, hides personal details, and uses it for new questions', async () => {
    const { token } = await registerOrg();
    const orgId = await orgIdOf(token);
    await connect(token, 'openai', 'sk-test-abcdefghijklmnop');
    const customer = await CustomerModel.create({ organizationId: orgId, fullName: 'Ram Sharma' });
    const c = await ConversationModel.create({ organizationId: orgId, customerId: customer._id, channel: 'whatsapp' });
    const base = Date.now() - 3600_000;
    const msg = (direction: 'inbound' | 'outbound', body: string, i: number) => MessageModel.create({ organizationId: orgId, conversationId: c._id, customerId: customer._id, channel: 'whatsapp', direction, source: direction === 'inbound' ? 'customer' : 'agent', body, createdAt: new Date(base + i * 1000) });
    await msg('inbound', 'Do you deliver to Pokhara? My number is 9841234567', 1);
    await msg('outbound', 'Yes Ram, we deliver to Pokhara in 2 days.', 2);
    await msg('inbound', 'ok thanks', 3);
    await msg('outbound', 'You are welcome!', 4); // too short to learn from

    expect(await learnFromChats(orgId)).toMatchObject({ learned: 1 });
    expect(await learnFromChats(orgId)).toMatchObject({ checked: 0, learned: 0 }); // nothing new
    const m = await ChatMemoryModel.findOne({ organizationId: orgId }).lean();
    expect(m!.question).toBe('Do you deliver to Pokhara? My number is [number]');
    expect(m!.answer).toBe('Yes [name], we deliver to Pokhara in 2 days.');
    expect((await request(app).get('/api/v1/chat-memory').set(auth(token))).body.data).toMatchObject({ enabled: true, total: 1, embedded: 1 });

    const r = await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'can you deliver to pokhara?' }).expect(200);
    expect(r.body.data.reply).toBe('Yes, we deliver to Pokhara in 2 days.');
    expect(r.body.data.sources.some((s: { type?: string }) => s.type === 'memory')).toBe(true);

    // Another business never sees it.
    const other = await registerOrg();
    expect((await request(app).get('/api/v1/chat-memory').set(auth(other.token))).body.data.total).toBe(0);

    // Turned off: nothing is learned or used; "forget" removes everything.
    await setAi(token, { learnFromChats: false });
    expect(await learnFromChats(orgId)).toMatchObject({ skipped: 'disabled' });
    expect((await request(app).delete('/api/v1/chat-memory').set(auth(token)).expect(200)).body.data.deleted).toBe(1);
  });
});

describe('Grok', () => {
  const put = (token: string, apiKey: string) => request(app).put('/api/v1/integrations/grok').set(auth(token)).send({ credentials: { apiKey }, config: {} });

  it('explains a wrong key, an account without credit, and a key of another company', async () => {
    const { token } = await registerOrg();
    expect((await put(token, 'xai-wrong-abcdefghijk')).body.data.test).toMatchObject({ ok: false, message: expect.stringContaining('Incorrect API key') });
    expect((await put(token, 'xai-nomoney-abcdefghijk')).body.data.test).toMatchObject({ ok: false, message: expect.stringContaining('no credit') });
    const groq = await put(token, 'gsk_abcdefghijklmnop');
    expect(groq.status).toBe(400);
    expect(JSON.stringify(groq.body)).toContain('Groq');
  });

  it('answers customers with quick thinking, and reads the whole knowledge base without a search AI', async () => {
    const { token } = await registerOrg();
    expect((await put(token, 'xai-test-key-abcdefghijk')).body.data.test).toMatchObject({ ok: true });
    const p = (await request(app).get('/api/v1/ai/providers').set(auth(token))).body.data;
    expect(p.jobs).toMatchObject({ reply: { provider: 'grok', model: 'grok-4.7' }, vision: { provider: 'grok' }, transcribe: { provider: 'grok' }, embed: null });

    await request(app).post('/api/v1/knowledge-base/text').set(auth(token)).send({ title: 'House rules', text: 'Vehicles stay in the yard behind the building at no cost.' }).expect(201);
    await waitFor(async () => (await request(app).get('/api/v1/knowledge-base').set(auth(token))).body.data[0]?.status === 'ready');
    const from = calls.length;
    // Shares no word with the text: a word search alone would hand this to the team.
    const r = await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'Is there parking?' }).expect(200);
    expect(r.body.data).toMatchObject({ reply: 'Yes, guests can park free of charge.', escalate: false });
    expect(r.body.data.sources[0]).toMatchObject({ title: 'House rules' });
    const chats = chatCalls(from);
    expect(chats).toHaveLength(2);
    for (const c of chats) {
      expect(c.url.startsWith('https://api.grok.com/v1')).toBe(true);
      expect(c.body).toMatchObject({ reasoning_effort: 'low', response_format: { type: 'json_object' } });
      expect(c.body.max_tokens).toBeUndefined();
      expect(c.body.max_completion_tokens).toBeGreaterThan(0);
    }
    // Nothing written about it: still goes to the team.
    expect((await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'Can I bring my elephant?' })).body.data.escalate).toBe(true);
  });

  it('is the reply brain when chosen; another AI takes over if its key stops working or credit runs out', async () => {
    for (const key of ['xai-wrong-abcdefghijk', 'xai-nomoney-abcdefghijk']) {
      const { token } = await registerOrg();
      const orgId = await orgIdOf(token);
      await connect(token, 'gemini', 'AIza-test-key-abcdefghijklmnop');
      await put(token, key);
      await IntegrationModel.updateOne({ organizationId: orgId, provider: 'grok' }, { status: 'connected' });
      await setAi(token, { replyProvider: 'grok' });
      expect((await chat(orgId, [{ role: 'user', content: 'Hello' }], { purpose: 'reply' })).provider).toBe('gemini');
    }
  });

  it('writes down voice notes, but Gemini or OpenAI does it when connected', async () => {
    const { token } = await registerOrg();
    const orgId = await orgIdOf(token);
    await put(token, 'xai-test-key-abcdefghijk').expect(200);
    const from = calls.length;
    expect(await transcribe(orgId, Buffer.from('audio'), 'voice.ogg', 'audio/ogg')).toMatchObject({ text: 'Do you have a room today?' });
    expect(calls.slice(from).find((c) => c.url.endsWith('/stt'))!.body).toEqual(['model', 'file']); // the file must come last
    await connect(token, 'gemini', 'AIza-test-key-abcdefghijklmnop');
    await setAi(token, { provider: 'grok' });
    expect((await request(app).get('/api/v1/ai/providers').set(auth(token))).body.data.jobs.transcribe.provider).toBe('gemini');
  });

  it('reads all past chats as soon as it is connected, and older knowledge when a search AI is added', async () => {
    const { token } = await registerOrg();
    const orgId = await orgIdOf(token);
    const customer = await CustomerModel.create({ organizationId: orgId, fullName: 'Sita Rai' });
    const c = await ConversationModel.create({ organizationId: orgId, customerId: customer._id, channel: 'email' });
    const old = Date.now() - 200 * 86_400_000;
    const msg = (direction: 'inbound' | 'outbound', body: string, i: number) => MessageModel.create({ organizationId: orgId, conversationId: c._id, customerId: customer._id, channel: 'email', direction, source: direction === 'inbound' ? 'customer' : 'agent', body, createdAt: new Date(old + i * 1000) });
    await msg('inbound', 'Do you deliver to Pokhara?', 1);
    await msg('outbound', 'Yes, we deliver to Pokhara in 2 days.', 2);
    await request(app).post('/api/v1/knowledge-base/text').set(auth(token)).send({ title: 'Rooms', text: 'A deluxe room costs Rs 3500 per night including breakfast.' }).expect(201);

    await put(token, 'xai-test-key-abcdefghijk').expect(200); // nothing else is pressed
    await waitFor(async () => (await ChatMemoryModel.countDocuments({ organizationId: orgId })) === 1);
    const r = await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'do you deliver to pokhara' }).expect(200);
    expect(r.body.data.sources.some((s: { type?: string }) => s.type === 'memory')).toBe(true);

    await connect(token, 'gemini', 'AIza-test-key-abcdefghijklmnop');
    await waitFor(async () => {
      const p = (await request(app).get('/api/v1/ai/providers').set(auth(token))).body.data;
      return p.jobs.embed?.provider === 'gemini' && p.relearn.knowledge === 0 && (await request(app).get('/api/v1/chat-memory').set(auth(token))).body.data.embedded === 1;
    });
  });
});
