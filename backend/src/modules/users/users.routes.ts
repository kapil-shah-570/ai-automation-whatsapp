import { Router } from 'express';
import * as c from './users.controller';
import * as v from './users.validators';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';

export const usersRouter = Router();
usersRouter.use(authenticate);
usersRouter.patch('/me', validate({ body: v.updateProfileSchema }), h(c.updateMe));
usersRouter.get('/', authorize('users:read'), validate({ query: v.listUsersQuery }), h(c.list));
usersRouter.get('/invitations', authorize('users:manage'), h(c.invitations));
usersRouter.post('/invitations', authorize('users:manage'), validate({ body: v.inviteSchema }), h(c.invite));
usersRouter.post('/invitations/:id/resend', authorize('users:manage'), validate({ params: v.idParams }), h(c.resendInvitation));
usersRouter.delete('/invitations/:id', authorize('users:manage'), validate({ params: v.idParams }), h(c.revokeInvitation));
usersRouter.get('/:id', authorize('users:read'), validate({ params: v.idParams }), h(c.get));
usersRouter.patch('/:id', authorize('users:manage'), validate({ params: v.idParams, body: v.updateUserSchema }), h(c.update));
