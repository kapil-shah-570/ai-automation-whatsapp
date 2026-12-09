import request from 'supertest';
import { createApp } from '../src/app';

export const app = createApp();
let n = 0;
export const uniq = () => `${Date.now()}${++n}${Math.floor(Math.random() * 1000)}`;
export const PASSWORD = 'StrongPass123';

export const registerOrg = async (overrides: Partial<{ organizationName: string; email: string; fullName: string }> = {}) => {
  const id = uniq();
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ organizationName: `Org ${id}`, fullName: 'Admin User', email: `admin${id}@test.dev`, password: PASSWORD, ...overrides });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  return { token: res.body.data.accessToken as string, user: res.body.data.user, cookie };
};

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
