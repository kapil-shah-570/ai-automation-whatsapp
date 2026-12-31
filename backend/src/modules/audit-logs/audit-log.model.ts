import { Schema, model } from 'mongoose';

const auditLogSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    actorEmail: String,
    action: { type: String, required: true },
    resourceType: { type: String, required: true },
    resourceId: String,
    metadata: Schema.Types.Mixed,
    ip: String,
    requestId: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditLogSchema.index({ organizationId: 1, createdAt: -1 });
auditLogSchema.index({ organizationId: 1, resourceType: 1, resourceId: 1 });
auditLogSchema.index({ organizationId: 1, actorId: 1, createdAt: -1 });
auditLogSchema.index({ createdAt: -1 }); // the platform owner's list across organizations
export const AuditLogModel = model('AuditLog', auditLogSchema);
