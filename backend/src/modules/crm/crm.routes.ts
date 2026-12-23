import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { audit } from '../audit-logs/audit-logs.service';
import * as svc from './crm.service';

export const tasksRouter = Router();
export const customFieldsRouter = Router();
const oid = z.string().regex(/^[a-f0-9]{24}$/);
const idP = z.object({ id: oid });

const taskBody = z.object({
  customerId: oid.optional(), title: z.string().trim().min(1).max(200), description: z.string().max(5000).optional(),
  type: z.enum(['follow_up', 'call', 'email', 'meeting', 'other']).optional(), dueAt: z.coerce.date().optional(),
  assignedTo: oid.nullable().optional(), status: z.enum(['open', 'done', 'cancelled']).optional(),
});
tasksRouter.use(authenticate);
tasksRouter.get('/', authorize('customers:read'), validate({ query: paginationSchema.extend({ status: z.enum(['open', 'done', 'cancelled']).optional(), customerId: oid.optional(), assignedTo: z.union([oid, z.literal('none')]).optional(), due: z.enum(['overdue', 'today', 'upcoming']).optional() }) }), h(async (req, res) => {
  const r = await svc.listTasks(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
tasksRouter.post('/', authorize('tasks:manage'), validate({ body: taskBody }), h(async (req, res) => created(res, await svc.createTask(req.auth!.orgId, req.auth!.userId, req.body))));
tasksRouter.patch('/:id', authorize('tasks:manage'), validate({ params: idP, body: taskBody.partial() }), h(async (req, res) => ok(res, await svc.updateTask(req.auth!.orgId, req.auth!.userId, req.params.id as string, req.body))));
tasksRouter.delete('/:id', authorize('tasks:manage'), validate({ params: idP }), h(async (req, res) => { await svc.deleteTask(req.auth!.orgId, req.params.id as string); ok(res, { deleted: true }); }));

customFieldsRouter.use(authenticate);
customFieldsRouter.get('/', authorize('customers:read'), h(async (req, res) => ok(res, await svc.listCustomFields(req.auth!.orgId))));
customFieldsRouter.put('/', authorize('settings:manage'), validate({ body: z.object({ key: z.string().regex(/^[A-Za-z0-9_]{1,50}$/), label: z.string().trim().min(1).max(80), type: z.enum(['text', 'number', 'date', 'boolean', 'select']), options: z.array(z.string().max(80)).max(100).optional(), required: z.boolean().optional() }) }), h(async (req, res) => {
  const f = await svc.upsertCustomField(req.auth!.orgId, req.body);
  await audit(req, 'custom_field.upserted', 'custom_field', String(f?._id), { key: req.body.key });
  ok(res, f);
}));
customFieldsRouter.delete('/:id', authorize('settings:manage'), validate({ params: idP }), h(async (req, res) => { await svc.deleteCustomField(req.auth!.orgId, req.params.id as string); ok(res, { deleted: true }); }));
