import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, uniq, registerOrg } from './helpers';
import { env } from '../src/config/env';
import { ensureEnvAdmin } from '../src/modules/auth/env-admin';
import { UserModel } from '../src/modules/users/user.model';

const original = { ...env };
afterEach(() => Object.assign(env, { ADMIN_EMAIL: original.ADMIN_EMAIL, ADMIN_PASSWORD: original.ADMIN_PASSWORD, ADMIN_NAME: original.ADMIN_NAME, ADMIN_ORG_NAME: original.ADMIN_ORG_NAME }));

const login = (email: string, password: string) => request(app).post('/api/v1/auth/login').send({ email, password });

describe('admin account from .env', () => {
  it('creates the admin, then keeps password, name, status and role in sync', async () => {
    const email = `envadmin${uniq()}@t.dev`;
    Object.assign(env, { ADMIN_EMAIL: email, ADMIN_PASSWORD: 'FirstPass1234', ADMIN_NAME: 'Env Admin', ADMIN_ORG_NAME: `Env Org ${uniq()}` });
    expect(await ensureEnvAdmin()).toEqual({ created: true });
    const first = await login(email, 'FirstPass1234');
    expect(first.status).toBe(200);
    expect(first.body.data.user.role).toBe('org_admin');
    expect(await ensureEnvAdmin()).toEqual({ unchanged: true });

    // Someone disabled and demoted the account; the password in .env changed.
    await UserModel.updateOne({ email }, { status: 'disabled', role: 'viewer' });
    Object.assign(env, { ADMIN_PASSWORD: 'SecondPass5678', ADMIN_NAME: 'Renamed Admin' });
    expect(await ensureEnvAdmin()).toEqual({ updated: ['password', 'name', 're-enabled', 'role'] });
    expect((await login(email, 'FirstPass1234')).status).toBe(401);
    const second = await login(email, 'SecondPass5678');
    expect(second.status).toBe(200);
    expect(second.body.data.user).toMatchObject({ role: 'org_admin', fullName: 'Renamed Admin', status: 'active' });
    // The old session was signed out.
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${first.body.data.accessToken}`)).status).toBe(401);
  });

  it('joins an existing organization by name and refuses weak passwords', async () => {
    const orgName = `Existing Org ${uniq()}`;
    const owner = { body: { data: { user: (await registerOrg({ organizationName: orgName, fullName: 'Owner', email: `owner${uniq()}@t.dev` })).user } } };
    const email = `joiner${uniq()}@t.dev`;
    Object.assign(env, { ADMIN_EMAIL: email, ADMIN_PASSWORD: 'weak', ADMIN_ORG_NAME: orgName });
    expect(await ensureEnvAdmin()).toEqual({ skipped: 'weak password' });
    expect(await UserModel.exists({ email })).toBeNull();
    env.ADMIN_PASSWORD = 'JoinerPass1234';
    expect(await ensureEnvAdmin()).toEqual({ created: true });
    const u = await UserModel.findOne({ email }).lean();
    expect(String(u!.organizationId)).toBe(owner.body.data.user.organizationId);
  });
});
