import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { app, auth, registerOrg } from './helpers';
import { ConversationModel } from '../src/modules/conversations/conversation.model';
import { MessageModel } from '../src/modules/conversations/message.model';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { CampaignModel } from '../src/modules/campaigns/campaign.model';
import { AiInteractionModel } from '../src/modules/ai/ai-interaction.model';
import { ChatMemoryModel, ChatMemoryStateModel } from '../src/modules/chat-memory/chat-memory.model';
import { learnFromChats, orgsToLearn, recallMemory } from '../src/modules/chat-memory/chat-memory.service';

const setup = async () => {
  const { token } = await registerOrg();
  return { token, orgId: (await request(app).get('/api/v1/auth/me').set(auth(token))).body.data.organization.id as string };
};
const HOUR = 3600_000;
const chat = async (orgId: string, name: string, channel: 'whatsapp' | 'email' = 'whatsapp', status: 'open' | 'closed' = 'open') => {
  const customer = await CustomerModel.create({ organizationId: orgId, fullName: name });
  const c = await ConversationModel.create({ organizationId: orgId, customerId: customer._id, channel, status });
  let n = 0;
  const say = (source: 'customer' | 'agent' | 'ai' | 'campaign', body: string, extra: Record<string, unknown> = {}) => MessageModel.create({
    organizationId: orgId, conversationId: c._id, customerId: customer._id, channel, type: channel === 'email' ? 'email' as const : 'text' as const, source, body,
    direction: source === 'customer' ? 'inbound' as const : 'outbound' as const, status: source === 'customer' ? 'received' as const : 'sent' as const, createdAt: new Date(Date.now() - HOUR + ++n * 1000), ...extra,
  });
  return { say, id: c._id as Types.ObjectId, customerId: customer._id as Types.ObjectId };
};
afterAll(async () => { await ChatMemoryModel.deleteMany({}); });
const learned = async (orgId: string) => (await ChatMemoryModel.find({ organizationId: orgId }).sort({ answeredAt: 1 }).lean()).map((m) => [m.learnedFrom, m.question, m.answer]);

describe('learning from every answer', () => {
  it('learns the team\'s answer after the AI said "please wait", after a wrong AI answer, and in several messages', async () => {
    const { orgId } = await setup();
    const a = await chat(orgId, 'Sita Rai');
    await a.say('customer', 'Do you have a swimming pool?');
    await a.say('ai', 'Please wait, connecting you with our team.', { idempotencyKey: `ai-hold-${a.id}` });
    await a.say('customer', 'ok');
    await a.say('agent', 'Yes Sita, the pool is open 7am to 8pm.');
    await a.say('agent', 'Towels are free at the reception desk.');
    const b = await chat(orgId, 'Hari');
    await b.say('customer', 'price?');
    await b.say('campaign', 'Big festival sale this week only!');
    await b.say('ai', 'A room costs 1,000 per night.');
    await b.say('agent', 'Sorry, the correct price is 1,500 per night.');
    const c = await chat(orgId, 'Maya');
    await c.say('campaign', 'Big festival sale this week only!');
    await c.say('agent', 'Hello, did you see our new festival offer?'); // no question: nothing to learn
    expect(await orgsToLearn()).toContain(orgId);
    await learnFromChats(orgId);
    expect((await learned(orgId)).sort()).toEqual([
      ['team', 'Do you have a swimming pool?', 'Yes [name], the pool is open 7am to 8pm.\nTowels are free at the reception desk.'],
      ['team', 'price?', 'Sorry, the correct price is 1,500 per night.'],
    ].sort());
    await learnFromChats(orgId);
    expect(await learned(orgId)).toHaveLength(2);
    expect(await orgsToLearn()).not.toContain(orgId);
  });

  it('learns the words of an email reply, not its HTML or the quoted text', async () => {
    const { orgId } = await setup();
    const a = await chat(orgId, 'Ram', 'email');
    await a.say('customer', 'Can I pay by card?\n\nOn Monday Shop wrote:\n> our offer');
    await a.say('agent', '<div style="color:#111"><p>Yes, we accept Visa &amp; Mastercard.</p><p>See you soon!</p></div>');
    await learnFromChats(orgId);
    const [m] = await learned(orgId);
    expect(m![1]).toBe('Can I pay by card?');
    expect(m![2]).toMatch(/^Yes, we accept Visa & Mastercard\.\s+See you soon!$/);
  });

  it('learns the AI\'s own answers only when they were confident, based on facts and not corrected; the team\'s come first', async () => {
    const { token, orgId } = await setup();
    const old = new Date(Date.now() - 48 * HOUR);
    const ai = async (question: string, extra: Record<string, unknown> = {}) => {
      const c = await chat(orgId, 'Bina');
      const i = await AiInteractionModel.create({ organizationId: orgId, kind: 'support_reply', action: 'auto_sent', conversationId: c.id, customerId: c.customerId, input: question, output: 'Breakfast is served from 7am to 10am.', intent: 'question', confidence: 0.9, sources: [{ type: 'knowledge', title: 'Menu', score: 0.9 }], createdAt: old, ...extra });
      return { ...c, i };
    };
    const good = await ai('When is breakfast served?');
    await ai('breakfast unsure?', { confidence: 0.6 });
    await ai('breakfast from memory?', { sources: [{ type: 'memory', title: 'x', score: 0.9 }] });
    await ai('breakfast marked wrong?', { feedback: { rating: 'down' } });
    await ai('breakfast too new?', { createdAt: new Date() });
    const fixed = await ai('breakfast corrected?');
    await fixed.say('agent', 'Breakfast is from 8am, sorry about that.', { createdAt: new Date(old.getTime() + HOUR) });
    await learnFromChats(orgId);
    expect(await learned(orgId)).toEqual([['ai', 'When is breakfast served?', 'Breakfast is served from 7am to 10am.']]);

    const t = await chat(orgId, 'Gita');
    await t.say('customer', 'What time is breakfast served please?');
    await t.say('agent', 'Breakfast is from 8am to 11am now.');
    await learnFromChats(orgId);
    expect((await recallMemory(orgId, 'when is breakfast served'))[0]).toMatchObject({ learnedFrom: 'team', answer: 'Breakfast is from 8am to 11am now.' });
    expect((await request(app).get('/api/v1/chat-memory').set(auth(token))).body.data).toMatchObject({ total: 2, fromTeam: 1, fromAi: 1 });
    // Marking the answer as wrong later removes it.
    await request(app).post(`/api/v1/ai/interactions/${good.i._id}/feedback`).set(auth(token)).send({ rating: 'down' }).expect(200);
    expect((await learned(orgId)).map((m) => m[0])).toEqual(['team']);
  });

  it('reads older chats again once after an update, but never what was forgotten', async () => {
    const { token, orgId } = await setup();
    const a = await chat(orgId, 'Old');
    await a.say('customer', 'Is there free parking?');
    const reply = await a.say('agent', 'Yes, parking is free for guests.');
    await ChatMemoryStateModel.create({ organizationId: orgId, lastMessageId: reply._id }); // read before, by the older version
    expect(await orgsToLearn()).toContain(orgId);
    await learnFromChats(orgId);
    expect(await learned(orgId)).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 1100));
    await request(app).delete('/api/v1/chat-memory').set(auth(token)).expect(200);
    await learnFromChats(orgId);
    await ChatMemoryStateModel.updateOne({ organizationId: orgId }, { $unset: { version: 1 } });
    await learnFromChats(orgId);
    expect(await learned(orgId)).toEqual([]);
    expect(await MessageModel.countDocuments({ organizationId: orgId })).toBe(2); // the messages themselves stay
  });
});

describe('message history by person', () => {
  it('says who needs a reply, who replied, who did not, what is waiting and what failed', async () => {
    const { token, orgId } = await setup();
    const campaign = await CampaignModel.create({ organizationId: orgId, name: 'Offer', channel: 'whatsapp', status: 'completed', audience: { type: 'all' }, content: {}, createdBy: new Types.ObjectId() });
    const offer = { campaignId: campaign._id };
    const needs = await chat(orgId, 'Needs'); await needs.say('campaign', 'Offer', offer); await needs.say('customer', 'How much?'); await needs.say('ai', 'Please wait', { idempotencyKey: `ai-hold-${needs.id}` });
    const done = await chat(orgId, 'Answered'); await done.say('campaign', 'Offer', offer); await done.say('customer', 'How much?'); await done.say('agent', 'It is 500.');
    const quiet = await chat(orgId, 'Quiet', 'email'); await quiet.say('campaign', '<p>Offer &amp; more</p>');
    const queued = await chat(orgId, 'Queued'); await queued.say('campaign', 'Offer', { status: 'queued' });
    const failed = await chat(orgId, 'Failed'); await failed.say('campaign', 'Offer', { status: 'failed', error: { message: 'No WhatsApp' } });
    const closed = await chat(orgId, 'Resolved', 'whatsapp', 'closed'); await closed.say('customer', 'Thanks for the help');
    const get = async (q = '') => (await request(app).get(`/api/v1/messaging/people${q}`).set(auth(token)).expect(200)).body;
    const names = async (q: string) => (await get(q)).data.map((p: { customer: { fullName: string } }) => p.customer.fullName).sort();
    const all = await get();
    expect(all.meta.counts).toEqual({ all: 6, needs_reply: 1, replied: 2, no_reply: 1, waiting: 1, problem: 1 });
    expect(await names('?show=needs_reply')).toEqual(['Needs']);
    expect(await names('?show=replied')).toEqual(['Answered', 'Needs']);
    expect(await names('?show=no_reply')).toEqual(['Quiet']);
    expect(await names('?show=waiting')).toEqual(['Queued']);
    expect(await names('?show=problem')).toEqual(['Failed']);
    expect(await names('?channel=email')).toEqual(['Quiet']);
    expect(await names('?search=answ')).toEqual(['Answered']);
    expect(await names(`?campaignId=${campaign._id}`)).toEqual(['Answered', 'Needs']);
    expect((await get('?channel=email')).data[0]).toMatchObject({ sent: 1, received: 0, last: { text: 'Offer & more', direction: 'outbound' } });
    expect((await get('?limit=2&page=3')).data).toHaveLength(2);
    const other = await registerOrg();
    expect((await request(app).get('/api/v1/messaging/people').set(auth(other.token))).body.meta.counts.all).toBe(0);

    // Deleting a send keeps its messages unless asked otherwise.
    await request(app).delete(`/api/v1/campaigns/${campaign._id}`).set(auth(token)).expect(200);
    expect((await get()).meta.counts.all).toBe(6);
  });
});
