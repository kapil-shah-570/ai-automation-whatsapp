import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { imapClient } from '../src/modules/email/providers/mailbox/mailbox.provider';
import { assertPublicHost, isPrivateIp, publicFetchInit } from '../src/common/utils/safe-net';
import { UserModel } from '../src/modules/users/user.model';
import { sha256 } from '../src/common/utils/crypto';

describe('SSRF protection', () => {
  it('treats loopback, private, link-local (cloud metadata), CGNAT and mapped forms as private', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '198.18.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', '64:ff9b::10.0.0.1', 'not-an-ip']) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
    for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8']) expect(isPrivateIp(ip), ip).toBe(false);
  });

  let server: http.Server;
  let port = 0;
  beforeAll(async () => { server = http.createServer((_q, r) => r.end('internal secret')); await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok)); port = (server.address() as { port: number }).port; });
  afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

  it('blocks a name that resolves to a private address at connect time (DNS rebinding safe)', async () => {
    await expect(fetch(`http://localhost:${port}/`, publicFetchInit())).rejects.toThrow();
    const allowed = await fetch(`http://localhost:${port}/`, publicFetchInit(true)); // explicitly allowed: works
    expect(await allowed.text()).toBe('internal secret');
  });

  it('refuses private mail servers unless allowed', async () => {
    await expect(assertPublicHost('127.0.0.1', false)).rejects.toThrow(/private/);
    await expect(assertPublicHost('localhost', false)).rejects.toThrow(/private/);
    await expect(assertPublicHost('127.0.0.1', true)).resolves.toBeUndefined();
  });
});

describe('sessions', () => {
  it('a password reset ends access tokens that were already handed out', async () => {
    const { token, user } = await registerOrg();
    expect((await request(app).get('/api/v1/auth/me').set(auth(token))).status).toBe(200);
    await new Promise((r) => setTimeout(r, 1100)); // token "iat" has 1-second resolution
    const reset = 'b'.repeat(64);
    await UserModel.updateOne({ _id: user.id }, { passwordResetTokenHash: sha256(reset), passwordResetExpires: new Date(Date.now() + 60_000) });
    await request(app).post('/api/v1/auth/reset-password').send({ token: reset, password: 'BrandNewPass789' }).expect(200);
    expect((await request(app).get('/api/v1/auth/me').set(auth(token))).status).toBe(401);
    const login = await request(app).post('/api/v1/auth/login').send({ email: user.email, password: 'BrandNewPass789' });
    expect(login.status).toBe(200);
    expect((await request(app).get('/api/v1/auth/me').set(auth(login.body.data.accessToken))).status).toBe(200);
  });
});

describe('mailbox connection errors', () => {
  it('do not crash the process when the IMAP socket times out', () => {
    const client = imapClient({ username: 'u@example.com', password: 'x' }, { address: 'u@example.com', imapHost: 'imap.example.com', smtpHost: 'smtp.example.com' } as never);
    expect(() => client.emit('error', Object.assign(new Error('Socket timeout'), { code: 'ETIMEOUT' }))).not.toThrow();
  });
});
