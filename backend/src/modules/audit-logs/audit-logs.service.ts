import type { Request } from 'express';
import { AuditLogModel } from './audit-log.model';
import { logger } from '../../common/logger';

interface AuditInput {
  orgId: string;
  actorId?: string;
  actorEmail?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  requestId?: string;
}

export const recordAudit = async (input: AuditInput) => {
  try {
    await AuditLogModel.create({ organizationId: input.orgId, ...input });
  } catch (err) {
    logger.error({ err, action: input.action }, 'Failed to write audit log');
  }
};

/** Convenience for controllers. */
export const audit = (req: Request, action: string, resourceType: string, resourceId?: string, metadata?: Record<string, unknown>) => {
  req.audited = true;
  return recordAudit({
    orgId: req.auth!.orgId, actorId: req.auth!.userId, actorEmail: req.auth!.email,
    action, resourceType, resourceId, metadata, ip: req.ip, requestId: req.requestId,
  });
};
