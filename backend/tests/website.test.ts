import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, uniq } from './helpers';
import { UserModel } from '../src/modules/users/user.model';
import { ContactMessageModel } from '../src/modules/website/contact-message.model';

describe('public website contact form', () => {
  it('saves messages, ignores bots, and only the platform owner can read them', async () => {
    const email = `visitor${uniq()}@t.dev`;
    const ok = await request(app).post('/api/v1/website/contact').send({ name: 'Asha Visitor', email, topic: 'demo', company: 'Lakeside Hotel', message: 'We would like a demo for our hotel.' });
    expect(ok.status).toBe(201);
    expect(await ContactMessageModel.exists({ email })).toBeTruthy();

    const botEmail = `bot${uniq()}@t.dev`;
    expect((await request(app).post('/api/v1/website/contact').send({ name: 'Bot', email: botEmail, message: 'Buy cheap things now!!!', website: 'http://spam.test' })).status).toBe(201);
    expect(await ContactMessageModel.exists({ email: botEmail })).toBeNull();
    expect((await request(app).post('/api/v1/website/contact').send({ name: 'A', email: 'not-an-email', message: 'short' })).status).toBe(400);

    const orgAdmin = await registerOrg();
    expect((await request(app).get('/api/v1/website/messages').set(auth(orgAdmin.token))).status).toBe(403);
    expect((await request(app).get('/api/v1/website/messages')).status).toBe(401);

    const owner = await registerOrg();
    await UserModel.updateOne({ _id: owner.user.id }, { role: 'super_admin' });
    const list = await request(app).get(`/api/v1/website/messages?search=${encodeURIComponent(email)}`).set(auth(owner.token));
    expect(list.status).toBe(200);
    expect(list.body.data[0]).toMatchObject({ email, topic: 'demo', status: 'new' });
    expect(list.body.data[0].ip).toBeUndefined();
    const done = await request(app).patch(`/api/v1/website/messages/${list.body.data[0]._id}`).set(auth(owner.token)).send({ status: 'replied' });
    expect(done.body.data.status).toBe('replied');
  });
});
