import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, registerOrg, auth, PASSWORD, uniq } from './helpers';
import { ConversationModel } from '../src/modules/conversations/conversation.model';
import { TaskModel } from '../src/modules/crm/task.model';

/** Invites someone and returns their session. */
const addMember = async (adminToken: string, role: string, fullName: string) => {
  const inv = await request(app).post('/api/v1/users/invitations').set(auth(adminToken)).send({ email: `${role}${uniq()}@t.dev`, role });
  const token = new URL(inv.body.data.inviteLink).searchParams.get('token');
  const acc = await request(app).post('/api/v1/auth/accept-invitation').send({ token, fullName, password: PASSWORD });
  expect(acc.status).toBe(201);
  return { token: acc.body.data.accessToken as string, id: acc.body.data.user.id as string, cookie: ([] as string[]).concat(acc.headers['set-cookie']) };
};

describe('admin control center', () => {
  it('shows who is working on what and what each person did', async () => {
    const admin = await registerOrg();
    const agent = await addMember(admin.token, 'support_agent', 'Sita Agent');
    const cust = (await request(app).post('/api/v1/customers').set(auth(agent.token)).send({ fullName: 'Ram Customer', email: `c${uniq()}@t.dev` })).body.data;
    await request(app).post(`/api/v1/customers/${cust._id}/notes`).set(auth(agent.token)).send({ body: 'Called back' });
    await request(app).post('/api/v1/tasks').set(auth(admin.token)).send({ title: 'Overdue call', assignedTo: agent.id, dueAt: new Date(Date.now() - 3600_000) });
    const done = (await request(app).post('/api/v1/tasks').set(auth(admin.token)).send({ title: 'Quick follow up', assignedTo: agent.id })).body.data;
    await request(app).patch(`/api/v1/tasks/${done._id}`).set(auth(agent.token)).send({ status: 'done' });
    await request(app).post('/api/v1/tasks').set(auth(admin.token)).send({ title: 'Nobody yet' });

    const ov = await request(app).get('/api/v1/admin/overview?days=7').set(auth(admin.token));
    expect(ov.status).toBe(200);
    const row = ov.body.data.team.find((u: { id: string }) => u.id === agent.id);
    expect(row.working).toMatchObject({ openTasks: 1, overdueTasks: 1 });
    expect(row.done.tasksCompleted).toBe(1);
    expect(ov.body.data.totals).toMatchObject({ users: 2, unassignedTasks: 1, openTasks: 2 });

    const tl = await request(app).get(`/api/v1/admin/users/${agent.id}/activity`).set(auth(admin.token));
    expect(tl.status).toBe(200);
    expect(tl.body.data.items.map((i: { title: string }) => i.title)).toEqual(expect.arrayContaining([expect.stringMatching(/note/i)]));

    // Only admins can open the control center.
    expect((await request(app).get('/api/v1/admin/overview').set(auth(agent.token))).status).toBe(403);
  });

  it('signs a user out everywhere immediately', async () => {
    const admin = await registerOrg();
    const emp = await addMember(admin.token, 'employee', 'Hari Employee');
    expect((await request(app).get('/api/v1/auth/me').set(auth(emp.token))).status).toBe(200);
    const r = await request(app).post(`/api/v1/admin/users/${emp.id}/sign-out`).set(auth(admin.token));
    expect(r.status).toBe(200);
    expect((await request(app).get('/api/v1/auth/me').set(auth(emp.token))).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', emp.cookie)).status).toBe(401);
    // Admins cannot sign themselves out this way.
    expect((await request(app).post(`/api/v1/admin/users/${admin.user.id}/sign-out`).set(auth(admin.token))).status).toBe(400);
  });

  it('hands over open work and controls tasks in bulk', async () => {
    const admin = await registerOrg();
    const a = await addMember(admin.token, 'support_agent', 'Leaving Agent');
    const b = await addMember(admin.token, 'support_agent', 'Cover Agent');
    const cust = (await request(app).post('/api/v1/customers').set(auth(admin.token)).send({ fullName: 'Handover Cust', email: `h${uniq()}@t.dev` })).body.data;
    const ids: string[] = [];
    for (const title of ['One', 'Two']) ids.push((await request(app).post('/api/v1/tasks').set(auth(admin.token)).send({ title, assignedTo: a.id })).body.data._id);
    await ConversationModel.create({ organizationId: admin.user.organizationId, customerId: cust._id, channel: 'email', assignedTo: a.id });

    const h = await request(app).post(`/api/v1/admin/users/${a.id}/hand-over`).set(auth(admin.token)).send({ toUserId: b.id });
    expect(h.status).toBe(200);
    expect(h.body.data).toMatchObject({ tasks: 2, conversations: 1, contacts: 0 });
    expect(await TaskModel.countDocuments({ assignedTo: b.id, status: 'open' })).toBe(2);

    const done = await request(app).post('/api/v1/admin/tasks/bulk').set(auth(admin.token)).send({ ids, action: 'complete' });
    expect(done.body.data.modified).toBe(2);
    expect(await TaskModel.countDocuments({ _id: { $in: ids }, status: 'done', completedAt: { $ne: null } })).toBe(2);
    const reopen = await request(app).post('/api/v1/admin/tasks/bulk').set(auth(admin.token)).send({ ids, action: 'reopen' });
    expect(reopen.body.data.modified).toBe(2);
    const unassigned = await request(app).post('/api/v1/admin/tasks/bulk').set(auth(admin.token)).send({ ids: [ids[0]], action: 'reassign', assignedTo: null });
    expect(unassigned.body.data.modified).toBe(1);
    const list = await request(app).get('/api/v1/tasks?assignedTo=none&status=open').set(auth(admin.token));
    expect(list.body.meta.total).toBe(1);
  });
});
