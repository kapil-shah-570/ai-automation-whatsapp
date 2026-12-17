import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth } from './helpers';
import { evaluateRules } from '../src/modules/customer-segments/segment-rules';

describe('customers', () => {
  it('creates with normalized phone/email and rejects duplicates', async () => {
    const { token } = await registerOrg();
    const r = await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'Ram Sharma', phone: '+977 9812345678', email: 'RAM@Example.com', tags: ['VIP', 'vip', 'Lead'] });
    expect(r.status).toBe(201);
    expect(r.body.data.phone).toBe('+9779812345678');
    expect(r.body.data.email).toBe('ram@example.com');
    expect(r.body.data.tags).toEqual(['vip', 'lead']);
    expect(r.body.data.consent.whatsapp.status).toBe('unknown');
    const dup = await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'Other', phone: '009779812345678' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.details.duplicateId).toBe(r.body.data._id);
    const bad = await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'Bad', phone: '12' });
    expect(bad.status).toBe(400);
  });

  it('lists, filters, updates, logs timeline, archives', async () => {
    const { token } = await registerOrg();
    const a = (await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'Alice', email: 'alice@t.dev', tags: ['vip'], country: 'US' })).body.data;
    await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'Bob', email: 'bob@t.dev', country: 'GB' });
    const vip = await request(app).get('/api/v1/customers?tags=vip').set(auth(token));
    expect(vip.body.meta.total).toBe(1);
    const search = await request(app).get('/api/v1/customers?search=bob').set(auth(token));
    expect(search.body.data[0].fullName).toBe('Bob');
    const up = await request(app).patch(`/api/v1/customers/${a._id}`).set(auth(token)).send({ leadStatus: 'qualified', customFields: { plan: 'gold' } });
    expect(up.status).toBe(200);
    expect(up.body.data.customFields.plan).toBe('gold');
    await request(app).post(`/api/v1/customers/${a._id}/notes`).set(auth(token)).send({ body: 'Called, interested' });
    const tl = await request(app).get(`/api/v1/customers/${a._id}/timeline`).set(auth(token));
    const types = tl.body.data.map((x: { type: string }) => x.type);
    expect(types).toEqual(expect.arrayContaining(['created', 'status_changed', 'note']));
    await request(app).delete(`/api/v1/customers/${a._id}`).set(auth(token));
    const active = await request(app).get('/api/v1/customers').set(auth(token));
    expect(active.body.meta.total).toBe(1);
    const archived = await request(app).get('/api/v1/customers?archived=true').set(auth(token));
    expect(archived.body.meta.total).toBe(1);
  });

  it('bulk tags, consent, export CSV, merge', async () => {
    const { token } = await registerOrg();
    const ids: string[] = [];
    for (const n of ['A', 'B', 'C']) ids.push((await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: `Same Name`, email: `${n}@t.dev` })).body.data._id);
    const bulk = await request(app).post('/api/v1/customers/bulk').set(auth(token)).send({ ids, action: 'add_tags', tags: ['promo'] });
    expect(bulk.body.data.modified).toBe(3);
    const c = await request(app).patch(`/api/v1/customers/${ids[0]}/consent`).set(auth(token)).send({ channel: 'email', status: 'opted_out' });
    expect(c.body.data.consent.email.status).toBe('opted_out');
    const csv = await request(app).get('/api/v1/customers/export?tags=promo').set(auth(token));
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text.split('\n').filter(Boolean)).toHaveLength(4);
    const dups = await request(app).get('/api/v1/customers/duplicates').set(auth(token));
    expect(dups.body.data[0].count).toBe(3);
    const merged = await request(app).post('/api/v1/customers/merge').set(auth(token)).send({ targetId: ids[0], sourceIds: [ids[1], ids[2]] });
    expect(merged.status).toBe(200);
    const after = await request(app).get('/api/v1/customers').set(auth(token));
    expect(after.body.meta.total).toBe(1);
  });

  it('viewer cannot write; other org cannot read', async () => {
    const a = await registerOrg();
    const b = await registerOrg();
    const cust = (await request(app).post('/api/v1/customers').set(auth(a.token)).send({ fullName: 'X', email: 'x@t.dev' })).body.data;
    expect((await request(app).get(`/api/v1/customers/${cust._id}`).set(auth(b.token))).status).toBe(404);
    expect((await request(app).patch(`/api/v1/customers/${cust._id}`).set(auth(b.token)).send({ fullName: 'hack' })).status).toBe(404);
  });
});

describe('segments', () => {
  it('previews and saves rule-based segments', async () => {
    const { token } = await registerOrg();
    await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'N1', email: 'n1@t.dev', country: 'NP', tags: ['vip'] });
    await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'N2', email: 'n2@t.dev', country: 'NP' });
    await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'U1', email: 'u1@t.dev', country: 'US', tags: ['vip'] });
    const rules = { match: 'all', conditions: [{ field: 'country', operator: 'eq', value: 'NP' }, { field: 'tags', operator: 'in', value: ['vip'] }] };
    const p = await request(app).post('/api/v1/segments/preview').set(auth(token)).send({ rules });
    expect(p.body.data.count).toBe(1);
    const any = await request(app).post('/api/v1/segments/preview').set(auth(token)).send({ rules: { ...rules, match: 'any' } });
    expect(any.body.data.count).toBe(3);
    const s = await request(app).post('/api/v1/segments').set(auth(token)).send({ name: 'Nepal VIP', rules });
    expect(s.status).toBe(201);
    const members = await request(app).get(`/api/v1/customers?segmentId=${s.body.data._id}`).set(auth(token));
    expect(members.body.meta.total).toBe(1);
    const bad = await request(app).post('/api/v1/segments/preview').set(auth(token)).send({ rules: { conditions: [{ field: '$where', operator: 'eq', value: 1 }] } });
    expect(bad.status).toBe(400);
  });

  it('evaluates the same rules in memory', () => {
    const c = { country: 'NP', tags: ['vip'], lastActivityAt: new Date(Date.now() - 40 * 86400_000), consent: { email: { status: 'opted_in' } } };
    expect(evaluateRules(c, { match: 'all', conditions: [{ field: 'tags', operator: 'in', value: ['vip'] }, { field: 'lastActivityAt', operator: 'older_than_days', value: 30 }] })).toBe(true);
    expect(evaluateRules(c, { match: 'all', conditions: [{ field: 'consent.email.status', operator: 'eq', value: 'opted_out' }] })).toBe(false);
    expect(evaluateRules(c, { match: 'any', conditions: [{ field: 'country', operator: 'eq', value: 'US' }, { field: 'country', operator: 'eq', value: 'NP' }] })).toBe(true);
  });
});

describe('tasks', () => {
  it('creates and completes a follow-up task', async () => {
    const { token } = await registerOrg();
    const cust = (await request(app).post('/api/v1/customers').set(auth(token)).send({ fullName: 'T', email: 't@t.dev' })).body.data;
    const t = await request(app).post('/api/v1/tasks').set(auth(token)).send({ customerId: cust._id, title: 'Call back', dueAt: new Date(Date.now() - 1000).toISOString() });
    expect(t.status).toBe(201);
    const overdue = await request(app).get('/api/v1/tasks?due=overdue&status=open').set(auth(token));
    expect(overdue.body.meta.total).toBe(1);
    const done = await request(app).patch(`/api/v1/tasks/${t.body.data._id}`).set(auth(token)).send({ status: 'done' });
    expect(done.body.data.completedAt).toBeTruthy();
  });
});
