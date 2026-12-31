import type { Request, Response } from 'express';
import * as svc from './users.service';
import { ok, created } from '../../common/responses';
import { audit } from '../audit-logs/audit-logs.service';

export const list = async (req: Request, res: Response) => {
  const { items, meta } = await svc.listUsers(req.auth!.orgId, req.vquery);
  ok(res, items, meta);
};
export const get = async (req: Request, res: Response) => ok(res, await svc.getUser(req.auth!.orgId, req.params.id as string));
export const update = async (req: Request, res: Response) => {
  const u = await svc.updateUser(req.auth!, req.params.id as string, req.body);
  await audit(req, 'user.updated', 'user', u.id, req.body);
  ok(res, u);
};
export const updateMe = async (req: Request, res: Response) => ok(res, await svc.updateProfile(req.auth!.userId, req.body));
export const invite = async (req: Request, res: Response) => {
  const inv = await svc.inviteUser(req.auth!, req.body.email, req.body.role);
  await audit(req, 'user.invited', 'invitation', inv.id, { email: inv.email, role: inv.role });
  created(res, inv);
};
export const invitations = async (req: Request, res: Response) => ok(res, await svc.listInvitations(req.auth!.orgId));
export const resendInvitation = async (req: Request, res: Response) => {
  const inv = await svc.resendInvitation(req.auth!, req.params.id as string);
  await audit(req, 'invitation.resent', 'invitation', inv.id, { email: inv.email, role: inv.role });
  ok(res, inv);
};
export const revokeInvitation = async (req: Request, res: Response) => {
  await svc.revokeInvitation(req.auth!.orgId, req.params.id as string);
  await audit(req, 'invitation.revoked', 'invitation', req.params.id as string);
  ok(res, { revoked: true });
};
