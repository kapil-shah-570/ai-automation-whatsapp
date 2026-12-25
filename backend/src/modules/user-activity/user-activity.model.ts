import { Schema, model } from 'mongoose';

/** Kept for a year, then removed by MongoDB. The audit log itself is never trimmed. */
const KEEP_SECONDS = 365 * 86400;

/**
 * What a signed-in person did that the audit log does not already hold: pages they opened, changes without
 * their own audit entry, and attempts that were refused. Never holds what they typed (no request bodies).
 */
const userActivitySchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ['page', 'action'], required: true },
    title: { type: String, required: true, maxlength: 200 },
    method: String,
    /** Address without the query string (it can hold search text or tokens). */
    path: { type: String, maxlength: 300 },
    status: Number,
    /** True when the server refused or failed the request. */
    failed: { type: Boolean, default: false },
    ip: String,
    requestId: String,
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);
userActivitySchema.index({ organizationId: 1, userId: 1, createdAt: -1 });
userActivitySchema.index({ createdAt: 1 }, { expireAfterSeconds: KEEP_SECONDS });
export const UserActivityModel = model('UserActivity', userActivitySchema);
