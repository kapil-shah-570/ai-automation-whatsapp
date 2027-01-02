import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { simpleParser } from 'mailparser';
import { app, registerOrg, auth, uniq } from './helpers';

/** Test doubles: the mailbox's SMTP sender and IMAP client only (no real mail server here). */
const sentMail: { to: string; from: string; subject: string; text?: string; headers?: Record<string, string> }[] = [];
let fakeInbox: { uidValidity: number; messages: { uid: number; raw: string }[] } = { uidValidity: 1, messages: [] };
vi.mock('../src/modules/email/providers/mailbox/mailbox.provider', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/modules/email/providers/mailbox/mailbox.provider')>();
  return {
    ...orig,
    mailboxSend: vi.fn(async (_c: unknown, _cfg: unknown, m: { to: string; from: string; subject: string; text?: string; headers?: Record<string, string> }) => {
      sentMail.push(m);
      return { providerMessageId: `<${crypto.randomUUID()}@test.smtp>` };
    }),
    imapClient: vi.fn(() => ({
      connect: async () => undefined,
      getMailboxLock: async () => ({ release: () => undefined }),
      get mailbox() { return { uidValidity: fakeInbox.uidValidity, uidNext: (fakeInbox.messages.at(-1)?.uid ?? 0) + 1 }; },
      search: async (q: { uid: string }) => { const from = Number(q.uid.split(':')[0]); return fakeInbox.messages.filter((m) => m.uid >= from).map((m) => m.uid); },
      fetchOne: async (uid: string) => { const m = fakeInbox.messages.find((x) => x.uid === Number(uid)); return m ? { uid: m.uid, source: Buffer.from(m.raw) } : false; },
      logout: async () => undefined,
      close: () => undefined,
    })),
  };
});

import { registerAllJobs } from '../src/jobs';
import { startWorkers, stopWorkers } from '../src/queue/workers';
import { IntegrationModel } from '../src/modules/integrations/integration.model';
import { encryptJson } from '../src/common/utils/crypto';
import { MessageModel } from '../src/modules/conversations/message.model';
import { ConversationModel } from '../src/modules/conversations/conversation.model';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { AiInteractionModel } from '../src/modules/ai/ai-interaction.model';
import { parseBounce } from '../src/modules/email/receiving/bounce';
import { isSuppressed } from '../src/modules/suppressions/suppression.model';
import { automatedReason, processInboundEmail, pollMailbox, stripQuotedReply, MailboxStateModel } from '../src/modules/email/receiving/email-inbound';

const realFetch = globalThis.fetch;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const prompts: string[] = [];
/** OpenAI double: answers from the first knowledge line, escalates when there is no knowledge, treats "hello" as a greeting. */
const mockOpenAI = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (!url.startsWith('https://api.openai.com/v1')) return realFetch(input, init);
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  if (url.endsWith('/models')) return json(200, { data: [{ id: 'gpt-4o-mini' }] });
  if (url.endsWith('/embeddings')) return json(200, { data: (body.input as string[]).map((t: string, index: number) => ({ index, embedding: Array.from({ length: 16 }, (_, i) => (t.toLowerCase().includes('hours') ? 1 : 0.01) + i * 0.001) })), usage: { total_tokens: 5 } });
  const system = String(body.messages[0].content);
  const user = String(body.messages.at(-1).content);
  prompts.push(system);
  let content: Record<string, unknown>;
  if (/hello there/i.test(user)) content = { reply: 'Hi Maya,\n\nHello! How can we help you today?\n\nBest regards,\nTest team', intent: 'greeting', confidence: 0.95, escalate: false, used_sources: [] };
  else if (system.includes('(no relevant knowledge found)') || !/hours/i.test(user)) content = { reply: 'A colleague will follow up.', intent: 'unknown', confidence: 0.2, escalate: true, escalation_reason: 'Not in knowledge base', used_sources: [] };
  else content = { reply: 'Hi Maya,\n\nWe are open Monday to Friday, 9am to 6pm.\n\nBest regards,\nTest team', intent: 'opening_hours', confidence: 0.93, escalate: false, used_sources: [1] };
  return json(200, { model: 'gpt-4o-mini', choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 50, completion_tokens: 20 } });
});

const waitFor = async (fn: () => Promise<boolean>, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 200)); }
  throw new Error('timeout');
};

const raw = (o: { from: string; subject: string; body: string; id?: string; headers?: string }) => [
  `From: ${o.from}`, 'To: support@test.dev', `Subject: ${o.subject}`, `Message-ID: ${o.id ?? `<${crypto.randomUUID()}@customer.mail>`}`,
  'Date: Wed, 09 Dec 2026 10:00:00 +0000', 'Content-Type: text/plain; charset=utf-8', ...(o.headers ? [o.headers] : []), '', o.body,
].join('\r\n');

let spy: ReturnType<typeof mockOpenAI>;
beforeAll(async () => { spy = mockOpenAI(); await registerAllJobs(); startWorkers(['ai', 'email', 'notifications']); });
afterAll(async () => { await stopWorkers(); spy.mockRestore(); });

const setup = async (settings: Record<string, unknown> = {}) => {
  const org = await registerOrg();
  const orgId = String(org.user.organizationId);
  await request(app).put('/api/v1/integrations/openai').set(auth(org.token)).send({ credentials: { apiKey: 'sk-test-abcdefghijklmnop' }, config: {} }).expect(200);
  const kb = await request(app).post('/api/v1/knowledge-base/text').set(auth(org.token)).send({ title: 'Opening hours', text: 'Opening hours: we are open Monday to Friday, 9am to 6pm. Closed on public holidays.' });
  await waitFor(async () => (await request(app).get('/api/v1/knowledge-base').set(auth(org.token))).body.data.find((d: { _id: string }) => d._id === kb.body.data._id)?.status === 'ready');
  await request(app).patch('/api/v1/organizations/current').set(auth(org.token)).send({ settings: { ai: { emailAutoReplyEnabled: true, confidenceThreshold: 0.6, ...settings } } }).expect(200);
  const accountKey = 'support@test.dev';
  await IntegrationModel.create({
    organizationId: orgId, provider: 'mailbox', accountKey, status: 'connected', credentials: encryptJson({ username: 'support@test.dev', password: 'app-pass' }),
    config: { address: 'support@test.dev', fromName: 'Test Support', imapHost: 'imap.test.dev', imapPort: 993, smtpHost: 'smtp.test.dev', smtpPort: 465 },
  });
  return { ...org, orgId, accountKey };
};

describe('inbound email helpers', () => {
  it('detects automated mail and strips quoted history', () => {
    const h = (o: Record<string, string>) => new Map(Object.entries(o));
    expect(automatedReason(h({ 'auto-submitted': 'auto-replied' }), 'a@b.com')).toBe('auto_submitted');
    expect(automatedReason(h({ precedence: 'bulk' }), 'a@b.com')).toBe('bulk_precedence');
    expect(automatedReason(h({ 'list-id': '<news.example.com>' }), 'a@b.com')).toBe('mailing_list');
    expect(automatedReason(h({}), 'no-reply@shop.com')).toBe('system_sender');
    expect(automatedReason(h({}), 'mailer-daemon@googlemail.com')).toBe('system_sender');
    expect(automatedReason(h({}), 'maya@x.com', 'Out of office: back Monday')).toBe('auto_reply_subject');
    expect(automatedReason(h({ 'auto-submitted': 'no' }), 'maya@x.com', 'Question')).toBeNull();
    expect(stripQuotedReply('Thanks, what time do you close?\n\nOn Tue, 8 Dec 2026 at 10:00, Support <support@test.dev> wrote:\n> We open at 9')).toBe('Thanks, what time do you close?');
    expect(stripQuotedReply('Hi\n-----Original Message-----\nFrom: x')).toBe('Hi');
    expect(stripQuotedReply('Question here\n--\nMaya\nCEO')).toBe('Question here');
  });
});

const report = (o: { mid: string; to: string; status?: string; diag?: string; action?: string; old?: boolean }) => (o.old
  // Older Exim (cPanel): plain text, no status part.
  ? ['From: Mail Delivery System <Mailer-Daemon@mail.test.dev>', 'To: support@test.dev', 'Subject: Mail delivery failed: returning message to sender', `X-Failed-Recipients: ${o.to}`, 'Auto-Submitted: auto-replied', `Message-ID: <${crypto.randomUUID()}@mail.test.dev>`, 'Content-Type: text/plain', '', 'A message that you sent could not be delivered.', `  ${o.to}`, `    host mx.test.dev said: ${o.diag}`, '', '------ This is a copy of the message, including all the headers. ------', '', 'Subject: Offer', `Message-ID: ${o.mid}`, '', 'Hello']
  : ['From: Mail Delivery System <Mailer-Daemon@mail.test.dev>', 'To: support@test.dev', 'Subject: Mail delivery failed', 'Auto-Submitted: auto-replied', `Message-ID: <${crypto.randomUUID()}@mail.test.dev>`, 'MIME-Version: 1.0', 'Content-Type: multipart/report; report-type=delivery-status; boundary="b1"', '',
    '--b1', 'Content-Type: text/plain', '', 'Your message could not be delivered.', '', '--b1', 'Content-Type: message/delivery-status', '', 'Reporting-MTA: dns; mail.test.dev', '', `Action: ${o.action ?? 'failed'}`, `Final-Recipient: rfc822;${o.to}`, `Status: ${o.status}`, `Diagnostic-Code: smtp; ${o.diag}`, '',
    '--b1', 'Content-Type: message/rfc822', '', 'Subject: Offer', `Message-ID: ${o.mid}`, 'Content-Type: text/plain', '', 'Hello', '--b1--', '']).join('\r\n');

describe('returned emails', () => {
  it('tells a bad address from a refused email, a full mailbox and a delay', async () => {
    const read = async (o: Omit<Parameters<typeof report>[0], 'mid' | 'to'>) => { const r = report({ mid: '<a1@test.smtp>', to: 'x@shop.dev', ...o }); return parseBounce(r, await simpleParser(r)); };
    expect(await read({ status: '5.1.1', diag: '550 5.1.1 The email account that you tried to reach\r\n does not exist' })).toMatchObject({ hard: true, recipient: 'x@shop.dev', messageIds: ['<a1@test.smtp>'], reason: expect.stringMatching(/does not exist.*550/) });
    expect(await read({ status: '5.0.0', diag: '550 No Such User Here' })).toMatchObject({ hard: true });
    expect(await read({ status: '5.7.1', diag: '550 5.7.1 likely unsolicited mail' })).toMatchObject({ hard: false, reason: expect.stringMatching(/refused/) });
    expect(await read({ status: '5.2.2', diag: '552 5.2.2 over quota' })).toMatchObject({ hard: false, reason: expect.stringMatching(/full/) });
    expect(await read({ status: '4.4.1', diag: '451 try later', action: 'delayed' })).toBeNull();
    expect(await read({ old: true, diag: '550 No such recipient here' })).toMatchObject({ hard: true, recipient: 'x@shop.dev' });
    const normal = raw({ from: 'maya@x.dev', subject: 'Undeliverable parcel', body: 'Message-ID: <a1@test.smtp> does not exist' });
    expect(parseBounce(normal, await simpleParser(normal))).toBeNull();
  });

  it('marks our emails as failed, also ones that came back earlier, and stops writing to bad addresses', async () => {
    const org = await registerOrg();
    const orgId = String(org.user.organizationId);
    await IntegrationModel.create({ organizationId: orgId, provider: 'mailbox', accountKey: 'support@test.dev', status: 'connected', credentials: encryptJson({ username: 'u', password: 'p' }), config: { address: 'support@test.dev', imapHost: 'imap.test.dev', imapPort: 993, smtpHost: 'smtp.test.dev', smtpPort: 465 } });
    const send = async (address: string, provider: string) => {
      const c = await CustomerModel.create({ organizationId: orgId, email: address, fullName: 'R' });
      const conv = await ConversationModel.create({ organizationId: orgId, customerId: c._id, channel: 'email' });
      const mid = `<${crypto.randomUUID()}@test.smtp>`;
      const m = await MessageModel.create({ organizationId: orgId, conversationId: conv._id, customerId: c._id, channel: 'email', direction: 'outbound', type: 'email', subject: 'Offer', status: 'sent', providerMessageId: `${provider}:${mid}` });
      return { mid, address, id: m._id };
    };
    const [gone, spam, later, fine] = [await send(`gone${uniq()}@shop.dev`, 'smtp'), await send(`spam${uniq()}@shop.dev`, 'smtp'), await send(`later${uniq()}@shop.dev`, 'mailbox'), await send(`fine${uniq()}@shop.dev`, 'smtp')];
    const msg = (m: { id: unknown }) => MessageModel.findById(m.id).lean();
    // Came back before the app read such reports: baseline first, then the look back.
    fakeInbox = { uidValidity: 3, messages: [{ uid: 1, raw: report({ mid: gone.mid, to: gone.address, status: '5.1.1', diag: '550 5.1.1 user unknown' }) }, { uid: 2, raw: report({ mid: spam.mid, to: spam.address, status: '5.7.1', diag: '550 5.7.1 blocked as spam' }) }, { uid: 3, raw: raw({ from: `old${uniq()}@x.dev`, subject: 'Old question', body: 'old' }) }] };
    await pollMailbox(orgId, 'support@test.dev');
    expect(await pollMailbox(orgId, 'support@test.dev')).toMatchObject({ received: 0, returned: 2 });
    expect(await msg(gone)).toMatchObject({ status: 'failed', error: { code: 'BOUNCED', message: expect.stringMatching(/does not exist/) } });
    expect(await msg(spam)).toMatchObject({ status: 'failed', error: { code: 'RETURNED' } });
    expect(await isSuppressed(orgId, 'email', gone.address)).toBe(true);
    expect(await isSuppressed(orgId, 'email', spam.address)).toBe(false);
    // From now on, as they arrive. Another organization's message is never touched.
    fakeInbox.messages.push({ uid: 4, raw: report({ mid: later.mid, to: later.address, old: true, diag: '550 No such user' }) }, { uid: 5, raw: report({ mid: '<unknown@elsewhere.dev>', to: 'z@z.dev', status: '5.1.1', diag: '550 user unknown' }) });
    expect(await pollMailbox(orgId, 'support@test.dev')).toMatchObject({ received: 0, returned: 1, ignored: 1 });
    expect((await msg(later))!.status).toBe('failed');
    expect((await msg(fine))!.status).toBe('sent');
    expect(await MailboxStateModel.findOne({ organizationId: orgId }).lean()).toMatchObject({ returned: 3, lookBack: { done: true } });
    expect(await MessageModel.countDocuments({ organizationId: orgId, direction: 'inbound' })).toBe(0);
  });
});

describe('support mailbox auto-reply', () => {
  it('stores a customer email and the AI replies in the same thread from the support address', async () => {
    const { orgId, accountKey } = await setup();
    const email = `maya${uniq()}@customer.dev`;
    const mid = `<${uniq()}@customer.mail>`;
    const parsed = await simpleParser(raw({ from: `Maya Rai <${email}>`, subject: 'Opening hours?', body: 'Hi, what are your opening hours?\n\nOn Mon someone wrote:\n> old text', id: mid }));
    const r = await processInboundEmail(orgId, accountKey, 'support@test.dev', parsed);
    expect('messageId' in r && r.isNewCustomer).toBe(true);

    const customer = await CustomerModel.findOne({ organizationId: orgId, email }).lean();
    expect(customer?.fullName).toBe('Maya Rai');
    expect(customer?.source).toBe('email');
    expect(customer?.consent?.email?.status ?? 'unknown').toBe('unknown'); // writing in never implies marketing consent
    const inbound = await MessageModel.findOne({ organizationId: orgId, customerId: customer!._id, direction: 'inbound' }).lean();
    expect(inbound?.body).toBe('Hi, what are your opening hours?');

    await waitFor(async () => sentMail.some((m) => m.to === email));
    const out = sentMail.find((m) => m.to === email)!;
    expect(out.subject).toBe('Re: Opening hours?');
    expect(out.from).toBe('"Test Support" <support@test.dev>');
    expect(out.headers?.['In-Reply-To']).toBe(mid);
    expect(out.headers?.References).toContain(mid);
    expect(out.headers?.['List-Unsubscribe']).toBeUndefined();
    expect(out.text).toContain('Monday to Friday');
    const reply = await MessageModel.findOne({ organizationId: orgId, customerId: customer!._id, direction: 'outbound' }).lean();
    expect(reply?.source).toBe('ai');
    expect(reply?.ai?.confidence).toBeGreaterThan(0.6);
    expect(prompts.at(-1)).toContain('FORMAT (email)');

    // Same Message-ID again (e.g. re-poll) is ignored.
    expect(await processInboundEmail(orgId, accountKey, 'support@test.dev', parsed)).toEqual({ skipped: 'duplicate' });
  });

  it('answers greetings naturally without knowledge, and ignores automated mail', async () => {
    const { orgId, accountKey } = await setup();
    const email = `hi${uniq()}@customer.dev`;
    await processInboundEmail(orgId, accountKey, 'support@test.dev', await simpleParser(raw({ from: email, subject: 'Hello', body: 'Hello there!' })));
    await waitFor(async () => sentMail.some((m) => m.to === email));
    expect(sentMail.find((m) => m.to === email)!.text).toContain('How can we help');

    const before = sentMail.length;
    const ooo = await processInboundEmail(orgId, accountKey, 'support@test.dev', await simpleParser(raw({ from: `bot${uniq()}@x.dev`, subject: 'Automatic reply: away', body: 'I am away', headers: 'Auto-Submitted: auto-replied' })));
    const news = await processInboundEmail(orgId, accountKey, 'support@test.dev', await simpleParser(raw({ from: `news${uniq()}@shop.dev`, subject: 'Sale!', body: 'Big sale', headers: 'List-Unsubscribe: <https://shop.dev/u>' })));
    const self = await processInboundEmail(orgId, accountKey, 'support@test.dev', await simpleParser(raw({ from: 'support@test.dev', subject: 'Re: x', body: 'loop' })));
    expect([ooo, news, self]).toEqual([{ skipped: 'auto_submitted' }, { skipped: 'mailing_list' }, { skipped: 'own_address' }]);
    await new Promise((r) => setTimeout(r, 800));
    expect(sentMail.length).toBe(before);
  });

  it('hands unknown questions to a human with one polite holding reply', async () => {
    const { orgId, accountKey, token } = await setup({ holdingReplyEnabled: true, holdingReplyText: 'Thanks! A colleague will reply shortly.' });
    const email = `q${uniq()}@customer.dev`;
    await processInboundEmail(orgId, accountKey, 'support@test.dev', await simpleParser(raw({ from: email, subject: 'Custom order', body: 'Can you make a custom blue table?' })));
    await waitFor(async () => sentMail.some((m) => m.to === email));
    const hold = sentMail.filter((m) => m.to === email);
    expect(hold).toHaveLength(1);
    expect(hold[0]!.text).toContain('A colleague will reply shortly.');
    const customer = await CustomerModel.findOne({ organizationId: orgId, email }).lean();
    const convo = await ConversationModel.findOne({ organizationId: orgId, customerId: customer!._id }).lean();
    expect(convo?.mode).toBe('human');
    expect(convo?.escalated?.reason).toBeTruthy();

    // A human answers from the Inbox: goes out in the same thread.
    const agent = await request(app).post(`/api/v1/conversations/${convo!._id}/messages`).set(auth(token)).send({ message: { type: 'text', text: 'Yes, we can! It takes 3 weeks.' } });
    expect(agent.status).toBe(201);
    await waitFor(async () => sentMail.filter((m) => m.to === email).length === 2);
    const human = sentMail.filter((m) => m.to === email)[1]!;
    expect(human.subject).toBe('Re: Custom order');
    expect(human.headers?.['In-Reply-To']).toBeTruthy();

    // While a human owns the conversation, the AI stays silent.
    await processInboundEmail(orgId, accountKey, 'support@test.dev', await simpleParser(raw({ from: email, subject: 'Re: Custom order', body: 'Great, what about green?' })));
    await new Promise((r) => setTimeout(r, 6500));
    expect(sentMail.filter((m) => m.to === email)).toHaveLength(2);
  }, 30000);

  it('answers a long email too (the AI log keeps a shortened copy instead of failing)', async () => {
    const { orgId, accountKey } = await setup();
    const email = `long${uniq()}@customer.dev`;
    const filler = Array.from({ length: 160 }, (_, i) => `Line ${i + 1}: some details about our group trip, rooms and dinner plans for the family.`).join('\n');
    const body = `Hi, what are your opening hours?\n\n${filler}`;
    expect(body.length).toBeGreaterThan(9000);
    await processInboundEmail(orgId, accountKey, 'support@test.dev', await simpleParser(raw({ from: email, subject: 'Big group visit', body })));
    await waitFor(async () => sentMail.some((m) => m.to === email));
    expect(sentMail.find((m) => m.to === email)!.text).toContain('Monday to Friday');
    const customer = await CustomerModel.findOne({ organizationId: orgId, email }).lean();
    // The log is written just after the email is queued.
    await waitFor(async () => !!(await AiInteractionModel.exists({ organizationId: orgId, customerId: customer!._id })));
    const log = await AiInteractionModel.findOne({ organizationId: orgId, customerId: customer!._id }).lean();
    expect(log?.action).toBe('auto_sent');
    expect(log!.input!.length).toBeLessThanOrEqual(8000);
  }, 30000);

  it('polls IMAP: first run only sets a baseline, later runs process new mail once', async () => {
    const { orgId, accountKey } = await setup({ emailAutoReplyEnabled: false });
    const old = `old${uniq()}@customer.dev`;
    fakeInbox = { uidValidity: 7, messages: [{ uid: 1, raw: raw({ from: old, subject: 'Old', body: 'old mail' }) }, { uid: 2, raw: raw({ from: old, subject: 'Old 2', body: 'old mail 2' }) }] };
    expect(await pollMailbox(orgId, accountKey)).toMatchObject({ baseline: true });
    expect(await CustomerModel.exists({ organizationId: orgId, email: old })).toBeNull();

    const fresh = `new${uniq()}@customer.dev`;
    fakeInbox.messages.push({ uid: 3, raw: raw({ from: fresh, subject: 'New', body: 'new question' }) }, { uid: 4, raw: raw({ from: `no-reply@${uniq()}.dev`, subject: 'Receipt', body: 'x' }) });
    expect(await pollMailbox(orgId, accountKey)).toMatchObject({ received: 1, ignored: 1 });
    expect(await CustomerModel.exists({ organizationId: orgId, email: fresh })).toBeTruthy();
    const state = await MailboxStateModel.findOne({ organizationId: orgId, accountKey }).lean({ flattenMaps: true });
    expect(state?.lastUid).toBe(4);
    expect((state?.skippedBy as Record<string, number> | undefined)?.system_sender).toBe(1); // why it was skipped is kept
    expect(await pollMailbox(orgId, accountKey)).toMatchObject({ received: 0, ignored: 0 });

    // Mailbox recreated on the server (UIDVALIDITY changed): re-baseline instead of re-processing.
    fakeInbox.uidValidity = 8;
    expect(await pollMailbox(orgId, accountKey)).toMatchObject({ baseline: true });
  });
});
