import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { ok } from '../../common/responses';
import { ROLES, ROLE_LABELS, ROLE_PERMISSIONS, assignableRoles } from '../permissions/permissions';

export const rolesRouter = Router();
rolesRouter.get('/', authenticate, (req, res) => {
  ok(res, {
    roles: ROLES.map((r) => ({ key: r, label: ROLE_LABELS[r], permissions: ROLE_PERMISSIONS[r] })),
    assignable: assignableRoles(req.auth!.role),
  });
});
