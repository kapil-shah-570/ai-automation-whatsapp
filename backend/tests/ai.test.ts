import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import JSZip from 'jszip';
import { app, registerOrg, auth } from './helpers';
import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { ConversationModel } from '../src/modules/conversations/conversation.model';
import { MessageModel } from '../src/modules/conversations/message.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { chunkText } from '../src/modules/knowledge-base/extract';
import { matchEscalationKeyword } from '../src/modules/ai/support.service';

const realFetch = globalThis.fetch;
const STOP = new Set(['the', 'a', 'an', 'is', 'are', 'to', 'of', 'and', 'or', 'do', 'you', 'your', 'we', 'our', 'what', 'in', 'on', 'for', 'i', 'my', 'can', 'it', 'at', 'from', 'with']);
/** Deterministic bag-of-words embedding so retrieval behaves meaningfully in tests. */
const fakeEmbed = (text: string) => {
  const v = new Array(64).fill(0);
  for (const w of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    if (STOP.has(w)) continue;
    v[crypto.createHash('md5').update(w).digest()[0]! % 64] += 1;
  }
  return v;
};
const openaiCalls: { path: string; body: any }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
const graphCalls: { url: string; body?: any }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Test doubles for the OpenAI and Meta Graph HTTP APIs only. */
const mockProviders = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith('https://api.openai.com/v1')) {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    openaiCalls.push({ path: url.replace('https://api.openai.com/v1', ''), body });
    if (url.endsWith('/models')) return json(200, { data: [{ id: 'gpt-4o-mini' }] });
    if (url.endsWith('/embeddings')) return json(200, { data: (body.input as string[]).map((t, index) => ({ index, embedding: fakeEmbed(t) })), usage: { total_tokens: 10 } });
    if (url.endsWith('/chat/completions')) {
      const system = String(body.messages[0].content);
      const user = String(body.messages.at(-1).content);
      let content: Record<string, unknown>;
      if (system.startsWith('Summarize')) content = { summary: 'Customer asked about opening hours.', intent: 'opening_hours', sentiment: 'neutral', next_step: 'none' };
      else if (system.includes('(no relevant knowledge found)')) content = { reply: 'Let me connect you with a team member.', intent: 'unknown', confidence: 0.2, escalate: true, escalation_reason: 'Not covered by knowledge base', used_sources: [] };
      else {
        const first = system.split('KNOWLEDGE:')[1]!.split('\n').find((l) => l && !l.startsWith('['))!;
        content = { reply: first.trim(), intent: /refund/i.test(user) ? 'refund' : 'opening_hours', confidence: 0.92, escalate: false, escalation_reason: null, used_sources: [1] };
      }
      return json(200, { model: 'gpt-4o-mini', choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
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

const waitFor = async (fn: () => Promise<boolean>, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 200)); }
  throw new Error('timeout');
};

/** Minimal valid single-page PDF containing `text`. */
const makePdf = (text: string) => {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
};

let spy: ReturnType<typeof mockProviders>;
beforeAll(async () => { spy = mockProviders(); await registerAllJobs(); startWorkers(['ai', 'whatsapp', 'notifications']); });
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });

const setup = async () => {
  const org = await registerOrg();
  const c = await request(app).put('/api/v1/integrations/openai').set(auth(org.token)).send({ credentials: { apiKey: 'sk-test-abcdefghijklmnop' }, config: {} });
  return { ...org, connect: c };
};
const addText = async (token: string, title: string, text: string) => {
  const r = await request(app).post('/api/v1/knowledge-base/text').set(auth(token)).send({ title, text });
  expect(r.status).toBe(201);
  await waitFor(async () => (await request(app).get('/api/v1/knowledge-base').set(auth(token))).body.data.find((d: { _id: string }) => d._id === r.body.data._id)?.status === 'ready');
  return r.body.data._id as string;
};

describe('knowledge base', () => {
  it('chunks text on paragraph boundaries with overlap', () => {
    const paras = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} ${'lorem ipsum '.repeat(10)}`).join('\n\n');
    const chunks = chunkText(paras, 400, 50);
    expect(chunks.length).toBeGreaterThan(5);
    expect(chunks.every((c) => c.length <= 600)).toBe(true);
    expect(chunkText('   ')).toEqual([]);
  });

  it('connects OpenAI (secret hidden), ingests text and retrieves the relevant source', async () => {
    const { token, connect } = await setup();
    expect(connect.body.data.test.ok).toBe(true);
    expect(JSON.stringify(connect.body)).not.toContain('sk-test-abcdefghijklmnop');
    expect((await request(app).get('/api/v1/ai/status').set(auth(token))).body.data).toMatchObject({ configured: true, source: 'integration' });
    await addText(token, 'Store hours', 'Our opening hours are 9am to 6pm, Monday to Friday. We are closed on public holidays.');
    await addText(token, 'Shipping', 'Shipping to Pokhara takes three business days. Delivery fees depend on parcel weight.');
    const s = await request(app).post('/api/v1/knowledge-base/search').set(auth(token)).send({ query: 'opening hours monday' });
    expect(s.body.data[0].title).toBe('Store hours');
  });

  it('extracts text from uploaded DOCX and PDF files and rejects mismatched content', async () => {
    const { token } = await setup();
    const zip = new JSZip();
    zip.file('word/document.xml', '<w:document><w:body><w:p><w:r><w:t>Returns are accepted within thirty days with a receipt.</w:t></w:r></w:p></w:body></w:document>');
    const docx = await zip.generateAsync({ type: 'nodebuffer' });
    const up1 = await request(app).post('/api/v1/knowledge-base/upload').set(auth(token)).attach('file', docx, 'returns.docx');
    expect(up1.status).toBe(201);
    expect(up1.body.data.filePath).toBeUndefined();
    const up2 = await request(app).post('/api/v1/knowledge-base/upload').set(auth(token)).attach('file', makePdf('Warranty covers manufacturing defects for one year.'), 'warranty.pdf');
    expect(up2.status).toBe(201);
    await waitFor(async () => {
      const docs = (await request(app).get('/api/v1/knowledge-base').set(auth(token))).body.data as { status: string }[];
      return docs.length === 2 && docs.every((d) => d.status === 'ready');
    });
    const chunks = await request(app).get(`/api/v1/knowledge-base/${up2.body.data._id}/chunks`).set(auth(token));
    expect(chunks.body.data[0].text).toContain('Warranty covers manufacturing defects');
    expect(chunks.body.data[0].embedding).toBeUndefined();
    const fake = await request(app).post('/api/v1/knowledge-base/upload').set(auth(token)).attach('file', Buffer.from('MZ\x90\x00 not a pdf'), 'evil.pdf');
    expect(fake.status).toBe(400);
  });

  it('blocks URL sources that point at private or metadata addresses (SSRF)', async () => {
    const { token } = await setup();
    for (const url of ['http://127.0.0.1:4000/health', 'http://169.254.169.254/latest/meta-data', 'http://[::1]/', 'file:///etc/passwd', 'http://10.0.0.5/']) {
      const r = await request(app).post('/api/v1/knowledge-base/url').set(auth(token)).send({ url });
      expect(r.status, url).toBe(400);
    }
  });

  it('isolates knowledge between organizations', async () => {
    const a = await setup();
    const b = await setup();
    await addText(a.token, 'Secret pricing', 'Wholesale discount code is ALPHA-42 for partners only.');
    const s = await request(app).post('/api/v1/knowledge-base/search').set(auth(b.token)).send({ query: 'wholesale discount code' });
    expect(s.body.data).toEqual([]);
  });
});

describe('AI support', () => {
  it('matches escalation keywords on word boundaries', () => {
    expect(matchEscalationKeyword('I want a REFUND now', ['refund'])).toBe('refund');
    expect(matchEscalationKeyword('refundable deposit?', ['refund'])).toBeUndefined();
  });

  it('assistant answers with sources, escalates when knowledge is missing, records feedback and stats', async () => {
    const { token } = await setup();
    await addText(token, 'Store hours', 'Our opening hours are 9am to 6pm, Monday to Friday.');
    const a = await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'What are your opening hours?' });
    expect(a.status).toBe(200);
    expect(a.body.data.reply).toContain('9am to 6pm');
    expect(a.body.data.sources[0].title).toBe('Store hours');
    expect(a.body.data.escalate).toBe(false);
    const b = await request(app).post('/api/v1/ai/assistant/ask').set(auth(token)).send({ question: 'Do you sell rockets?' });
    expect(b.body.data.escalate).toBe(true);
    expect(b.body.data.confidence).toBeLessThanOrEqual(0.3);
    await request(app).post(`/api/v1/ai/interactions/${a.body.data.interactionId}/feedback`).set(auth(token)).send({ rating: 'up' }).expect(200);
    const stats = await request(app).get('/api/v1/ai/stats').set(auth(token));
    expect(stats.body.data.feedback.up).toBe(1);
    const ev = await request(app).post('/api/v1/ai/evaluate').set(auth(token)).send({ cases: [{ question: 'When are you open?', expected: ['9am'] }, { question: 'Do you sell rockets?', expected: [] }] });
    expect(ev.body.data.total).toBe(2);
  });

  it('auto-replies on WhatsApp when enabled, escalates on keywords, drafts and summarizes', async () => {
    const { token } = await setup();
    await addText(token, 'Store hours', 'Our opening hours are 9am to 6pm, Monday to Friday.');
    await request(app).patch('/api/v1/organizations/current').set(auth(token)).send({ settings: { ai: { autoReplyEnabled: true, confidenceThreshold: 0.6 } } }).expect(200);
    const secret = 'app-secret-ai-test';
    const pnid = String(Math.floor(Math.random() * 1e12));
    await request(app).put('/api/v1/integrations/whatsapp').set(auth(token)).send({ credentials: { accessToken: 'EAAG-test-token-abcdefghijk', appSecret: secret }, config: { phoneNumberId: pnid, wabaId: '1' } }).expect(200);
    const from = `9779${Math.floor(1e8 + Math.random() * 8e8)}`;
    const hook = (text: string) => {
      const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'w', changes: [{ field: 'messages', value: { metadata: { phone_number_id: pnid }, contacts: [{ wa_id: from, profile: { name: 'Ram' } }], messages: [{ from, id: `wamid.in.${crypto.randomUUID()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }] });
      return request(app).post('/api/v1/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`).send(body);
    };
    await hook('What are your opening hours?').expect(200);
    let convo: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    await waitFor(async () => !!(convo = await ConversationModel.findOne({ lastInboundAt: { $ne: null }, organizationId: (await request(app).get('/api/v1/auth/me').set(auth(token))).body.data.organization.id }).lean()));
    await waitFor(async () => !!(await MessageModel.findOne({ conversationId: convo._id, source: 'ai', status: 'sent' })));
    const aiMsg = await MessageModel.findOne({ conversationId: convo._id, source: 'ai' }).lean();
    expect(aiMsg!.body).toContain('9am to 6pm');
    expect(aiMsg!.ai?.confidence).toBeGreaterThanOrEqual(0.6);
    expect(graphCalls.some((c) => c.body?.text?.body?.includes('9am to 6pm'))).toBe(true);

    await hook('I want a refund for my order').expect(200);
    await waitFor(async () => (await ConversationModel.findById(convo._id).lean())?.mode === 'human');
    const after = await ConversationModel.findById(convo._id).lean();
    expect(after!.escalated?.reason).toMatch(/refund/i);
    await waitFor(async () => !!(await NotificationModel.exists({ organizationId: convo.organizationId, category: 'conversations' })));
    // No AI answer to the escalated message: only the one hand-off message, and the question is flagged for the team.
    await waitFor(async () => (await MessageModel.countDocuments({ conversationId: convo._id, source: 'ai' })) === 2);
    const handoff = await MessageModel.findOne({ conversationId: convo._id, source: 'ai' }).sort({ _id: -1 }).lean();
    expect(handoff!.body).toBe('Please wait a moment while I connect you with our team.');
    const flagged = await MessageModel.findById(after!.escalated!.messageId).lean();
    expect(flagged!.body).toMatch(/refund/);
    expect(flagged!.needsHuman?.reason).toMatch(/refund/i);
    const pending = await request(app).get('/api/v1/conversations/escalations/pending').set(auth(token));
    expect(pending.body.data.map((p: { conversationId: string }) => p.conversationId)).toContain(String(convo._id));
    await request(app).post(`/api/v1/conversations/${convo._id}/acknowledge`).set(auth(token)).expect(200);
    expect((await request(app).get('/api/v1/conversations/escalations/pending').set(auth(token))).body.data).toHaveLength(0);
    expect((await ConversationModel.findById(convo._id).lean())!.escalated?.acknowledgedAt).toBeTruthy();

    const draft = await request(app).post(`/api/v1/ai/support/conversations/${convo._id}/draft`).set(auth(token));
    expect(draft.status).toBe(200);
    expect(draft.body.data.escalate).toBe(true);
    expect(draft.body.data.escalationReason).toMatch(/refund/);
    const sum = await request(app).post(`/api/v1/ai/support/conversations/${convo._id}/summarize`).set(auth(token));
    expect(sum.body.data.summary).toBeTruthy();
    expect((await ConversationModel.findById(convo._id).lean())!.summary).toBe(sum.body.data.summary);
  });

  it('reports AI as not configured instead of inventing answers', async () => {
    const org = await registerOrg();
    expect((await request(app).get('/api/v1/ai/status').set(auth(org.token))).body.data.configured).toBe(false);
    const r = await request(app).post('/api/v1/ai/assistant/ask').set(auth(org.token)).send({ question: 'hello there' });
    expect(r.status).toBe(424);
    expect(r.body.error.code).toBe('INTEGRATION_NOT_CONFIGURED');
  });
});
