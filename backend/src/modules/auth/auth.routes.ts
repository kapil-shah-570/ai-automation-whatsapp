import { Router } from 'express';
import * as c from './auth.controller';
import * as g from './google.controller';
import * as v from './auth.validators';
import { validate } from '../../middleware/validate';
import { authenticate } from '../../middleware/auth';
import { rateLimit } from '../../middleware/rate-limit';
import { asyncHandler as h } from '../../common/utils/async-handler';

export const authRouter = Router();
const email = (req: { body?: { email?: unknown } }) => String(req.body?.email ?? '').trim().toLowerCase();
const strict = rateLimit({ windowSec: 900, max: 20, prefix: 'auth', key: (req) => `${req.ip}:${email(req)}` });
// Against password spraying (one address, many accounts) and credential stuffing (one account, many addresses).
const loginPerIp = rateLimit({ windowSec: 900, max: 100, prefix: 'login-ip', key: (req) => req.ip ?? 'anon' });
const loginPerAccount = rateLimit({ windowSec: 900, max: 30, prefix: 'login-acct', key: email });

authRouter.post('/register', loginPerIp, strict, validate({ body: v.registerSchema }), h(c.register));
// Guessing is also capped per signup (5 wrong codes, then a new code is needed).
authRouter.post('/register/verify', loginPerIp, validate({ body: v.verifySignupSchema }), h(c.verifySignup));
authRouter.post('/register/resend', loginPerIp, validate({ body: v.resendSignupSchema }), h(c.resendSignupCode));
authRouter.post('/login', loginPerIp, loginPerAccount, strict, validate({ body: v.loginSchema }), h(c.login));
// Google sign-in: start → Google → callback; new people then finish with their organization and phone.
authRouter.get('/providers', g.providers);
authRouter.get('/google', loginPerIp, h(g.googleStart));
authRouter.get('/google/callback', loginPerIp, h(g.googleCallback));
authRouter.get('/google/pending', h(g.googlePending));
authRouter.post('/google/complete', loginPerIp, validate({ body: v.googleSignupSchema }), h(g.googleComplete));
authRouter.post('/refresh', rateLimit({ windowSec: 60, max: 60, prefix: 'refresh', key: (r) => r.ip ?? '' }), h(c.refresh));
authRouter.post('/logout', h(c.logout));
authRouter.post('/logout-all', authenticate, h(c.logoutAll));
authRouter.post('/forgot-password', loginPerIp, loginPerAccount, strict, validate({ body: v.forgotSchema }), h(c.forgot));
authRouter.post('/reset-password', strict, validate({ body: v.resetSchema }), h(c.reset));
authRouter.post('/verify-email', validate({ body: v.verifyEmailSchema }), h(c.verifyEmail));
authRouter.post('/resend-verification', authenticate, h(c.resendVerification));
authRouter.post('/change-password', authenticate, validate({ body: v.changePasswordSchema }), h(c.changePassword));
authRouter.post('/accept-invitation', strict, validate({ body: v.acceptInviteSchema }), h(c.acceptInvite));
authRouter.get('/me', authenticate, h(c.me));
