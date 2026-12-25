import bcrypt from 'bcryptjs';
import { env } from '../../config/env';
import { logger } from '../../common/logger';
import { OrganizationModel } from '../organizations/organization.model';
import { UserModel } from '../users/user.model';
import { RefreshTokenModel } from './refresh-token.model';
import { recordAudit } from '../audit-logs/audit-logs.service';
import { passwordSchema } from './auth.validators';
import { register } from './auth.service';

const ADMIN_ROLES = ['org_admin', 'super_admin'];
const PLACEHOLDERS = ['ChangeMe-Strong-Passw0rd', 'change-me'];

/**
 * Keeps the admin account from .env (ADMIN_EMAIL / ADMIN_PASSWORD) in sync on every API start:
 * - missing  → created as organization admin of ADMIN_ORG_NAME (the organization is created if it does not exist)
 * - existing → password, name, active status and admin role are brought in line with .env
 * Changing ADMIN_PASSWORD and restarting therefore resets the password and signs the account out everywhere.
 */
export const ensureEnvAdmin = async () => {
  const r = await syncEnvAdmin();
  // Whoever holds the server's .env owns the platform: that account may see every signup in the admin app.
  // Tied to the account set up here, not to the email alone, so nobody gets it by signing up with the address.
  const email = env.ADMIN_EMAIL.trim().toLowerCase();
  const ready = !('skipped' in r);
  await UserModel.updateMany({ platformOwner: true, ...(ready ? { email: { $ne: email } } : {}) }, { $unset: { platformOwner: 1 } });
  if (ready) await UserModel.updateOne({ email }, { $set: { platformOwner: true } });
  return r;
};

const syncEnvAdmin = async () => {
  const email = env.ADMIN_EMAIL.trim().toLowerCase();
  const password = env.ADMIN_PASSWORD;
  if (!email || !password) return { skipped: 'not configured' };

  const strong = passwordSchema.safeParse(password);
  if (!strong.success || PLACEHOLDERS.includes(password)) {
    logger.error({ email, reason: strong.success ? 'placeholder password' : strong.error.issues[0]?.message }, 'ADMIN_PASSWORD is too weak: admin account not created or updated');
    return { skipped: 'weak password' };
  }

  const user = await UserModel.findOne({ email }).select('+passwordHash');
  if (!user) {
    const org = await OrganizationModel.findOne({ name: env.ADMIN_ORG_NAME }).sort({ createdAt: 1 });
    let userId: string;
    let orgId: string;
    if (org) {
      const created = await UserModel.create({
        organizationId: org._id, email, fullName: env.ADMIN_NAME, passwordHash: await bcrypt.hash(password, 12), role: 'org_admin', emailVerified: true, signupMethod: 'setup',
      });
      userId = String(created._id);
      orgId = String(org._id);
    } else {
      const r = await register({ organizationName: env.ADMIN_ORG_NAME, fullName: env.ADMIN_NAME, email, password }, { ip: 'env-admin', userAgent: 'env-admin' });
      await UserModel.updateOne({ _id: r.user.id }, { emailVerified: true });
      userId = r.user.id;
      orgId = r.user.organizationId;
    }
    await recordAudit({ orgId, actorId: userId, actorEmail: email, action: 'user.admin_created_from_env', resourceType: 'user', resourceId: userId });
    logger.info({ email, organization: env.ADMIN_ORG_NAME }, 'Admin account created from .env');
    return { created: true };
  }

  const changes: string[] = [];
  if (!(await bcrypt.compare(password, user.passwordHash ?? ''))) {
    user.passwordHash = await bcrypt.hash(password, 12);
    user.sessionsRevokedAt = new Date();
    await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { revokedAt: new Date() });
    changes.push('password');
  }
  if (user.fullName !== env.ADMIN_NAME) { user.fullName = env.ADMIN_NAME; changes.push('name'); }
  if (user.status !== 'active') { user.status = 'active'; changes.push('re-enabled'); }
  if (!ADMIN_ROLES.includes(user.role)) { user.role = 'org_admin'; changes.push('role'); }
  if (!changes.length) return { unchanged: true };
  await user.save();
  await recordAudit({ orgId: String(user.organizationId), actorId: String(user._id), actorEmail: email, action: 'user.admin_updated_from_env', resourceType: 'user', resourceId: String(user._id), metadata: { changes } });
  logger.info({ email, changes }, 'Admin account updated from .env');
  return { updated: changes };
};
