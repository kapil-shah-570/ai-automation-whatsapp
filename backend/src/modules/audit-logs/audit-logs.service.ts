import type { Request } from 'express';
import { AuditLogModel } from './audit-log.model';
import { logger } from '../../common/logger';
import { escapeRegex, pageMeta, toSkip } from '../../common/utils/pagination';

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

export const listAuditLogs = async (orgId: string, q: { page: number; limit: number; action?: string; resourceType?: string; actorId?: string; search?: string; from?: Date; to?: Date }) => {
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (q.action) filter.action = q.action;
  if (q.resourceType) filter.resourceType = q.resourceType;
  if (q.actorId) filter.actorId = q.actorId;
  if (q.search) filter.$or = [{ action: new RegExp(escapeRegex(q.search), 'i') }, { actorEmail: new RegExp(escapeRegex(q.search), 'i') }];
  if (q.from || q.to) filter.createdAt = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  const [items, total] = await Promise.all([
    AuditLogModel.find(filter).sort({ createdAt: -1 }).skip(toSkip(q)).limit(q.limit).lean(),
    AuditLogModel.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(q, total) };
};
