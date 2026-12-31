import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, auth, PASSWORD, registerOrg, TEST_CODE, testPhone, uniq } from './helpers';
import { env } from '../src/config/env';
import { ensureEnvAdmin } from '../src/modules/auth/env-admin';
import { googleLogin, googleSignup, signupCodeHash } from '../src/modules/auth/auth.service';
import { PendingSignupModel } from '../src/modules/auth/pending-signup.model';
import { UserModel } from '../src/modules/users/user.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';

const original = { ...env };
beforeEach(() => { env.SIGNUP_APPROVAL = true; });
afterEach(() => { Object.assign(env, { SIGNUP_APPROVAL: false, ADMIN_EMAIL: original.ADMIN_EMAIL, ADMIN_PASSWORD: original.ADMIN_PASSWORD, ADMIN_ORG_NAME: original.ADMIN_ORG_NAME }); });

const login = (email: string, password = PASSWORD) => request(app).post('/api/v1/auth/login').send({ email, password });
const owner = async () => {
  const email = `owner${uniq()}@t.dev`;
  Object.assign(env, { ADMIN_EMAIL: email, ADMIN_PASSWORD: PASSWORD, ADMIN_ORG_NAME: `Owner ${uniq()}` });
  await ensureEnvAdmin();
  const r = await login(email);
  return { token: r.body.data.accessToken as string, id: r.body.data.user.id as string };
};
const signup = async () => {
  const email = `new${uniq()}@t.dev`;
  const start = await request(app).post('/api/v1/auth/register').send({ organizationName: 'New Co', fullName: 'New Person', email, phone: testPhone(), password: PASSWORD, confirmPassword: PASSWORD }).expect(202);
  await PendingSignupModel.updateOne({ email }, { codeHash: signupCodeHash(email, TEST_CODE) });
  const done = await request(app).post('/api/v1/auth/register/verify').send({ signupToken: start.body.data.signupToken, code: TEST_CODE });
  return { email, done, id: String((await UserModel.findOne({ email }).lean())!._id) };
};

describe('signups wait for an admin', () => {
  it('works only after the owner accepts', async () => {
    const own = await owner();
    const p = await signup();
    expect(p.done.status).toBe(202);
    expect(p.done.body.data).toEqual({ pendingApproval: true, email: p.email });
    expect(p.done.headers['set-cookie']).toBeUndefined();
    const blocked = await login(p.email);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('ACCOUNT_PENDING');
    // Someone without the password learns nothing about the account.
    expect((await login(p.email, 'WrongPass1234')).status).toBe(401);
    expect(await NotificationModel.countDocuments({ userId: own.id, dedupeKey: `signup-${p.id}` })).toBe(1);

    const list = await request(app).get('/api/v1/admin/signups?status=pending').set(auth(own.token)).expect(200);
    expect(list.body.data.map((s: { id: string }) => s.id)).toContain(p.id);
    // The switch on the account page cannot be used to skip accepting.
    await request(app).patch(`/api/v1/admin/accounts/${p.id}`).set(auth(own.token)).send({ status: 'active' }).expect(400);

    await request(app).post(`/api/v1/admin/signups/${p.id}/accept`).set(auth(own.token)).expect(200);
    await request(app).post(`/api/v1/admin/signups/${p.id}/accept`).set(auth(own.token)).expect(409);
    const inside = await login(p.email);
    expect(inside.status).toBe(200);
    const logs = await request(app).get('/api/v1/audit-logs').set(auth(inside.body.data.accessToken)).expect(200);
    expect(logs.body.data.map((l: { title: string }) => l.title)).toEqual(expect.arrayContaining(['Accepted a signup', 'Signed up']));
  });

  it('keeps a rejected person out, and the owner can still change their mind', async () => {
    const own = await owner();
    const p = await signup();
    await request(app).post(`/api/v1/admin/signups/${p.id}/reject`).set(auth(own.token)).send({ reason: 'Unknown company' }).expect(200);
    expect((await login(p.email)).body.error.code).toBe('ACCOUNT_REJECTED');
    await request(app).post(`/api/v1/admin/signups/${p.id}/accept`).set(auth(own.token)).expect(200);
    await login(p.email).expect(200);
  });

  it('applies to Google signups too', async () => {
    await owner();
    const g = { googleId: `g${uniq()}`, email: `g${uniq()}@gmail.com`, fullName: 'Gita', emailVerified: true, authoritative: true };
    const r = await googleSignup(g, { organizationName: 'G Co', fullName: 'Gita', phone: testPhone() } as Parameters<typeof googleSignup>[1], {});
    expect(r).toEqual({ pendingApproval: true, email: g.email });
    await expect(googleLogin(g, {})).rejects.toMatchObject({ code: 'GOOGLE_PENDING' });
  });

  it('is decided only by the platform owner; invited people and existing accounts are not held up', async () => {
    const own = await owner();
    env.SIGNUP_APPROVAL = false;
    const org = await registerOrg();
    env.SIGNUP_APPROVAL = true;
    await login(org.user.email).expect(200);
    const p = await signup();
    await request(app).post(`/api/v1/admin/signups/${p.id}/accept`).set(auth(org.token)).expect(403);
    await request(app).post(`/api/v1/admin/signups/${p.id}/reject`).set(auth(org.token)).send({}).expect(403);

    const email = `inv${uniq()}@t.dev`;
    const inv = await request(app).post('/api/v1/users/invitations').set(auth(org.token)).send({ email, role: 'viewer' }).expect(201);
    const again = await request(app).post(`/api/v1/users/invitations/${inv.body.data.id}/resend`).set(auth(org.token)).expect(200);
    await request(app).post(`/api/v1/users/invitations/${inv.body.data.id}/resend`).set(auth(own.token)).expect(404);
    const accept = (link: string) => request(app).post('/api/v1/auth/accept-invitation').send({ token: new URL(link).searchParams.get('token'), fullName: 'Ivy Invited', password: PASSWORD });
    await accept(inv.body.data.inviteLink).expect(400); // the earlier link stopped working
    const joined = await accept(again.body.data.inviteLink).expect(201);
    expect(joined.body.data.accessToken).toBeTruthy();
    const list = await request(app).get('/api/v1/users/invitations').set(auth(org.token)).expect(200);
    expect(list.body.data[0]).toMatchObject({ email, status: 'accepted', invitedBy: 'Admin User' });
  });

  it('starts at once when nobody could accept it', async () => {
    await UserModel.updateMany({}, { $unset: { platformOwner: 1 } });
    await UserModel.updateMany({ role: 'super_admin' }, { role: 'org_admin' });
    expect((await signup()).done.status).toBe(201);
  });
});
