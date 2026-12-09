import { Router } from 'express';
import { authRouter } from './modules/auth/auth.routes';
import { usersRouter } from './modules/users/users.routes';
import { organizationsRouter } from './modules/organizations/organizations.routes';
import { rolesRouter } from './modules/roles/roles.routes';
import { auditLogsRouter } from './modules/audit-logs/audit-logs.routes';
import { jobsRouter } from './modules/system/jobs.routes';

export const apiRouter = Router();
apiRouter.use('/auth', authRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/organizations', organizationsRouter);
apiRouter.use('/roles', rolesRouter);
apiRouter.use('/audit-logs', auditLogsRouter);
apiRouter.use('/jobs', jobsRouter);
