import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { app, auth, registerOrg } from './helpers';
import { ConversationModel } from '../src/modules/conversations/conversation.model';
import { MessageModel } from '../src/modules/conversations/message.model';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { escalateConversation, handoffClaimKey } from '../src/modules/conversations/conversations.service';
import { claimOnce } from '../src/database/redis';

const seed = async (token: string, count: number) => {
  const me = await request(app).get('/api/v1/auth/me').set(auth(token));
  const orgId = me.body.data.organization.id as string;
  const customer = await CustomerModel.create({ organizationId: orgId, fullName: 'Asha', phone: `+97798${Math.floor(Math.random() * 1e8).toString().padStart(8, '0')}` });
  const convo = await ConversationModel.create({ organizationId: orgId, customerId: customer._id, channel: 'whatsapp', status: 'open', mode: 'ai' });
  const t0 = Date.now() - count * 1000;
  // Every 10 messages share a timestamp, so the cursor must break ties by _id.
  await MessageModel.insertMany(Array.from({ length: count }, (_, i) => ({
    organizationId: orgId, conversationId: convo._id, customerId: customer._id, channel: 'whatsapp',
    direction: i % 2 ? 'outbound' : 'inbound', source: i % 2 ? 'agent' : 'customer', body: `m${i}`, status: i % 2 ? 'sent' : 'received',
    createdAt: new Date(t0 + Math.floor(i / 10) * 10_000),
  })));
  return { orgId, convoId: String(convo._id) };
};

describe('Inbox', () => {
  it('pages back through the whole history with a cursor: every message once, in order', async () => {
    const { token } = await registerOrg();
    const { convoId } = await seed(token, 455);
    const first = await request(app).get(`/api/v1/conversations/${convoId}/messages?limit=100`).set(auth(token)).expect(200);
    expect(first.body.data).toHaveLength(100);
    expect(first.body.data.at(-1).body).toBe('m454');
    expect(first.body.meta.hasMore).toBe(true);
    const seen: string[] = first.body.data.map((m: { body: string }) => m.body);
    let before = first.body.data[0]._id as string;
    for (let guard = 0; guard < 10; guard++) {
      const r = await request(app).get(`/api/v1/conversations/${convoId}/messages?limit=100&before=${before}`).set(auth(token)).expect(200);
      seen.unshift(...r.body.data.map((m: { body: string }) => m.body));
      if (!r.body.meta.hasMore) break;
      before = r.body.data[0]._id;
    }
    expect(seen).toEqual(Array.from({ length: 455 }, (_, i) => `m${i}`));

    // Catching up after a reconnect: messages newer than one already shown.
    const mid = first.body.data[49];
    const newer = await request(app).get(`/api/v1/conversations/${convoId}/messages?limit=100&after=${mid._id}`).set(auth(token)).expect(200);
    expect(newer.body.data.map((m: { body: string }) => m.body)).toEqual(first.body.data.slice(50).map((m: { body: string }) => m.body));
    expect(newer.body.meta.hasMore).toBe(false);

    await request(app).get(`/api/v1/conversations/${convoId}/messages?before=${new Types.ObjectId()}`).set(auth(token)).expect(404);
  });

  it('hand-off: flags the message, alerts until acknowledged, then resolve resumes AI and frees the hand-off message', async () => {
    const { token } = await registerOrg();
    const { orgId, convoId } = await seed(token, 3);
    const question = await MessageModel.findOne({ conversationId: convoId, direction: 'inbound' }).sort({ _id: -1 }).lean();
    await escalateConversation(orgId, convoId, 'Out of scope: asks about a competitor', { messageId: String(question!._id) });

    const c = (await request(app).get(`/api/v1/conversations/${convoId}`).set(auth(token))).body.data;
    expect(c.mode).toBe('human');
    expect(c.escalated.reason).toMatch(/Out of scope/);
    const msgs = (await request(app).get(`/api/v1/conversations/${convoId}/messages`).set(auth(token))).body.data;
    expect(msgs.find((m: { _id: string }) => m._id === String(question!._id)).needsHuman.reason).toMatch(/Out of scope/);
    expect((await request(app).get('/api/v1/conversations/escalations/pending').set(auth(token))).body.data).toHaveLength(1);
    expect((await request(app).get('/api/v1/conversations?escalated=true').set(auth(token))).body.data).toHaveLength(1);

    const take = await request(app).post(`/api/v1/conversations/${convoId}/takeover`).set(auth(token)).expect(200);
    expect(take.body.data.mode).toBe('human');
    expect(take.body.data.assignedTo).toBeTruthy();
    expect((await request(app).get('/api/v1/conversations/escalations/pending').set(auth(token))).body.data).toHaveLength(0);
    // Acknowledging twice is harmless.
    expect((await request(app).post(`/api/v1/conversations/${convoId}/acknowledge`).set(auth(token)).expect(200)).body.data.acknowledged).toBe(false);

    expect(await claimOnce(handoffClaimKey(convoId), 60)).toBe(true); // the hand-off message was "sent"
    const done = await request(app).post(`/api/v1/conversations/${convoId}/resolve`).set(auth(token)).send({ resumeAi: true }).expect(200);
    expect(done.body.data.status).toBe('closed');
    expect(done.body.data.mode).toBe('ai');
    expect(done.body.data.escalated).toBeUndefined();
    expect(await claimOnce(handoffClaimKey(convoId), 60)).toBe(true); // the next hand-off may tell the customer again
  });
});
