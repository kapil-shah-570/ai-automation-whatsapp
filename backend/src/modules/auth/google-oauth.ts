import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { httpJson } from '../../common/utils/http';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export interface GoogleProfile {
  googleId: string; email: string; emailVerified: boolean; fullName: string;
  /** Google itself runs this mailbox (Gmail or Google Workspace), so it proves who owns the address today. */
  authoritative: boolean;
}

const appUrl = () => env.APP_URL.replace(/\/+$/, '');
export const googleEnabled = () => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
/** Goes through the website's own address so the session cookie belongs to it. */
export const googleRedirectUri = () => `${appUrl()}/api/v1/auth/google/callback`;

export const googleAuthUrl = (p: { state: string; nonce: string; verifier: string }) => {
  const u = new URL(AUTH_URL);
  u.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: googleRedirectUri(), response_type: 'code', scope: 'openid email profile',
    state: p.state, nonce: p.nonce, prompt: 'select_account',
    code_challenge: crypto.createHash('sha256').update(p.verifier).digest('base64url'), code_challenge_method: 'S256',
  }).toString();
  return u.toString();
};

/** Swaps the one-time code for the person's Google profile. Throws when anything does not add up. */
export const googleProfile = async (code: string, verifier: string, nonce: string): Promise<GoogleProfile> => {
  const r = await httpJson<{ id_token?: string; error?: string }>(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: googleRedirectUri(), grant_type: 'authorization_code', code_verifier: verifier,
    }).toString(),
  });
  if (!r.ok || !r.data.id_token) throw new Error(`Google token exchange failed (${r.status}${r.data.error ? `, ${r.data.error}` : ''})`);
  // The token comes straight from Google over TLS, so its signature needs no second check (OpenID Connect 3.1.3.7).
  const c = jwt.decode(r.data.id_token) as jwt.JwtPayload | null;
  if (!c || !ISSUERS.includes(c.iss ?? '') || c.aud !== env.GOOGLE_CLIENT_ID || (c.exp ?? 0) * 1000 <= Date.now() || c.nonce !== nonce || !c.sub || !c.email) {
    throw new Error('Google returned an identity token that does not match this sign-in');
  }
  const email = String(c.email).trim().toLowerCase();
  return {
    googleId: c.sub, email, emailVerified: c.email_verified === true || c.email_verified === 'true',
    fullName: String(c.name || email.split('@')[0]).trim().slice(0, 120),
    authoritative: email.endsWith('@gmail.com') || !!c.hd,
  };
};
