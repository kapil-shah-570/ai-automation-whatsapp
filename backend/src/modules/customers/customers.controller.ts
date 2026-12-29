import type { Request, Response } from 'express';
import * as svc from './customers.service';
import { streamCustomersCsv } from './customers.export';
import { ok, created } from '../../common/responses';
import { audit } from '../audit-logs/audit-logs.service';
import { Forbidden } from '../../common/errors';
import { hasPermission } from '../permissions/permissions';

const org = (req: Request) => req.auth!.orgId;
const id = (req: Request) => req.params.id as string;

export const list = async (req: Request, res: Response) => { const r = await svc.listCustomers(org(req), req.vquery); ok(res, r.items, r.meta); };
export const get = async (req: Request, res: Response) => ok(res, await svc.getCustomer(org(req), id(req)));
export const create = async (req: Request, res: Response) => created(res, await svc.createCustomer(org(req), req.auth!.userId, req.body));
export const update = async (req: Request, res: Response) => ok(res, await svc.updateCustomer(org(req), req.auth!.userId, id(req), req.body));
export const remove = async (req: Request, res: Response) => {
  if (req.query.permanent === 'true') {
    if (!hasPermission(req.auth!.role, 'customers:delete')) throw Forbidden('Missing permission: customers:delete');
    await svc.deleteCustomerPermanently(org(req), id(req));
    await audit(req, 'customer.deleted_permanently', 'customer', id(req));
    ok(res, { deleted: true });
    return;
  }
  await svc.archiveCustomer(org(req), id(req), true);
  await audit(req, 'customer.archived', 'customer', id(req));
  ok(res, { archived: true });
};
export const restore = async (req: Request, res: Response) => { await svc.archiveCustomer(org(req), id(req), false); ok(res, { restored: true }); };
export const bulk = async (req: Request, res: Response) => {
  if (req.body.action === 'delete' && !hasPermission(req.auth!.role, 'customers:delete')) throw Forbidden('Missing permission: customers:delete');
  const r = await svc.bulkAction(org(req), req.auth!.userId, req.body);
  await audit(req, `customer.bulk_${req.body.action}`, 'customer', undefined, { count: req.body.ids.length });
  ok(res, r);
};
export const exportCsv = async (req: Request, res: Response) => {
  await audit(req, 'customer.exported', 'customer', undefined, { filters: req.vquery });
  await streamCustomersCsv(org(req), req.vquery, res);
};
export const timeline = async (req: Request, res: Response) => { const r = await svc.timeline(org(req), id(req), req.vquery); ok(res, r.items, r.meta); };
export const addNote = async (req: Request, res: Response) => { await svc.addNote(org(req), req.auth!.userId, id(req), req.body.body); created(res, { ok: true }); };
export const consent = async (req: Request, res: Response) => {
  await svc.setConsent(org(req), req.auth!.userId, id(req), req.body.channel, req.body.status, 'manual', req.body.note);
  await audit(req, 'customer.consent_changed', 'customer', id(req), req.body);
  ok(res, await svc.getCustomer(org(req), id(req)));
};
export const duplicates = async (req: Request, res: Response) => ok(res, await svc.findPotentialDuplicates(org(req)));
export const merge = async (req: Request, res: Response) => {
  const r = await svc.mergeCustomers(org(req), req.auth!.userId, req.body.targetId, req.body.sourceIds);
  await audit(req, 'customer.merged', 'customer', req.body.targetId, { sourceIds: req.body.sourceIds });
  ok(res, r);
};
export const facets = async (req: Request, res: Response) => ok(res, await svc.facets(org(req)));
export const files = async (req: Request, res: Response) => ok(res, await svc.contactFiles(org(req)));
export const dataExport = async (req: Request, res: Response) => {
  await audit(req, 'customer.data_exported', 'customer', id(req));
  res.setHeader('Content-Disposition', `attachment; filename="customer-${id(req)}.json"`);
  ok(res, await svc.exportCustomerData(org(req), id(req)));
};
