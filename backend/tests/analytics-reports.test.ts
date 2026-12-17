import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, uniq } from './helpers';
import { csvCell, computeNextRun, runDueReports } from '../src/modules/reports/reports.service';
import { ScheduledReportModel, ReportRunModel } from '../src/modules/reports/report.model';
import { NotificationModel } from '../src/modules/notifications/notification.model';
import { UserModel } from '../src/modules/users/user.model';
import { signAccessToken } from '../src/middleware/auth';

const claims = (token: string) => JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as { sub: string; org: string };
const addCustomer = (token: string, body: Record<string, unknown>) =>
  request(app).post('/api/v1/customers').set(auth(token)).send({ phone: `+97798${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, ...body }).expect(201);

describe('analytics & reports', () => {
  it('computes dashboard metrics from live data, isolated per organization', async () => {
    const a = await registerOrg();
    const b = await registerOrg();
    await addCustomer(a.token, { fullName: 'One', leadStatus: 'qualified', source: 'referral' });
    await addCustomer(a.token, { fullName: 'Two', leadStatus: 'new' });
    await addCustomer(b.token, { fullName: 'Other org' });
    const r = await request(app).get('/api/v1/analytics/overview?days=7').set(auth(a.token));
    expect(r.status).toBe(200);
    expect(r.body.data.customers.total).toBe(2);
    expect(r.body.data.customers.newInPeriod).toBe(2);
    expect(r.body.data.customers.byLeadStatus).toMatchObject({ qualified: 1, new: 1 });
    expect(r.body.data.customers.bySource.referral).toBe(1);
    expect(r.body.data.messages.daily.reduce((s: number, d: { newCustomers: number }) => s + d.newCustomers, 0)).toBe(2);
    expect(r.body.data.ai.automationRate).toBeNull(); // no AI activity → no invented rate
    expect((await request(app).get('/api/v1/analytics/overview').set(auth(b.token))).body.data.customers.total).toBe(1);
  });

  it('exports CSV with formula-injection protection and enforces export permissions', async () => {
    const { token } = await registerOrg();
    await addCustomer(token, { fullName: '=HYPERLINK("http://evil")', email: `x${uniq()}@example.com`, tags: ['vip', 'b2b'] });
    const from = new Date(Date.now() - 86400_000).toISOString();
    const to = new Date(Date.now() + 60_000).toISOString();
    const r = await request(app).get(`/api/v1/reports/export?type=customers&from=${from}&to=${to}`).set(auth(token)).buffer(true).parse((res, cb) => { let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => cb(null, d)); });
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/text\/csv/);
    expect(r.headers['content-disposition']).toMatch(/attachment; filename="customers_/);
    const lines = (r.body as string).replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(lines[0]).toMatch(/^Name,Phone,Email/);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/^"'=HYPERLINK\(""http:\/\/evil""\)"/);
    expect(lines[1]).toContain('vip; b2b');
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('a,b')).toBe('"a,b"');

    // A viewer can see analytics but cannot export; a marketing manager cannot export the audit log.
    const { org } = claims(token);
    const mk = async (role: 'viewer' | 'marketing_manager') => {
      const u = await UserModel.create({ organizationId: org, email: `${role}${uniq()}@test.dev`, fullName: role, role });
      return signAccessToken({ sub: String(u._id), org, role, email: u.email });
    };
    const viewer = await mk('viewer');
    expect((await request(app).get('/api/v1/analytics/overview').set(auth(viewer))).status).toBe(200);
    expect((await request(app).get(`/api/v1/reports/export?type=customers&from=${from}&to=${to}`).set(auth(viewer))).status).toBe(403);
    const mm = await mk('marketing_manager');
    expect((await request(app).get(`/api/v1/reports/export?type=audit_logs&from=${from}&to=${to}`).set(auth(mm))).status).toBe(400);
    const types = await request(app).get('/api/v1/reports/types').set(auth(mm));
    expect(types.body.data.find((t: { type: string }) => t.type === 'customers').allowed).toBe(true);
    expect(types.body.data.find((t: { type: string }) => t.type === 'audit_logs').allowed).toBe(false);
    expect((await request(app).get(`/api/v1/reports/export?type=customers&from=${to}&to=${from}`).set(auth(token))).status).toBe(400);
  });

  it('generates stored reports, runs schedules once when due, and notifies recipients with a link only', async () => {
    const { token } = await registerOrg();
    const { sub, org } = claims(token);
    await addCustomer(token, { fullName: 'Scheduled Person' });
    const run = await request(app).post('/api/v1/reports/runs').set(auth(token)).send({ type: 'campaigns', from: new Date(Date.now() - 86400_000), to: new Date(Date.now() + 1000) });
    expect(run.status).toBe(201);
    expect(run.body.data.status).toBe('completed');
    const dl = await request(app).get(`/api/v1/reports/runs/${run.body.data._id}/download`).set(auth(token));
    expect(dl.status).toBe(200);
    expect(dl.text).toMatch(/^\uFEFF?Name,Channel,Status/);

    const s = await request(app).post('/api/v1/reports/schedules').set(auth(token)).send({ name: 'Daily customers', type: 'customers', frequency: 'daily', hour: 8, recipients: [sub] });
    expect(s.status).toBe(201);
    expect(new Date(s.body.data.nextRunAt).getTime()).toBeGreaterThan(Date.now());
    const other = await registerOrg();
    expect((await request(app).post('/api/v1/reports/schedules').set(auth(token)).send({ name: 'x', type: 'customers', frequency: 'daily', hour: 8, recipients: [claims(other.token).sub] })).status).toBe(400);

    await ScheduledReportModel.updateOne({ _id: s.body.data._id }, { nextRunAt: new Date(Date.now() - 1000), lastRunAt: new Date(Date.now() - 3600_000) });
    const [r1, r2] = await Promise.all([runDueReports(), runDueReports()]);
    expect(r1.ran + r2.ran).toBeGreaterThanOrEqual(1);
    const runs = await ReportRunModel.find({ scheduledReportId: s.body.data._id }).lean();
    expect(runs).toHaveLength(1);
    expect(runs[0]!.rows).toBe(1);
    const after = await ScheduledReportModel.findById(s.body.data._id).lean();
    expect(after!.nextRunAt.getTime()).toBeGreaterThan(Date.now());
    const n = await NotificationModel.findOne({ organizationId: org, title: 'Report ready: Daily customers' }).lean();
    expect(n!.link).toBe(`/reports?run=${runs[0]!._id}`);
    expect(n!.body).not.toContain('Scheduled Person');
    expect(await UserModel.exists({ _id: sub })).toBeTruthy();
  });

  it('computes next run times in the organization time zone', () => {
    const base = new Date('2026-03-04T10:30:00Z'); // Wednesday
    expect(computeNextRun('daily', 8, 'UTC', base).toISOString()).toBe('2026-03-05T08:00:00.000Z');
    expect(computeNextRun('daily', 8, 'Asia/Kathmandu', base).toISOString()).toBe('2026-03-05T02:15:00.000Z');
    expect(computeNextRun('weekly', 9, 'UTC', base).toISOString()).toBe('2026-03-09T09:00:00.000Z');
    expect(computeNextRun('monthly', 0, 'UTC', base).toISOString()).toBe('2026-04-01T00:00:00.000Z');
  });
});
