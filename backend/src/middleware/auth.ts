import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { Forbidden, Unauthorized } from '../common/errors';
import { UserModel } from '../modules/users/user.model';
import { hasPermission, type Permission, type Role } from '../modules/permissions/permissions';
import { trackRequest } from '../modules/user-activity/user-activity.service';
import { touchPresence } from '../modules/admin/presence.service';

interface AccessPayload { sub: string; org: string; role: Role; email: string; iat?: number }

export const signAccessToken = (p: AccessPayload) =>
  jwt.sign(p, env.JWT_ACCESS_SECRET, { expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'], issuer: 'aba-api', audience: 'aba-app' });

export const authenticate: RequestHandler = async (req, res, next) => {
  try {
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) throw Unauthorized();
    let payload: AccessPayload;
    try {
      payload = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET, { issuer: 'aba-api', audience: 'aba-app' }) as AccessPayload;
    } catch {
      throw Unauthorized('Invalid or expired access token');
    }
    // Re-check the user on each request so role changes / deactivation apply immediately.
    const user = await UserModel.findById(payload.sub).select('organizationId role status email sessionsRevokedAt platformOwner').lean();
    if (!user || user.status !== 'active') throw Unauthorized('Account is not active');
    if (user.sessionsRevokedAt && (payload.iat ?? 0) * 1000 < user.sessionsRevokedAt.getTime()) throw Unauthorized('Session was signed out by an administrator');
    let orgId = String(user.organizationId);
    // Super admins may act within another organization explicitly.
    const override = req.header('x-organization-id');
    if (override && user.role === 'super_admin' && /^[a-f0-9]{24}$/.test(override)) orgId = override;
    req.auth = { userId: String(user._id), orgId, role: user.role as Role, email: user.email, platformOwner: user.role === 'super_admin' || !!user.platformOwner };
    trackRequest(req, res);
    touchPresence(String(user._id), String(user.organizationId));
    next();
  } catch (err) {
    next(err);
  }
};

export const authorize =
  (...perms: Permission[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.auth) return next(Unauthorized());
    const missing = perms.filter((p) => !hasPermission(req.auth!.role, p));
    if (missing.length) return next(Forbidden(`Missing permission: ${missing.join(', ')}`));
    next();
  };
