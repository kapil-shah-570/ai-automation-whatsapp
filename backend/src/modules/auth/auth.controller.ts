import type { CookieOptions, Request, Response } from 'express';
import * as svc from './auth.service';
import { ok, created } from '../../common/responses';
import { isProd } from '../../config/env';
import { audit } from '../audit-logs/audit-logs.service';

export const REFRESH_COOKIE = 'aba_rt';
export const refreshCookieOpts: CookieOptions = {
  httpOnly: true, secure: isProd, sameSite: 'lax', path: '/api/v1/auth',
};
export const client = (req: Request) => ({ ip: req.ip, userAgent: req.get('user-agent')?.slice(0, 300) });
/** The cookie lives exactly as long as the session. */
export const setRefreshCookie = (res: Response, r: { refreshToken: string; refreshExpiresAt: Date }) =>
  res.cookie(REFRESH_COOKIE, r.refreshToken, { ...refreshCookieOpts, maxAge: Math.max(0, r.refreshExpiresAt.getTime() - Date.now()) });
export const sendSession = (res: Response, r: { user: unknown; accessToken: string; refreshToken: string; refreshExpiresAt: Date }, status = 200) => {
  setRefreshCookie(res, r);
  return (status === 201 ? created : ok)(res, { user: r.user, accessToken: r.accessToken });
};

type Session = Parameters<typeof sendSession>[1];
/** After signup: straight in, or 202 when an admin has to accept the account first (no session, no token). */
export const sendSignup = (res: Response, r: Session | { pendingApproval: true; email: string }) =>
  ('pendingApproval' in r ? res.status(202).json({ success: true, data: r }) : sendSession(res, r, 201));

/** Signup step 1: emails a code; the account is created only after the code is confirmed. */
export const register = async (req: Request, res: Response) => { res.status(202).json({ success: true, data: await svc.startSignup(req.body, client(req)) }); };
export const verifySignup = async (req: Request, res: Response) => sendSignup(res, await svc.verifySignup(req.body, client(req)));
export const resendSignupCode = async (req: Request, res: Response) => { res.json({ success: true, data: await svc.resendSignupCode(req.body.signupToken) }); };
export const login = async (req: Request, res: Response) => sendSession(res, await svc.login(req.body.email, req.body.password, client(req)));
export const refresh = async (req: Request, res: Response) => {
  try {
    const idle = Number(req.body?.idleMs);
    sendSession(res, await svc.refresh(req.cookies?.[REFRESH_COOKIE], client(req), Number.isFinite(idle) && idle > 0 ? idle : 0));
  } catch (err) {
    res.clearCookie(REFRESH_COOKIE, { path: refreshCookieOpts.path });
    throw err;
  }
};
export const logout = async (req: Request, res: Response) => {
  await svc.logout(req.cookies?.[REFRESH_COOKIE], client(req));
  res.clearCookie(REFRESH_COOKIE, { path: refreshCookieOpts.path });
  ok(res, { loggedOut: true });
};
export const logoutAll = async (req: Request, res: Response) => {
  await svc.logoutAll(req.auth!.userId);
  await audit(req, 'auth.logout_all', 'user', req.auth!.userId);
  res.clearCookie(REFRESH_COOKIE, { path: refreshCookieOpts.path });
  ok(res, { loggedOut: true });
};
export const forgot = async (req: Request, res: Response) => {
  await svc.forgotPassword(req.body.email, client(req));
  ok(res, { message: 'If an account exists for that email, a reset link has been sent.' });
};
export const reset = async (req: Request, res: Response) => {
  await svc.resetPassword(req.body.token, req.body.password);
  ok(res, { message: 'Password updated. Please sign in.' });
};
export const verifyEmail = async (req: Request, res: Response) => {
  await svc.verifyEmail(req.body.token);
  ok(res, { verified: true });
};
export const resendVerification = async (req: Request, res: Response) => {
  await svc.resendVerification(req.auth!.userId);
  ok(res, { sent: true });
};
export const changePassword = async (req: Request, res: Response) => {
  await svc.changePassword(req.auth!.userId, req.body.currentPassword, req.body.newPassword);
  await audit(req, 'auth.password_changed', 'user', req.auth!.userId);
  res.clearCookie(REFRESH_COOKIE, { path: refreshCookieOpts.path });
  ok(res, { message: 'Password changed. Please sign in again.' });
};
export const acceptInvite = async (req: Request, res: Response) => sendSession(res, await svc.acceptInvitation(req.body, client(req)), 201);
export const me = async (req: Request, res: Response) => ok(res, await svc.me(req.auth!.userId, req.auth!.orgId));
