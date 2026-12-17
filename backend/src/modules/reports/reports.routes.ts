import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { rateLimit } from '../../middleware/rate-limit';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { ok, created } from '../../common/responses';
import { paginationSchema } from '../../common/utils/pagination';
import { audit } from '../audit-logs/audit-logs.service';
import { ROLE_PERMISSIONS } from '../permissions/permissions';
import { FREQUENCIES, REPORT_TYPES, type ReportType } from './report.model';
import * as svc from './reports.service';

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const range = z.object({ type: z.enum(REPORT_TYPES), from: z.coerce.date(), to: z.coerce.date() })
  .refine((q) => q.from < q.to, '"from" must be before "to"')
  .refine((q) => q.to.getTime() - q.from.getTime() <= 400 * 86400_000, 'Range too large (max 400 days)');
const schedule = z.object({
  name: z.string().trim().min(1).max(160), type: z.enum(REPORT_TYPES), frequency: z.enum(FREQUENCIES), hour: z.number().int().min(0).max(23).default(8),
  recipients: z.array(oid).min(1).max(50),
});
const perms = (role: string) => (ROLE_PERMISSIONS as Record<string, string[]>)[role] ?? [];

export const reportsRouter = Router();
reportsRouter.use(authenticate);

reportsRouter.get('/types', authorize('analytics:read'), h(async (req, res) => ok(res, svc.listReportTypes(perms(req.auth!.role)))));

/** Streams CSV directly (no copy kept). */
reportsRouter.get('/export', authorize('reports:manage'), rateLimit({ windowSec: 60, max: 10, prefix: 'report-export' }), validate({ query: range }), h(async (req, res) => {
  const { type, from, to } = req.vquery as { type: ReportType; from: Date; to: Date };
  svc.assertReportAllowed(type, perms(req.auth!.role));
  await audit(req, 'report.exported', 'report', type, { from, to });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${svc.reportFilename(type, from, to)}"`);
  res.setHeader('Cache-Control', 'no-store');
  await svc.writeCsv(type, req.auth!.orgId, from, to, res);
  res.end();
}));

reportsRouter.post('/runs', authorize('reports:manage'), rateLimit({ windowSec: 60, max: 10, prefix: 'report-run' }), validate({ body: range }), h(async (req, res) => {
  svc.assertReportAllowed(req.body.type, perms(req.auth!.role));
  const run = await svc.generateRun(req.auth!.orgId, req.body.type, req.body.from, req.body.to, { requestedBy: req.auth!.userId });
  await audit(req, 'report.generated', 'report', String(run!._id), { type: req.body.type });
  created(res, run);
}));
reportsRouter.get('/runs', authorize('reports:manage'), validate({ query: paginationSchema }), h(async (req, res) => {
  const r = await svc.listRuns(req.auth!.orgId, req.vquery);
  ok(res, r.items, r.meta);
}));
reportsRouter.get('/runs/:id/download', authorize('reports:manage'), validate({ params: z.object({ id: oid }) }), h(async (req, res) => {
  const f = await svc.runFile(req.auth!.orgId, req.params.id as string);
  svc.assertReportAllowed(f.type, perms(req.auth!.role));
  await audit(req, 'report.downloaded', 'report', req.params.id as string);
  res.setHeader('Cache-Control', 'no-store');
  res.download(f.path, f.filename);
}));

reportsRouter.get('/schedules', authorize('reports:manage'), h(async (req, res) => ok(res, await svc.listSchedules(req.auth!.orgId))));
reportsRouter.post('/schedules', authorize('reports:manage'), validate({ body: schedule }), h(async (req, res) => {
  svc.assertReportAllowed(req.body.type, perms(req.auth!.role));
  const s = await svc.createSchedule(req.auth!.orgId, req.auth!.userId, req.body);
  await audit(req, 'report.scheduled', 'scheduled_report', String(s._id), { type: req.body.type, frequency: req.body.frequency });
  created(res, s);
}));
reportsRouter.patch('/schedules/:id', authorize('reports:manage'), validate({ params: z.object({ id: oid }), body: schedule.omit({ type: true }).partial().extend({ active: z.boolean().optional() }) }), h(async (req, res) => {
  const s = await svc.updateSchedule(req.auth!.orgId, req.params.id as string, req.body);
  await audit(req, 'report.schedule_updated', 'scheduled_report', req.params.id as string);
  ok(res, s);
}));
reportsRouter.delete('/schedules/:id', authorize('reports:manage'), validate({ params: z.object({ id: oid }) }), h(async (req, res) => {
  await svc.deleteSchedule(req.auth!.orgId, req.params.id as string);
  await audit(req, 'report.schedule_deleted', 'scheduled_report', req.params.id as string);
  ok(res, { deleted: true });
}));
