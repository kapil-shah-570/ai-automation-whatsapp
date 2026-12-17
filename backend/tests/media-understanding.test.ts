import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { ConversationModel } from '../src/modules/conversations/conversation.model';
import { MessageModel } from '../src/modules/conversations/message.model';

const realFetch = globalThis.fetch;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const embedOf = (t: string) => { const v = new Array(32).fill(0); for (const w of t.toLowerCase().match(/[a-z]+/g) ?? []) if (w.length > 3) v[crypto.createHash('md5').update(w).digest()[0]! % 32] += 1; return v; };
const transcriptions: string[] = [];
const visionCalls: unknown[] = [];
const sent: string[] = [];
const MEDIA: Record<string, { mime: string; bytes: Buffer }> = {
  'media-voice': { mime: 'audio/ogg; codecs=opus', bytes: Buffer.from('OggS-fake-voice') },
  'media-photo': { mime: 'image/jpeg', bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]) },
  'media-doc': { mime: 'text/plain', bytes: Buffer.from('Order #A-1029: 2x blue mugs. Please confirm delivery date.') },
  'media-huge': { mime: 'audio/ogg', bytes: Buffer.alloc(10) },
};

/** Test doubles for OpenAI and the Meta Graph / media CDN only. */
const mock = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith('https://api.openai.com/v1')) {
    if (url.endsWith('/models')) return json(200, { data: [] });
    if (url.endsWith('/audio/transcriptions')) {
      const form = init!.body as FormData;
      transcriptions.push(String(form.get('model')));
      return json(200, { text: 'Hello, how long does delivery to Pokhara take?' });
    }
    const body = JSON.parse(String(init!.body));
    if (url.endsWith('/embeddings')) return json(200, { data: (body.input as string[]).map((t, index) => ({ index, embedding: embedOf(t) })), usage: { total_tokens: 1 } });
    const system = String(body.messages[0].content);
    if (system.includes('Describe the photo')) {
      visionCalls.push(body.messages[1].content);
      return json(200, { model: 'gpt-4o-mini', choices: [{ message: { content: JSON.stringify({ description: 'A cracked blue coffee mug in its box.', visible_text: 'ORDER A-1029' }) } }] });
    }
    const user = String(body.messages.at(-1).content);
    const reply = `Got it: ${user.slice(0, 160)}`;
    return json(200, { model: 'gpt-4o-mini', choices: [{ message: { content: JSON.stringify({ reply, intent: 'delivery', confidence: 0.9, escalate: false, used_sources: [1] }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  }
  if (url.startsWith('https://graph.facebook.com')) {
    const id = url.split('?')[0]!.split('/').pop()!;
    if (MEDIA[id]) return json(200, { url: `https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=${id}`, mime_type: MEDIA[id]!.mime, file_size: id === 'media-huge' ? 50 * 1024 * 1024 : MEDIA[id]!.bytes.length });
    if (url.endsWith('/messages')) {
      const b = JSON.parse(String(init!.body));
      if (b.text?.body) sent.push(b.text.body);
      return json(200, { messages: [{ id: `wamid.${crypto.randomUUID()}` }] });
    }
    return json(200, { data: [] });
  }
  if (url.startsWith('https://lookaside.fbsbx.com/')) {
    const id = new URL(url).searchParams.get('mid')!;
    return new Response(new Uint8Array(MEDIA[id]!.bytes), { status: 200 });
  }
  return realFetch(input, init);
});

const waitFor = async (fn: () => Promise<boolean>, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 200)); }
  throw new Error('timeout');
};

let spy: ReturnType<typeof mock>;
beforeAll(async () => { spy = mock(); await registerAllJobs(); startWorkers(['ai', 'whatsapp', 'notifications']); });
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });

const setup = async () => {
  const org = await registerOrg();
  await request(app).put('/api/v1/integrations/openai').set(auth(org.token)).send({ credentials: { apiKey: 'sk-test-abcdefghijklmnop' }, config: {} }).expect(200);
  const kb = await request(app).post('/api/v1/knowledge-base/text').set(auth(org.token)).send({ title: 'Delivery', text: 'Delivery to Pokhara takes 2 days. Damaged items are replaced free of charge.' });
  await waitFor(async () => (await request(app).get('/api/v1/knowledge-base').set(auth(org.token))).body.data.find((d: { _id: string }) => d._id === kb.body.data._id)?.status === 'ready');
  await request(app).patch('/api/v1/organizations/current').set(auth(org.token)).send({ settings: { ai: { autoReplyEnabled: true, confidenceThreshold: 0.3 } } }).expect(200);
  const secret = `secret-${crypto.randomUUID()}`;
  const pnid = String(Math.floor(Math.random() * 1e12));
  await request(app).put('/api/v1/integrations/whatsapp').set(auth(org.token)).send({ credentials: { accessToken: 'EAAG-test-token-abcdefghijk', appSecret: secret }, config: { phoneNumberId: pnid, wabaId: '1' } }).expect(200);
  const from = `9779${Math.floor(1e8 + Math.random() * 8e8)}`;
  const hook = (message: Record<string, unknown>) => {
    const id = `wamid.in.${crypto.randomUUID()}`;
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'w', changes: [{ field: 'messages', value: { metadata: { phone_number_id: pnid }, contacts: [{ wa_id: from, profile: { name: 'Sita' } }], messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), ...message }] } }] }] });
    return request(app).post('/api/v1/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`).send(body).expect(200).then(() => id);
  };
  const orgId = (await request(app).get('/api/v1/auth/me').set(auth(org.token))).body.data.organization.id as string;
  const convo = async () => { let c: { _id: unknown } | null = null; await waitFor(async () => !!(c = await ConversationModel.findOne({ organizationId: orgId, channel: 'whatsapp' }).lean())); return String(c!._id); };
  return { ...org, hook, convo };
};

describe('AI understands every kind of WhatsApp message', () => {
  it('transcribes a voice note, stores the transcript and answers it', async () => {
    const { hook, convo } = await setup();
    const id = await hook({ type: 'audio', audio: { id: 'media-voice', mime_type: 'audio/ogg; codecs=opus', voice: true } });
    const cid = await convo();
    await waitFor(async () => !!(await MessageModel.findOne({ conversationId: cid, source: 'ai', status: 'sent' })));
    const inbound = await MessageModel.findOne({ providerMessageId: id }).lean();
    expect(inbound!.media?.transcript).toBe('Hello, how long does delivery to Pokhara take?');
    const reply = await MessageModel.findOne({ conversationId: cid, source: 'ai' }).lean();
    expect(reply!.body).toContain('(Voice message) Hello, how long does delivery to Pokhara take?');
    expect(transcriptions.at(-1)).toBe('whisper-1');
    expect((await ConversationModel.findById(cid).lean())!.mode).toBe('ai'); // answered, not handed to a human
  });

  it('describes a photo with vision (caption + visible text) and answers it', async () => {
    const { hook, convo } = await setup();
    const id = await hook({ type: 'image', image: { id: 'media-photo', mime_type: 'image/jpeg', caption: 'it arrived like this' } });
    const cid = await convo();
    await waitFor(async () => !!(await MessageModel.findOne({ conversationId: cid, source: 'ai', status: 'sent' })));
    const inbound = await MessageModel.findOne({ providerMessageId: id }).lean();
    expect(inbound!.media?.description).toContain('cracked blue coffee mug');
    expect(inbound!.media?.description).toContain('ORDER A-1029');
    const parts = visionCalls.at(-1) as { type: string; image_url?: { url: string } }[];
    expect(parts.find((p) => p.type === 'image_url')!.image_url!.url.startsWith('data:image/jpeg;base64,')).toBe(true);
    const reply = await MessageModel.findOne({ conversationId: cid, source: 'ai' }).lean();
    expect(reply!.body).toContain('caption: "it arrived like this"');
  });

  it('reads a text document, answers contact cards, and stays silent on a lone reaction', async () => {
    const { hook, convo } = await setup();
    await hook({ type: 'document', document: { id: 'media-doc', mime_type: 'text/plain', filename: 'order.txt' } });
    const cid = await convo();
    await waitFor(async () => (await MessageModel.countDocuments({ conversationId: cid, source: 'ai', status: 'sent' })) === 1);
    const r1 = await MessageModel.findOne({ conversationId: cid, source: 'ai' }).lean();
    expect(r1!.body).toContain('Document "order.txt"');
    expect(r1!.body).toContain('Order #A-1029');

    await hook({ type: 'contacts', contacts: [{ name: { formatted_name: 'Hari Bahadur' }, phones: [{ phone: '+977 9800000000' }] }] });
    await waitFor(async () => (await MessageModel.countDocuments({ conversationId: cid, source: 'ai', status: 'sent' })) === 2);
    const card = await MessageModel.findOne({ conversationId: cid, type: 'contacts' }).lean();
    expect(card!.body).toBe('Shared contact: Hari Bahadur, +977 9800000000');

    const reactionId = await hook({ type: 'reaction', reaction: { message_id: 'wamid.x', emoji: '👍' } });
    await waitFor(async () => !!(await MessageModel.findOne({ providerMessageId: reactionId })));
    await new Promise((r) => setTimeout(r, 8000)); // past the 6 s coalescing delay
    expect(await MessageModel.countDocuments({ conversationId: cid, source: 'ai' })).toBe(2);
    expect((await ConversationModel.findById(cid).lean())!.mode).toBe('ai');
  }, 40000);

  it('hands over to a human when a file is too large to read', async () => {
    const { hook, convo } = await setup();
    await hook({ type: 'audio', audio: { id: 'media-huge', mime_type: 'audio/ogg' } });
    const cid = await convo();
    await waitFor(async () => (await ConversationModel.findById(cid).lean())?.mode === 'human');
    expect((await ConversationModel.findById(cid).lean())!.escalated?.reason).toMatch(/could not read/);
    expect(await MessageModel.countDocuments({ conversationId: cid, source: 'ai', body: { $regex: /^Got it/ } })).toBe(0);
  });
});
