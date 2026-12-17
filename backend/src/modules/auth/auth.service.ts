import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import { env } from '../../config/env';
import { OrganizationModel } from '../organizations/organization.model';
import { UserModel, publicUser } from '../users/user.model';
import { InvitationModel } from '../users/invitation.model';
import { RefreshTokenModel } from './refresh-token.model';
import { signAccessToken } from '../../middleware/auth';
import { randomToken, sha256 } from '../../common/utils/crypto';
import { BadRequest, Conflict, Forbidden, Unauthorized } from '../../common/errors';
import { sendSystemEmail } from '../../common/mailer/system-mailer';
import { recordAudit } from '../audit-logs/audit-logs.service';
import { ROLE_PERMISSIONS, type Role } from '../permissions/permissions';
import { withOptionalTransaction } from '../../database/mongo';

const BCRYPT_ROUNDS = 12;
interface ClientInfo { ip?: string; userAgent?: string }

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'org';

const issueTokens = async (user: { _id: Types.ObjectId; organizationId: unknown; role: string; email: string }, client: ClientInfo, family: string = randomUUID()) => {
  const refreshToken = randomToken(48);
  await RefreshTokenModel.create({
    userId: user._id, tokenHash: sha256(refreshToken), family,
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86400_000), ...client,
  });
  const accessToken = signAccessToken({ sub: String(user._id), org: String(user.organizationId), role: user.role as Role, email: user.email });
  return { accessToken, refreshToken };
};

const sendVerification = async (user: { _id: unknown; email: string; fullName: string }) => {
  const token = randomToken();
  await UserModel.updateOne({ _id: user._id }, { emailVerifyTokenHash: sha256(token) });
  const link = `${env.APP_URL}/verify-email?token=${token}`;
  await sendSystemEmail(user.email, 'Verify your email', `<p>Hi ${user.fullName},</p><p>Please verify your email: <a href="${link}">${link}</a></p>`, `Verify your email: ${link}`);
};

export const register = async (input: { organizationName: string; fullName: string; email: string; password: string; timezone?: string }, client: ClientInfo) => {
  if (!env.MULTI_TENANT && (await OrganizationModel.estimatedDocumentCount()) > 0) {
    throw Forbidden('Public registration is closed. Ask an administrator for an invitation.');
  }
  if (await UserModel.exists({ email: input.email })) throw Conflict('An account with this email already exists');
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const isFirstEver = (await UserModel.estimatedDocumentCount()) === 0;

  const { org, user } = await withOptionalTransaction(async (session) => {
    let slug = slugify(input.organizationName);
    if (await OrganizationModel.exists({ slug })) slug = `${slug}-${randomToken(3)}`;
    const [org] = await OrganizationModel.create([{ name: input.organizationName, slug, ...(input.timezone ? { settings: { timezone: input.timezone } } : {}) }], { session });
    const [user] = await UserModel.create(
      [{ organizationId: org._id, email: input.email, fullName: input.fullName, passwordHash, role: isFirstEver && !env.MULTI_TENANT ? 'super_admin' : 'org_admin' }],
      { session },
    );
    return { org, user };
  });

  await sendVerification(user);
  await recordAudit({ orgId: String(org._id), actorId: String(user._id), actorEmail: user.email, action: 'auth.register', resourceType: 'organization', resourceId: String(org._id), ip: client.ip });
  return { user: publicUser(user.toObject()), ...(await issueTokens(user, client)) };
};

export const login = async (email: string, password: string, client: ClientInfo) => {
  const user = await UserModel.findOne({ email }).select('+passwordHash');
  // Constant-ish time: always run bcrypt.
  const valid = await bcrypt.compare(password, user?.passwordHash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva');
  if (!user || !valid) throw Unauthorized('Invalid email or password');
  if (user.status !== 'active') throw Forbidden('This account has been disabled');
  user.lastLoginAt = new Date();
  await user.save();
  await recordAudit({ orgId: String(user.organizationId), actorId: String(user._id), actorEmail: user.email, action: 'auth.login', resourceType: 'user', resourceId: String(user._id), ip: client.ip });
  return { user: publicUser(user.toObject()), ...(await issueTokens(user, client)) };
};

/** Rotates refresh tokens; reuse of a rotated token revokes the entire family. */
export const refresh = async (token: string | undefined, client: ClientInfo) => {
  if (!token) throw Unauthorized('Missing refresh token');
  const record = await RefreshTokenModel.findOne({ tokenHash: sha256(token) });
  if (!record) throw Unauthorized('Invalid refresh token');
  if (record.revokedAt) {
    await RefreshTokenModel.updateMany({ family: record.family, revokedAt: null }, { revokedAt: new Date() });
    throw Unauthorized('Refresh token reuse detected; all sessions in this chain were revoked');
  }
  if (record.expiresAt < new Date()) throw Unauthorized('Refresh token expired');
  const user = await UserModel.findById(record.userId);
  if (!user || user.status !== 'active') throw Unauthorized('Account is not active');
  const tokens = await issueTokens(user, client, record.family);
  record.revokedAt = new Date();
  record.replacedByHash = sha256(tokens.refreshToken);
  await record.save();
  return { user: publicUser(user.toObject()), ...tokens };
};

export const logout = async (token: string | undefined) => {
  if (token) await RefreshTokenModel.updateOne({ tokenHash: sha256(token), revokedAt: null }, { revokedAt: new Date() });
};

export const logoutAll = async (userId: string) => {
  await RefreshTokenModel.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() });
};

export const forgotPassword = async (email: string) => {
  const user = await UserModel.findOne({ email, status: 'active' });
  if (!user) return; // do not reveal account existence
  const token = randomToken();
  user.passwordResetTokenHash = sha256(token);
  user.passwordResetExpires = new Date(Date.now() + 60 * 60_000);
  await user.save();
  const link = `${env.APP_URL}/reset-password?token=${token}`;
  await sendSystemEmail(user.email, 'Reset your password', `<p>Reset your password (valid 1 hour): <a href="${link}">${link}</a></p>`, `Reset your password: ${link}`);
};

export const resetPassword = async (token: string, password: string) => {
  const user = await UserModel.findOne({ passwordResetTokenHash: sha256(token), passwordResetExpires: { $gt: new Date() } });
  if (!user) throw BadRequest('Reset link is invalid or has expired');
  user.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpires = undefined;
  await user.save();
  await logoutAll(String(user._id));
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
  if (!user || !(await bcrypt.compare(current, user.passwordHash ?? ''))) throw BadRequest('Current password is incorrect');
  user.passwordHash = await bcrypt.hash(next, BCRYPT_ROUNDS);
  await user.save();
  await logoutAll(userId);
};

export const acceptInvitation = async (input: { token: string; fullName: string; password: string }, client: ClientInfo) => {
  const inv = await InvitationModel.findOne({ tokenHash: sha256(input.token), acceptedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } });
  if (!inv) throw BadRequest('Invitation is invalid or has expired');
  if (await UserModel.exists({ email: inv.email })) throw Conflict('An account with this email already exists');
  const user = await UserModel.create({
    organizationId: inv.organizationId, email: inv.email, fullName: input.fullName,
    passwordHash: await bcrypt.hash(input.password, BCRYPT_ROUNDS), role: inv.role, emailVerified: true,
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
  };
};
