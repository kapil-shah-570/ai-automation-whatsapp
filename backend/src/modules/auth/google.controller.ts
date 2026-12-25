import type { CookieOptions, Request, Response } from 'express';
import { env, isProd } from '../../config/env';
import { decryptJson, encryptJson, randomToken, timingSafeEqualStr } from '../../common/utils/crypto';
import { AppError, BadRequest } from '../../common/errors';
import { ok } from '../../common/responses';
import { logger } from '../../common/logger';
import * as svc from './auth.service';
import { client, REFRESH_COOKIE, refreshCookieOpts, sendSession } from './auth.controller';
import { googleAuthUrl, googleEnabled, googleProfile, type GoogleProfile } from './google-oauth';

const FLOW_COOKIE = 'aba_g';
const SIGNUP_COOKIE = 'aba_gs';
const FLOW_MS = 10 * 60_000;
const SIGNUP_MS = 30 * 60_000;
const base: CookieOptions = { httpOnly: true, secure: isProd, sameSite: 'lax', path: '/api/v1/auth/google' };

interface Flow { state: string; nonce: string; verifier: string; next: string; exp: number }
interface PendingSignup { profile: GoogleProfile; exp: number }

/** Both cookies are encrypted and expire on the server's clock too, not only in the browser. */
const read = <T extends { exp: number }>(req: Request, name: string): T | null => {
  try {
    const v = decryptJson<T>(String(req.cookies?.[name] ?? ''));
    return v.exp > Date.now() ? v : null;
  } catch { return null; }
};
const app = (path: string) => `${env.APP_URL.replace(/\/+$/, '')}${path}`;
/** Only paths inside the app: never another website. */
export const safeNext = (v: unknown) => (typeof v === 'string' && /^\/(?![/\\])[^\\\s]*$/.test(v) && v.length <= 300 ? v : '/dashboard');
const fail = (res: Response, reason: string) => res.redirect(app(`/login?google_error=${reason}`));

export const providers = (_req: Request, res: Response) => ok(res, { google: googleEnabled() });

export const googleStart = async (req: Request, res: Response) => {
  if (!googleEnabled()) return fail(res, 'not_configured');
  const flow: Flow = { state: randomToken(24), nonce: randomToken(24), verifier: randomToken(32), next: safeNext(req.query.next), exp: Date.now() + FLOW_MS };
  res.cookie(FLOW_COOKIE, encryptJson(flow), { ...base, maxAge: FLOW_MS });
  res.redirect(googleAuthUrl(flow));
};

/** Google sends the browser back here. Always ends in a redirect: the person is looking at a page, not at JSON. */
export const googleCallback = async (req: Request, res: Response) => {
  const flow = read<Flow>(req, FLOW_COOKIE);
  res.clearCookie(FLOW_COOKIE, base);
  if (!googleEnabled()) return fail(res, 'not_configured');
  if (!flow || !timingSafeEqualStr(String(req.query.state ?? ''), flow.state)) return fail(res, 'expired');
  if (req.query.error) return fail(res, 'cancelled');
  let profile: GoogleProfile;
  try {
    profile = await googleProfile(String(req.query.code ?? ''), flow.verifier, flow.nonce);
  } catch (err) {
    logger.warn({ err }, 'Google sign-in failed');
    return fail(res, 'failed');
  }
  try {
    const r = await svc.googleLogin(profile, client(req));
    if (r) {
      res.cookie(REFRESH_COOKIE, r.refreshToken, refreshCookieOpts);
      return res.redirect(app(flow.next));
    }
  } catch (err) {
    if (err instanceof AppError && err.code.startsWith('GOOGLE_')) return fail(res, err.code.slice(7).toLowerCase());
    logger.error({ err }, 'Google sign-in failed');
    return fail(res, 'failed');
  }
  // New person: the account is created once they give their organization and mobile number.
  const pending: PendingSignup = { profile, exp: Date.now() + SIGNUP_MS };
  res.cookie(SIGNUP_COOKIE, encryptJson(pending), { ...base, maxAge: SIGNUP_MS });
  res.redirect(app('/register/google'));
};

const pendingSignup = (req: Request) => {
  const p = read<PendingSignup>(req, SIGNUP_COOKIE);
  if (!p) throw BadRequest('This Google signup has expired. Please continue with Google again.');
  return p.profile;
};
export const googlePending = async (req: Request, res: Response) => {
  const p = pendingSignup(req);
  ok(res, { email: p.email, fullName: p.fullName });
};
export const googleComplete = async (req: Request, res: Response) => {
  const r = await svc.googleSignup(pendingSignup(req), req.body, client(req));
  res.clearCookie(SIGNUP_COOKIE, base);
  sendSession(res, r, 201);
};
