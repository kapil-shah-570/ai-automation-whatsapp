import bcrypt from 'bcryptjs';
import crypto, { randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import { env, isProd } from '../../config/env';
import { OrganizationModel } from '../organizations/organization.model';
import { UserModel, publicUser } from '../users/user.model';
import { InvitationModel } from '../users/invitation.model';
import { RefreshTokenModel } from './refresh-token.model';
import { signAccessToken } from '../../middleware/auth';
import { randomToken, sha256, timingSafeEqualStr } from '../../common/utils/crypto';
import { AppError, BadRequest, Conflict, Forbidden, Unauthorized } from '../../common/errors';
import { escapeHtml } from '../../common/utils/template';
import { sendSystemEmail } from '../../common/mailer/system-mailer';
import { recordAudit } from '../audit-logs/audit-logs.service';
import { ROLE_PERMISSIONS, type Role } from '../permissions/permissions';
import { blockedError, signInBlock, signupNeedsApproval, tellOwnersAboutSignup } from './signup-approval';
import { withOptionalTransaction } from '../../database/mongo';
import { PendingSignupModel } from './pending-signup.model';
import type { GoogleSignupInput, RegisterInput } from './auth.validators';
import type { GoogleProfile } from './google-oauth';

const BCRYPT_ROUNDS = 12;
interface ClientInfo { ip?: string; userAgent?: string }

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'org';

/** A session ends this long after the person last used the app. */
const IDLE_LIMIT_MS = env.REFRESH_TOKEN_TTL_DAYS * 86400_000;

const issueTokens = async (user: { _id: Types.ObjectId; organizationId: unknown; role: string; email: string }, client: ClientInfo, family: string = randomUUID(), refreshExpiresAt = new Date(Date.now() + IDLE_LIMIT_MS)) => {
  const refreshToken = randomToken(48);
  await RefreshTokenModel.create({
    userId: user._id, tokenHash: sha256(refreshToken), family,
    expiresAt: refreshExpiresAt, ...client,
  });
  const accessToken = signAccessToken({ sub: String(user._id), org: String(user.organizationId), role: user.role as Role, email: user.email });
  return { accessToken, refreshToken, refreshExpiresAt };
};

const sendVerification = async (user: { _id: unknown; email: string; fullName: string }) => {
  const token = randomToken();
  await UserModel.updateOne({ _id: user._id }, { emailVerifyTokenHash: sha256(token) });
  const link = `${env.APP_URL}/verify-email?token=${token}`;
  await sendSystemEmail(user.email, 'Verify your email', `<p>Hi ${escapeHtml(user.fullName)},</p><p>Please verify your email: <a href="${link}">${link}</a></p>`, `Verify your email: ${link}`);
};

type NewAccount = { signupMethod: 'email' | 'google' | 'setup'; googleId?: string; organizationName: string; fullName: string; email: string; passwordHash?: string; phone?: string; timezone?: string; emailVerified?: boolean };

const assertSignupOpen = async (email: string) => {
  if (!env.MULTI_TENANT && (await OrganizationModel.estimatedDocumentCount()) > 0) {
    throw Forbidden('Public registration is closed. Ask an administrator for an invitation.');
  }
  if (await UserModel.exists({ email })) throw Conflict('An account with this email already exists');
};

/** Creates the organization and its first admin. No session when the signup must be accepted by an admin first. */
const createAccount = async (input: NewAccount, client: ClientInfo) => {
  await assertSignupOpen(input.email);
  const waits = input.signupMethod !== 'setup' && (await signupNeedsApproval());
  const isFirstEver = (await UserModel.estimatedDocumentCount()) === 0;
  const { org, user } = await withOptionalTransaction(async (session) => {
    let slug = slugify(input.organizationName);
    if (await OrganizationModel.exists({ slug })) slug = `${slug}-${randomToken(3)}`;
    const [org] = await OrganizationModel.create([{ name: input.organizationName, slug, ...(input.timezone ? { settings: { timezone: input.timezone } } : {}) }], { session });
    const [user] = await UserModel.create(
      [{ organizationId: org._id, email: input.email, fullName: input.fullName, phone: input.phone, passwordHash: input.passwordHash, googleId: input.googleId, signupMethod: input.signupMethod, ...(waits ? { status: 'pending' } : input.signupMethod === 'setup' ? {} : { lastLoginAt: new Date() }), emailVerified: !!input.emailVerified, role: isFirstEver && !env.MULTI_TENANT ? 'super_admin' : 'org_admin' }],
      { session },
    );
    return { org, user };
  });
  if (!input.emailVerified) await sendVerification(user);
  await recordAudit({ orgId: String(org._id), actorId: String(user._id), actorEmail: user.email, action: 'auth.register', resourceType: 'organization', resourceId: String(org._id), metadata: { method: input.signupMethod, organization: org.name, ...(waits ? { waitingForApproval: true } : {}) }, ip: client.ip });
  if (waits) {
    await tellOwnersAboutSignup(user, org.name);
    return { pendingApproval: true as const, email: user.email };
  }
  return { user: publicUser(user.toObject()), ...(await issueTokens(user, client)) };
};

/** Direct account creation (server-side setup such as the .env admin). Public signup goes through the email code below. */
export const register = async (input: { organizationName: string; fullName: string; email: string; password: string; timezone?: string; phone?: string }, client: ClientInfo) => {
  await assertSignupOpen(input.email);
  const { password, ...rest } = input;
  const r = await createAccount({ ...rest, signupMethod: 'setup', passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS) }, client);
  if ('pendingApproval' in r) throw new Error('Server-side accounts never wait for approval');
  return r;
};

// ---------- Public signup with an email code ----------
export const SIGNUP_CODE_TTL_MS = 10 * 60_000;
export const SIGNUP_RESEND_WAIT_MS = 60_000;
const SIGNUP_MAX_ATTEMPTS = 5;
const SIGNUP_MAX_SENDS = 5;
const SIGNUP_TTL_MS = 60 * 60_000;

/** Codes are stored as a keyed hash, never in clear. */
export const signupCodeHash = (email: string, code: string) => crypto.createHmac('sha256', env.JWT_ACCESS_SECRET).update(`signup:${email}:${code}`).digest('hex');
const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

const sendSignupCode = async (to: { email: string; fullName: string; organizationName: string }, code: string) => {
  const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;color:#1f2937">
<p>Hi ${esc(to.fullName)},</p>
<p>Use this code to finish creating <b>${esc(to.organizationName)}</b>:</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:8px;margin:24px 0;color:#1d4ed8">${code}</p>
<p>The code is valid for 10 minutes. Never share it with anyone.</p>
<p style="color:#6b7280;font-size:13px">If you did not try to sign up, you can ignore this email: no account is created without this code.</p>
</div>`;
  const text = `Hi ${to.fullName},\n\nYour verification code for creating ${to.organizationName} is: ${code}\n\nIt is valid for 10 minutes. Never share it with anyone.\nIf you did not try to sign up, ignore this email: no account is created without this code.`;
  const r = await sendSystemEmail(to.email, `${code} is your verification code`, html, text);
  if (!r.delivered && isProd) throw new AppError(503, 'EMAIL_UNAVAILABLE', 'We could not send the verification email right now. Please try again in a few minutes.');
};

/**
 * Step 1: checks the details and emails a 6-digit code. Nothing is created yet. Returns a signup token that only
 * this browser holds: the code alone is not enough to finish, so someone who restarts a signup with another
 * person's email cannot complete it, and the owner of the inbox cannot be tricked into confirming it.
 */
export const startSignup = async (input: RegisterInput, client: ClientInfo) => {
  await assertSignupOpen(input.email);
  const now = Date.now();
  const existing = await PendingSignupModel.findOne({ email: input.email });
  if (existing && existing.expiresAt.getTime() > now) {
    const wait = existing.lastSentAt.getTime() + SIGNUP_RESEND_WAIT_MS - now;
    if (wait > 0) throw new AppError(429, 'SIGNUP_WAIT', `A code was just sent to this email. Please wait ${Math.ceil(wait / 1000)} seconds before trying again.`, { retryAfterSec: Math.ceil(wait / 1000) });
    if (existing.sends >= SIGNUP_MAX_SENDS) throw new AppError(429, 'SIGNUP_LIMIT', 'Too many codes were sent to this email. Please try again in an hour.');
  }
  const code = newCode();
  const token = randomToken(32);
  const fresh = !existing || existing.expiresAt.getTime() <= now;
  await PendingSignupModel.findOneAndUpdate({ email: input.email }, {
    $set: {
      organizationName: input.organizationName, fullName: input.fullName, phone: input.phone, timezone: input.timezone,
      passwordHash: await bcrypt.hash(input.password, BCRYPT_ROUNDS), tokenHash: sha256(token), codeHash: signupCodeHash(input.email, code),
      codeExpiresAt: new Date(now + SIGNUP_CODE_TTL_MS), attempts: 0, lastSentAt: new Date(now), ip: client.ip,
      ...(fresh ? { sends: 1, expiresAt: new Date(now + SIGNUP_TTL_MS) } : {}),
    },
    ...(fresh ? {} : { $inc: { sends: 1 } }),
  }, { upsert: true });
  await sendSignupCode(input, code);
  return { signupToken: token, email: input.email, codeExpiresAt: new Date(now + SIGNUP_CODE_TTL_MS), resendAfterSec: SIGNUP_RESEND_WAIT_MS / 1000 };
};

const pendingFor = async (signupToken: string) => {
  const p = await PendingSignupModel.findOne({ tokenHash: sha256(signupToken) }).lean();
  if (!p || p.expiresAt.getTime() <= Date.now()) throw BadRequest('This signup has expired. Please fill in the form again.');
  return p as typeof p & { tokenHash: string };
};

/** Step 2: the code from the email. Correct code → the organization and account are created, email already verified. */
export const verifySignup = async (input: { signupToken: string; code: string }, client: ClientInfo) => {
  const p = await pendingFor(input.signupToken);
  if (p.attempts >= SIGNUP_MAX_ATTEMPTS) throw new AppError(429, 'SIGNUP_CODE_LOCKED', 'Too many wrong codes. Request a new code.');
  if (p.codeExpiresAt.getTime() <= Date.now()) throw new AppError(400, 'SIGNUP_CODE_EXPIRED', 'This code has expired. Request a new code.');
  if (!timingSafeEqualStr(signupCodeHash(p.email, input.code), p.codeHash)) {
    // Counted atomically, so parallel guesses cannot get more than the allowed tries.
    const after = await PendingSignupModel.findOneAndUpdate({ _id: p._id }, { $inc: { attempts: 1 } }, { returnDocument: 'after' }).lean();
    const left = Math.max(0, SIGNUP_MAX_ATTEMPTS - (after?.attempts ?? SIGNUP_MAX_ATTEMPTS));
    throw new AppError(400, 'SIGNUP_CODE_INVALID', left ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Request a new code.');
  }
  // One use: whoever removes the pending record first creates the account (a double click cannot create two).
  const claimed = await PendingSignupModel.findOneAndDelete({ _id: p._id, tokenHash: p.tokenHash });
  if (!claimed) throw BadRequest('This signup was already completed. Please sign in.');
  return createAccount({ signupMethod: 'email', organizationName: p.organizationName, fullName: p.fullName, email: p.email, passwordHash: p.passwordHash, phone: p.phone, timezone: p.timezone ?? undefined, emailVerified: true }, client);
};

/** Sends a new code for a signup in progress (waits a minute between codes, at most 5 per hour). */
export const resendSignupCode = async (signupToken: string) => {
  const p = await pendingFor(signupToken);
  const now = Date.now();
  const wait = p.lastSentAt.getTime() + SIGNUP_RESEND_WAIT_MS - now;
  if (wait > 0) throw new AppError(429, 'SIGNUP_WAIT', `Please wait ${Math.ceil(wait / 1000)} seconds before requesting a new code.`, { retryAfterSec: Math.ceil(wait / 1000) });
  if (p.sends >= SIGNUP_MAX_SENDS) throw new AppError(429, 'SIGNUP_LIMIT', 'Too many codes were sent. Please try again in an hour.');
  const code = newCode();
  // Only if nothing changed meanwhile (a parallel resend), so two clicks cannot send two codes.
  const r = await PendingSignupModel.updateOne({ _id: p._id, lastSentAt: p.lastSentAt }, { $set: { codeHash: signupCodeHash(p.email, code), codeExpiresAt: new Date(now + SIGNUP_CODE_TTL_MS), attempts: 0, lastSentAt: new Date(now) }, $inc: { sends: 1 } });
  if (!r.modifiedCount) throw new AppError(429, 'SIGNUP_WAIT', 'A new code is already on its way.');
  await sendSignupCode(p, code);
  return { email: p.email, codeExpiresAt: new Date(now + SIGNUP_CODE_TTL_MS), resendAfterSec: SIGNUP_RESEND_WAIT_MS / 1000 };
};

/** Marks the sign-in, records it and starts the session. */
const signIn = async (user: InstanceType<typeof UserModel>, method: 'password' | 'google', client: ClientInfo) => {
  user.lastLoginAt = new Date();
  await user.save();
  await recordAudit({ orgId: String(user.organizationId), actorId: String(user._id), actorEmail: user.email, action: 'auth.login', resourceType: 'user', resourceId: String(user._id), metadata: { method }, ip: client.ip });
  return { user: publicUser(user.toObject()), ...(await issueTokens(user, client)) };
};

/** No actor: whoever tried is not proven to be this person. Not awaited, so the reply time does not reveal that the account exists. */
const recordFailedLogin = (user: { _id: unknown; organizationId: unknown; email: string }, reason: string, client: ClientInfo) => {
  void recordAudit({ orgId: String(user.organizationId), actorEmail: user.email, action: 'auth.login_failed', resourceType: 'user', resourceId: String(user._id), metadata: { reason }, ip: client.ip });
};

const googleError = (reason: string, message: string) => new AppError(403, `GOOGLE_${reason}`, message);
const refuseGoogle = (user: InstanceType<typeof UserModel>, client: ClientInfo): never => {
  const b = signInBlock(user.status);
  recordFailedLogin(user, b.reason, client);
  throw googleError(b.code, b.message);
};

/**
 * Signs in someone Google has identified. Returns null when they have no account yet.
 * An existing account with the same email is linked, with two guards against account takeover:
 * - Google must run that mailbox itself (Gmail / Workspace). For other addresses Google only checked it once, long ago.
 * - If nobody ever proved they own the account's email, its old password and sessions may be a stranger's: they are removed.
 */
export const googleLogin = async (g: GoogleProfile, client: ClientInfo) => {
  if (!g.emailVerified) throw googleError('UNVERIFIED', 'Google has not verified this email address');
  let user = await UserModel.findOne({ googleId: g.googleId });
  if (!user) {
    user = await UserModel.findOne({ email: g.email });
    if (!user) {
      if (await InvitationModel.exists({ email: g.email, acceptedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } })) throw googleError('INVITED', 'Open the link in your invitation email to join your team');
      await assertSignupOpen(g.email).catch(() => { throw googleError('CLOSED', 'Public registration is closed'); });
      return null;
    }
    if (user.status !== 'active') refuseGoogle(user, client);
    if (user.googleId || !g.authoritative) { recordFailedLogin(user, 'google account not linked', client); throw googleError('USE_PASSWORD', 'Sign in with your password'); }
    if (!user.emailVerified) {
      user.set({ passwordHash: undefined, passwordResetTokenHash: undefined, passwordResetExpires: undefined, emailVerifyTokenHash: undefined, sessionsRevokedAt: revokedNow(), emailVerified: true });
      await logoutAll(String(user._id));
    }
    user.googleId = g.googleId;
    await user.save();
    await recordAudit({ orgId: String(user.organizationId), actorId: String(user._id), actorEmail: user.email, action: 'auth.google_linked', resourceType: 'user', resourceId: String(user._id), ip: client.ip });
  }
  if (user.status !== 'active') refuseGoogle(user, client);
  return signIn(user, 'google', client);
};

/** Creates the account of someone who came from Google, once they gave their organization and phone. */
export const googleSignup = (g: GoogleProfile, input: GoogleSignupInput, client: ClientInfo) =>
  createAccount({ ...input, signupMethod: 'google', googleId: g.googleId, email: g.email, emailVerified: true }, client);

export const login = async (email: string, password: string, client: ClientInfo) => {
  const user = await UserModel.findOne({ email }).select('+passwordHash');
  // Constant-ish time: always run bcrypt.
  const valid = await bcrypt.compare(password, user?.passwordHash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva');
  if (!user || !valid) {
    if (user) recordFailedLogin(user, 'wrong password', client);
    throw Unauthorized('Invalid email or password');
  }
  if (user.status !== 'active') { recordFailedLogin(user, signInBlock(user.status).reason, client); throw blockedError(user.status); }
  return signIn(user, 'password', client);
};

/** Concurrent refreshes (several tabs, a retried request) within this window are not treated as token theft. */
export const REFRESH_GRACE_MS = 15_000;

/**
 * Rotates refresh tokens; reuse of a rotated token revokes the entire family.
 * idleMs: how long ago the person last did something. Open tabs renew by themselves in the background, so a renewal
 * alone is not use: the session is extended only up to the limit counted from the last real use, and never shortened.
 */
export const refresh = async (token: string | undefined, client: ClientInfo, idleMs = 0) => {
  if (!token) throw Unauthorized('Missing refresh token');
  const hash = sha256(token);
  const now = new Date();
  // Atomically claim the token so two simultaneous refreshes cannot both rotate it.
  let record = await RefreshTokenModel.findOneAndUpdate({ tokenHash: hash, revokedAt: null }, { $set: { revokedAt: now, replacedByHash: 'pending' } }, { returnDocument: 'after' });
  if (!record) {
    const prev = await RefreshTokenModel.findOne({ tokenHash: hash });
    if (!prev) throw Unauthorized('Invalid refresh token');
    const rotatedJustNow = !!prev.replacedByHash && !!prev.revokedAt && now.getTime() - prev.revokedAt.getTime() < REFRESH_GRACE_MS;
    if (!rotatedJustNow) {
      await RefreshTokenModel.updateMany({ family: prev.family, revokedAt: null }, { revokedAt: now });
      throw Unauthorized('Refresh token reuse detected; all sessions in this chain were revoked');
    }
    record = prev; // lost a benign race: issue a sibling token in the same family
  }
  // Sessions from before the limit was lowered carry a later date: the current limit applies to them too.
  const endsAt = Math.min(record.expiresAt.getTime(), record.createdAt.getTime() + IDLE_LIMIT_MS);
  if (endsAt <= now.getTime()) throw Unauthorized('Refresh token expired');
  const user = await UserModel.findById(record.userId);
  if (!user || user.status !== 'active') throw Unauthorized('Account is not active');
  // Signed out everywhere or password changed: a token replaced seconds before that must not open a new session.
  if (user.sessionsRevokedAt && record.createdAt < user.sessionsRevokedAt) throw Unauthorized('Session was signed out');
  const tokens = await issueTokens(user, client, record.family, new Date(Math.max(endsAt, now.getTime() - idleMs + IDLE_LIMIT_MS)));
  if (record.replacedByHash === 'pending') await RefreshTokenModel.updateOne({ _id: record._id }, { $set: { replacedByHash: sha256(tokens.refreshToken) } });
  return { user: publicUser(user.toObject()), ...tokens };
};

export const logout = async (token: string | undefined, client: ClientInfo) => {
  if (!token) return;
  const t = await RefreshTokenModel.findOneAndUpdate({ tokenHash: sha256(token), revokedAt: null }, { revokedAt: new Date() }).lean();
  const user = t && await UserModel.findById(t.userId).select('organizationId email').lean();
  if (user) await recordAudit({ orgId: String(user.organizationId), actorId: String(user._id), actorEmail: user.email, action: 'auth.logout', resourceType: 'user', resourceId: String(user._id), ip: client.ip });
};

export const logoutAll = async (userId: string) => {
  await RefreshTokenModel.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() });
};

/** Revocation time rounded down to the second: token "iat" is in seconds, so a new login right after is not caught by it. */
const revokedNow = () => new Date(Math.floor(Date.now() / 1000) * 1000);

export const forgotPassword = async (email: string, client: ClientInfo) => {
  const user = await UserModel.findOne({ email, status: 'active' });
  if (!user) return; // do not reveal account existence
  const token = randomToken();
  user.passwordResetTokenHash = sha256(token);
  user.passwordResetExpires = new Date(Date.now() + 60 * 60_000);
  await user.save();
  // No actor: anyone can ask for a reset of any address.
  void recordAudit({ orgId: String(user.organizationId), actorEmail: user.email, action: 'auth.password_reset_requested', resourceType: 'user', resourceId: String(user._id), ip: client.ip });
  const link = `${env.APP_URL}/reset-password?token=${token}`;
  return sendSystemEmail(user.email, 'Reset your password', `<p>Reset your password (valid 1 hour): <a href="${link}">${link}</a></p>`, `Reset your password: ${link}`);
};

/** Saves a new password and ends every session. Unused reset links stop working. */
export const setPassword = async (user: InstanceType<typeof UserModel>, password: string, revokedAt = revokedNow()) => {
  user.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  user.passwordChangedAt = new Date();
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpires = undefined;
  user.sessionsRevokedAt = revokedAt; // access tokens already handed out stop working too, not only refresh tokens
  await user.save();
  await logoutAll(String(user._id));
};

export const resetPassword = async (token: string, password: string) => {
  const user = await UserModel.findOne({ passwordResetTokenHash: sha256(token), passwordResetExpires: { $gt: new Date() } });
  if (!user) throw BadRequest('Reset link is invalid or has expired');
  await setPassword(user, password);
  await recordAudit({ orgId: String(user.organizationId), actorId: String(user._id), actorEmail: user.email, action: 'auth.password_reset', resourceType: 'user', resourceId: String(user._id) });
};

export const verifyEmail = async (token: string) => {
  const res = await UserModel.updateOne({ emailVerifyTokenHash: sha256(token) }, { emailVerified: true, $unset: { emailVerifyTokenHash: 1 } });
  if (!res.modifiedCount) throw BadRequest('Verification link is invalid or already used');
};

export const resendVerification = async (userId: string) => {
  const user = await UserModel.findById(userId);
  if (user && !user.emailVerified) await sendVerification(user);
};

export const changePassword = async (userId: string, current: string, next: string) => {
  const user = await UserModel.findById(userId).select('+passwordHash');
  if (user && !user.passwordHash) throw BadRequest('You sign in with Google and have no password yet. Sign out and use "Forgot password?" to set one.');
  if (!user || !(await bcrypt.compare(current, user.passwordHash ?? ''))) throw BadRequest('Current password is incorrect');
  await setPassword(user, next);
};

export const acceptInvitation = async (input: { token: string; fullName: string; password: string }, client: ClientInfo) => {
  const inv = await InvitationModel.findOne({ tokenHash: sha256(input.token), acceptedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } });
  if (!inv) throw BadRequest('Invitation is invalid or has expired');
  if (await UserModel.exists({ email: inv.email })) throw Conflict('An account with this email already exists');
  const user = await UserModel.create({
    organizationId: inv.organizationId, email: inv.email, fullName: input.fullName,
    passwordHash: await bcrypt.hash(input.password, BCRYPT_ROUNDS), role: inv.role, emailVerified: true, signupMethod: 'invitation', lastLoginAt: new Date(),
  });
  inv.acceptedAt = new Date();
  await inv.save();
  await recordAudit({ orgId: String(inv.organizationId), actorId: String(user._id), actorEmail: user.email, action: 'auth.invitation_accepted', resourceType: 'user', resourceId: String(user._id) });
  return { user: publicUser(user.toObject()), ...(await issueTokens(user, client)) };
};

export const me = async (userId: string, orgId: string) => {
  const [user, org] = await Promise.all([UserModel.findById(userId).lean(), OrganizationModel.findById(orgId).lean()]);
  if (!user || !org) throw Unauthorized();
  return {
    user: publicUser(user),
    organization: { id: String(org._id), name: org.name, slug: org.slug, settings: org.settings },
    permissions: ROLE_PERMISSIONS[user.role as Role],
    multiTenant: env.MULTI_TENANT,
    platformOwner: user.role === 'super_admin' || !!user.platformOwner,
  };
};
