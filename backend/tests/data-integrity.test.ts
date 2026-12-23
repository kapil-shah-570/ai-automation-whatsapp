import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { renderTemplate, escapeHtml } from '../src/common/utils/template';
import { ConversationModel } from '../src/modules/conversations/conversation.model';
import { MessageModel } from '../src/modules/conversations/message.model';

const conversationWith = async (orgId: string, customerId: string, channel: 'whatsapp' | 'email', bodies: string[], at = new Date()) => {
  const c = await ConversationModel.create({ organizationId: orgId, customerId, channel, lastMessageAt: at, lastMessagePreview: bodies.at(-1), unreadCount: bodies.length });
  await MessageModel.insertMany(bodies.map((body) => ({ organizationId: orgId, conversationId: c._id, customerId, channel, direction: 'inbound', type: channel === 'email' ? 'email' : 'text', body, status: 'received' })));
  return c;
};

describe('template escaping', () => {
  it('escapes substituted values for HTML but leaves the template markup alone', () => {
    const vars = { customer: { fullName: '<img src=x onerror=alert(1)> "Ram" & co' } };
    expect(renderTemplate('<p>Hi {{customer.fullName}}</p>', vars, escapeHtml)).toBe('<p>Hi &lt;img src=x onerror=alert(1)&gt; &quot;Ram&quot; &amp; co</p>');
    expect(renderTemplate('Hi {{customer.fullName}}', vars)).toBe('Hi <img src=x onerror=alert(1)> "Ram" & co');
    expect(renderTemplate('Hi {{customer.firstName|there}}', vars, escapeHtml)).toBe('Hi there');
  });
});

describe('customer merge and erasure keep conversations consistent', () => {
  it('moves conversations and messages to the merge target', async () => {
    const { token, user } = await registerOrg();
    const orgId = user.organizationId as string;
    const mk = async (fullName: string, email: string) => (await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName, email })).body.data._id as string;
    const target = await mk('Target', 't@merge.dev');
    const src1 = await mk('Source one', 's1@merge.dev');
    const src2 = await mk('Source two', 's2@merge.dev');
    await conversationWith(orgId, target, 'email', ['t1']);
    await conversationWith(orgId, src1, 'email', ['s1a', 's1b'], new Date(Date.now() + 60_000)); // newer: becomes the preview
    await conversationWith(orgId, src2, 'whatsapp', ['s2']);

    const r = await request(app).post('/api/v1/customers/merge').set(auth(token)).send({ targetId: target, sourceIds: [src1, src2] });
    expect(r.status).toBe(200);

    const convos = await ConversationModel.find({ organizationId: orgId }).lean();
    expect(convos.map((c) => String(c.customerId))).toEqual([target, target]);
    const email = convos.find((c) => c.channel === 'email')!;
    expect(email.lastMessagePreview).toBe('s1b');
    expect(email.unreadCount).toBe(3);
    expect(await MessageModel.countDocuments({ organizationId: orgId, conversationId: email._id, customerId: target })).toBe(3);
    expect(await MessageModel.countDocuments({ organizationId: orgId, customerId: { $in: [src1, src2] } })).toBe(0);
  });

  it('permanent and bulk deletion erase conversations and messages', async () => {
    const { token, user } = await registerOrg();
    const orgId = user.organizationId as string;
    const mk = async (fullName: string, email: string) => (await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName, email })).body.data._id as string;
    const a = await mk('Erase me', 'a@erase.dev');
    const b = await mk('Bulk erase', 'b@erase.dev');
    const keep = await mk('Keep me', 'k@erase.dev');
    for (const id of [a, b, keep]) await conversationWith(orgId, id, 'email', ['hello']);

    const del = await request(app).delete(`/api/v1/customers/${a}?permanent=true`).set(auth(token));
    expect(del.status).toBe(200);
    const bulk = await request(app).post('/api/v1/customers/bulk').set(auth(token)).send({ ids: [b], action: 'delete' });
    expect(bulk.status).toBe(200);

    expect(await ConversationModel.countDocuments({ organizationId: orgId, customerId: { $in: [a, b] } })).toBe(0);
    expect(await MessageModel.countDocuments({ organizationId: orgId, customerId: { $in: [a, b] } })).toBe(0);
    expect(await MessageModel.countDocuments({ organizationId: orgId, customerId: keep })).toBe(1);
  });
});
