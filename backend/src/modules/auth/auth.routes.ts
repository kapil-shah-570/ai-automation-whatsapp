import { Router } from 'express';
import * as c from './auth.controller';
import * as v from './auth.validators';
import { validate } from '../../middleware/validate';
import { authenticate } from '../../middleware/auth';
import { rateLimit } from '../../middleware/rate-limit';
import { asyncHandler as h } from '../../common/utils/async-handler';

export const authRouter = Router();
const strict = rateLimit({ windowSec: 900, max: 20, prefix: 'auth', key: (req) => `${req.ip}:${String(req.body?.email ?? '')}` });

authRouter.post('/register', strict, validate({ body: v.registerSchema }), h(c.register));
authRouter.post('/login', strict, validate({ body: v.loginSchema }), h(c.login));
authRouter.post('/refresh', rateLimit({ windowSec: 60, max: 60, prefix: 'refresh', key: (r) => r.ip ?? '' }), h(c.refresh));
authRouter.post('/logout', h(c.logout));
authRouter.post('/logout-all', authenticate, h(c.logoutAll));
authRouter.post('/forgot-password', strict, validate({ body: v.forgotSchema }), h(c.forgot));
authRouter.post('/reset-password', strict, validate({ body: v.resetSchema }), h(c.reset));
authRouter.post('/verify-email', validate({ body: v.verifyEmailSchema }), h(c.verifyEmail));
authRouter.post('/resend-verification', authenticate, h(c.resendVerification));
authRouter.post('/change-password', authenticate, validate({ body: v.changePasswordSchema }), h(c.changePassword));
authRouter.post('/accept-invitation', strict, validate({ body: v.acceptInviteSchema }), h(c.acceptInvite));
authRouter.get('/me', authenticate, h(c.me));
